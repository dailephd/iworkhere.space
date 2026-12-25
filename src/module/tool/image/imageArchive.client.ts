import type { FailureCode, ImageResult } from "./imageFormatCapabilities";

export type ArchiveEntry = Readonly<{ name: string; blob: Blob }>;
export type ArchiveMemberFact = Readonly<{ name: string; byteLength: number; sha256: string }>;

const encoder = new TextEncoder();
const maxBytes = 26_214_400;
const step = 65_536;
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/i;
const fail = (code: FailureCode): ImageResult<never> => ({ ok: false, code, detail: { stage: "package" } });

function safeName(name: string): boolean {
    return typeof name === "string" && name.length > 0 && !/[\\/\p{Cc}\p{Cs}]/u.test(name) &&
        !/^[a-z]:/i.test(name) && !/[. ]$/.test(name) &&
        !reserved.test(name.split(".")[0].trimEnd()) && encoder.encode(name).length <= 255;
}

export function allocateArchiveNames(names: readonly string[]): ImageResult<readonly string[]> {
    const normalized: string[] = [];
    for (const input of names) {
        if (typeof input !== "string" || /^[\\/]|^[a-z]:/i.test(input) || /[\p{Cc}\p{Cs}]/u.test(input)) return fail("invalid-option");
        const components = input.split(/[\\/]/);
        if (components.some(part => !part || /[. ]$/.test(part) || /^[a-z]:/i.test(part))) return fail("invalid-option");
        const name = components[components.length - 1].normalize("NFC");
        if (!safeName(name)) return fail("invalid-option");
        normalized.push(name);
    }
    const key = (name: string) => name.toLowerCase();
    const originals = new Set(normalized.map(key));
    const assigned = new Set<string>();
    const result: string[] = [];
    for (const name of normalized) {
        let candidate = name;
        if (assigned.has(key(candidate))) {
            const dot = name.lastIndexOf(".");
            const stem = dot > 0 ? name.slice(0, dot) : name;
            const extension = dot > 0 ? name.slice(dot) : "";
            let suffix = 2;
            do { candidate = stem + "-" + suffix++ + extension; }
            while (originals.has(key(candidate)) || assigned.has(key(candidate)));
        }
        if (!safeName(candidate)) return fail("invalid-option");
        assigned.add(key(candidate));
        result.push(candidate);
    }
    return { ok: true, value: result };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
});

async function memberFacts(blob: Blob, signal: AbortSignal): Promise<{ crc: number; sha256: string } | undefined> {
    const buffer = await blob.arrayBuffer();
    if (signal.aborted) return;
    if (buffer.byteLength !== blob.size) throw Error("member-length");
    const bytes = new Uint8Array(buffer);
    let crc = 0xffffffff;
    for (let start = 0; start < bytes.length; start += step) {
        const end = Math.min(bytes.length, start + step);
        for (let index = start; index < end; index++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[index]) & 255];
        if (end < bytes.length) await new Promise<void>(resolve => setTimeout(resolve, 0));
        if (signal.aborted) return;
    }
    const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
    if (signal.aborted) return;
    return { crc: (crc ^ 0xffffffff) >>> 0, sha256: Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") };
}

export async function packageImageArchive(
    entries: readonly ArchiveEntry[], signal: AbortSignal,
): Promise<ImageResult<Readonly<{ blob: Blob; entries: readonly ArchiveMemberFact[] }>>> {
    if (signal.aborted) return fail("cancelled");
    if (!entries.length) return fail("invalid-option");
    if (entries.length > 20) return fail("resource-limit");
    const names = new Set<string>();
    const members = [];
    let total = 0;
    let overhead = 22;
    for (const entry of entries) {
        if (!entry || !safeName(entry.name) || entry.name !== entry.name.normalize("NFC") || names.has(entry.name.toLowerCase()) ||
            !(entry.blob instanceof Blob) || entry.blob.size <= 0) return fail("invalid-option");
        if (entry.blob.size > maxBytes - total) return fail("resource-limit");
        const name = encoder.encode(entry.name);
        total += entry.blob.size;
        overhead += 76 + 2 * name.length;
        members.push({ ...entry, encodedName: name });
        names.add(entry.name.toLowerCase());
    }
    const archiveSize = total + overhead;
    if (!Number.isSafeInteger(archiveSize) || archiveSize >= 0xffffffff) return fail("resource-limit");
    if (typeof globalThis.crypto?.subtle?.digest !== "function") return fail("runtime-unavailable");

    const local: BlobPart[] = [];
    const central: Uint8Array<ArrayBuffer>[] = [];
    const facts: ArchiveMemberFact[] = [];
    let offset = 0;
    let centralSize = 0;
    try {
        for (const { name, blob, encodedName } of members) {
            const info = await memberFacts(blob, signal);
            if (!info || signal.aborted) return fail("cancelled");
            const header = new Uint8Array(30 + encodedName.length);
            const h = new DataView(header.buffer);
            h.setUint32(0, 0x04034b50, true);
            h.setUint16(4, 20, true);
            h.setUint16(6, 0x800, true);
            h.setUint16(12, 0x21, true);
            h.setUint32(14, info.crc, true);
            h.setUint32(18, blob.size, true);
            h.setUint32(22, blob.size, true);
            h.setUint16(26, encodedName.length, true);
            header.set(encodedName, 30);
            local.push(header, blob);

            const record = new Uint8Array(46 + encodedName.length);
            const c = new DataView(record.buffer);
            c.setUint32(0, 0x02014b50, true);
            c.setUint16(4, 20, true);
            record.set(header.subarray(4, 30), 6);
            c.setUint32(42, offset, true);
            record.set(encodedName, 46);
            central.push(record);
            centralSize += record.length;
            offset += header.length + blob.size;
            facts.push({ name, byteLength: blob.size, sha256: info.sha256 });
        }
        const end = new Uint8Array(22);
        const e = new DataView(end.buffer);
        e.setUint32(0, 0x06054b50, true);
        e.setUint16(8, members.length, true);
        e.setUint16(10, members.length, true);
        e.setUint32(12, centralSize, true);
        e.setUint32(16, offset, true);
        if (signal.aborted) return fail("cancelled");
        const blob = new Blob([...local, ...central, end], { type: "application/zip" });
        if (blob.size !== archiveSize) return fail("protocol-failed");
        return { ok: true, value: { blob, entries: facts } };
    } catch {
        return fail(signal.aborted ? "cancelled" : "encode-failed");
    }
}
