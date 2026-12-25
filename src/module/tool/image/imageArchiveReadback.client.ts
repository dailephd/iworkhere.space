import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { OutputReadback } from "./imageOutputVerification.client";

const memberLimit = 26_214_400;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const crcTable = new Uint32Array(256);
for (let index = 0; index < crcTable.length; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    crcTable[index] = value;
}
const fail = (code: FailureCode): ImageResult<never> => ({ ok: false, code, detail: { stage: "verify" } });
const u16 = (view: DataView, at: number) => view.getUint16(at, true);
const u32 = (view: DataView, at: number) => view.getUint32(at, true);

function validLeaf(name: string): boolean {
    const basename = name.split(".")[0].trimEnd().toLowerCase();
    return !!name && name === name.normalize("NFC") && !/[\\/\p{Cc}\p{Cs}]|[. ]$|^[a-z]:/iu.test(name) &&
        !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/.test(basename);
}

async function memberDigest(buffer: ArrayBuffer, expectedCrc: number, signal: AbortSignal): Promise<string | undefined> {
    const bytes = new Uint8Array(buffer);
    let residue = 0xffffffff;
    for (let cursor = 0; cursor < bytes.length;) {
        const end = Math.min(bytes.length, cursor + 65_536);
        while (cursor < end) residue = (residue >>> 8) ^ crcTable[(residue ^ bytes[cursor++]) & 0xff];
        if (cursor < bytes.length) await new Promise<void>(resolve => setTimeout(resolve, 0));
        if (signal.aborted) return;
    }
    if (((~residue) >>> 0) !== expectedCrc) return;
    const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", buffer));
    if (signal.aborted) return;
    return Array.from(hash, value => value.toString(16).padStart(2, "0")).join("");
}

export const readImageArchiveOutput: OutputReadback = async (blob, signal) => {
    if (signal.aborted) return fail("cancelled");
    if (!(blob instanceof Blob) || blob.type !== "application/zip" || blob.size < 22 ||
        blob.size > memberLimit + 22 + 20 * (76 + 510)) return fail("verification-failed");
    if (typeof globalThis.crypto?.subtle?.digest !== "function") return fail("runtime-unavailable");
    try {
        const eof = blob.size - 22;
        const end = new DataView(await blob.slice(eof).arrayBuffer());
        if (signal.aborted) return fail("cancelled");
        const count = u16(end, 10);
        const centralBytes = u32(end, 12);
        const centralOffset = u32(end, 16);
        if (u32(end, 0) !== 0x06054b50 || u16(end, 4) || u16(end, 6) || u16(end, 8) !== count ||
            count < 1 || count > 20 || u16(end, 20) || centralBytes > 301 * count ||
            centralOffset + centralBytes !== eof) return fail("verification-failed");

        const central = new DataView(await blob.slice(centralOffset, eof).arrayBuffer());
        if (signal.aborted) return fail("cancelled");
        let cursor = 0;
        let offset = 0;
        let total = 0;
        const names = new Set<string>();
        const entries = [];
        for (let index = 0; index < count; index++) {
            if (cursor + 46 > centralBytes || u32(central, cursor) !== 0x02014b50) return fail("verification-failed");
            const nameLength = u16(central, cursor + 28);
            const memberBytes = u32(central, cursor + 24);
            const expectedCrc = u32(central, cursor + 16);
            if (u16(central, cursor + 4) !== 20 || u16(central, cursor + 6) !== 20 ||
                u16(central, cursor + 8) !== 0x800 || u16(central, cursor + 10) || u16(central, cursor + 12) ||
                u16(central, cursor + 14) !== 0x21 || u32(central, cursor + 20) !== memberBytes ||
                !memberBytes || memberBytes > memberLimit - total || !nameLength || nameLength > 255 ||
                u16(central, cursor + 30) || u16(central, cursor + 32) || u16(central, cursor + 34) ||
                u16(central, cursor + 36) || u32(central, cursor + 38) || u32(central, cursor + 42) !== offset ||
                cursor + 46 + nameLength > centralBytes || offset + 30 + nameLength + memberBytes > centralOffset) {
                return fail("verification-failed");
            }
            const encoded = new Uint8Array(central.buffer, cursor + 46, nameLength);
            const name = decoder.decode(encoded);
            const key = name.toLowerCase();
            if (!validLeaf(name) || names.has(key)) return fail("verification-failed");
            const dataOffset = offset + 30 + nameLength;
            const local = new DataView(await blob.slice(offset, dataOffset).arrayBuffer());
            if (signal.aborted) return fail("cancelled");
            if (u32(local, 0) !== 0x04034b50 || u16(local, 4) !== 20 || u16(local, 6) !== 0x800 ||
                u16(local, 8) || u16(local, 10) || u16(local, 12) !== 0x21 || u32(local, 14) !== expectedCrc ||
                u32(local, 18) !== memberBytes || u32(local, 22) !== memberBytes || u16(local, 26) !== nameLength ||
                u16(local, 28) || encoded.some((byte, position) => local.getUint8(30 + position) !== byte)) return fail("verification-failed");
            const payload = await blob.slice(dataOffset, dataOffset + memberBytes).arrayBuffer();
            if (signal.aborted) return fail("cancelled");
            const sha256 = await memberDigest(payload, expectedCrc, signal);
            if (signal.aborted) return fail("cancelled");
            if (!sha256) return fail("verification-failed");
            entries.push({ name, byteLength: memberBytes, sha256 });
            names.add(key);
            total += memberBytes;
            cursor += 46 + nameLength;
            offset = dataOffset + memberBytes;
        }
        if (cursor !== centralBytes || offset !== centralOffset || 22 + cursor + offset !== blob.size) {
            return fail("verification-failed");
        }
        return { ok: true, value: { kind: "archive", format: "zip", entries } };
    } catch {
        return fail(signal.aborted ? "cancelled" : "verification-failed");
    }
};
