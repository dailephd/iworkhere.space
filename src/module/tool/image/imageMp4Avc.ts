export interface AvcConfiguration {
    codec: string;
    description: Uint8Array<ArrayBuffer>;
    codedWidth: number;
    codedHeight: number;
    width: number;
    height: number;
}

function need(condition: unknown): asserts condition {
    if (!condition) throw new Error("Unsupported AVC configuration");
}

// Read enough of the sole SPS to constrain dimensions, chroma, bit depth,
// progressive layout, pixel aspect ratio and SDR color before native decoding.
function spsDimensions(nal: Uint8Array) {
    const rbsp: number[] = [];
    let zeroes = 0;
    for (const byte of nal.subarray(1)) {
        if (zeroes === 2 && byte === 3) { zeroes = 0; continue; }
        rbsp.push(byte);
        zeroes = byte === 0 ? zeroes + 1 : 0;
    }
    let at = 0;
    function u(count: number) {
        need(at + count <= rbsp.length * 8);
        let value = 0;
        for (let i = 0; i < count; i++, at++) value = (value << 1) | ((rbsp[at >> 3] >> (7 - (at & 7))) & 1);
        return value;
    }
    function ue() {
        let n = 0;
        while (u(1) === 0) { n++; need(n <= 24); }
        return 2 ** n - 1 + u(n);
    }
    const profile = u(8);
    u(16);
    need(ue() === 0);
    if (profile === 100) {
        need(ue() === 1 && ue() === 0 && ue() === 0 && u(1) === 0);
        need(u(1) === 0); // Default scaling lists.
    } else need(profile === 66 || profile === 77);
    need(ue() <= 12);
    const order = ue();
    if (order === 0) need(ue() <= 12);
    else need(order === 2);
    need(ue() <= 16 && u(1) === 0);
    const codedWidth = 16 * (ue() + 1);
    const codedHeight = 16 * (ue() + 1);
    need(u(1) === 1);
    u(1);
    let width = codedWidth;
    let height = codedHeight;
    if (u(1)) {
        const left = ue(), right = ue(), top = ue(), bottom = ue();
        need(left === 0 && top === 0);
        width -= 2 * right;
        height -= 2 * bottom;
    }
    need(width > 0 && height > 0 && u(1) === 1);
    if (u(1)) {
        const aspect = u(8);
        need(aspect === 1 || (aspect === 255 && u(16) === 1 && u(16) === 1));
    }
    if (u(1)) u(1);
    need(u(1) === 1);
    u(3);
    need(u(1) === 0 && u(1) === 1 && [1, 2].includes(u(8)) && [1, 2].includes(u(8)) && u(8) === 1);
    if (u(1)) need(ue() === 0 && ue() === 0); // Default chroma sample location.
    return { codedWidth, codedHeight, width, height };
}

export function readAvcConfiguration(description: Uint8Array<ArrayBuffer>): AvcConfiguration {
    need(description.length >= 11 && description.length <= 4096);
    const [version, profile, compatibility, level, length, sequenceCount] = description;
    need(version === 1 && length === 0xff && sequenceCount === 0xe1);
    let offset = 6;
    function parameter(type: number) {
        need(offset + 3 <= description.length);
        const size = description[offset] * 256 + description[offset + 1];
        offset += 2;
        need(size > 0 && offset + size <= description.length && (description[offset] & 0x9f) === type);
        const nal = description.subarray(offset, offset + size);
        offset += size;
        return nal;
    }
    const sps = parameter(7);
    need(sps[1] === profile && sps[2] === compatibility && sps[3] === level && description[offset++] === 1);
    const pps = parameter(8);
    need((pps[1] & 0xc0) === 0xc0); // PPS 0 references SPS 0.
    if (offset < description.length) {
        need(profile === 100 && description.length - offset === 4 &&
            description[offset] === 0xfd && description[offset + 1] === 0xf8 &&
            description[offset + 2] === 0xf8 && description[offset + 3] === 0);
    }
    const codec = "avc1." + [profile, compatibility, level].map(value => value.toString(16).padStart(2, "0")).join("");
    return { ...spsDimensions(sps), codec, description };
}

function validSupplementalInfo(view: DataView, start: number, end: number) {
    let at = start;
    let zeros = 0;
    function next() {
        if (at >= end) return -1;
        let byte = view.getUint8(at++);
        if (zeros === 2 && byte === 3) {
            zeros = 0;
            if (at >= end) return -1;
            byte = view.getUint8(at++);
            if (byte > 3) return -1;
        }
        zeros = byte === 0 ? zeros + 1 : 0;
        return byte;
    }
    while (at < end) {
        const type = next();
        if (type === 128) return at === end;
        // Restrict SEI to timing, recovery information and unregistered user
        // data. Other extensions include alternative transfer and HDR metadata.
        if (type !== 0 && type !== 1 && type !== 5 && type !== 6) return false;
        let length = 0;
        let part;
        do {
            part = next();
            if (part < 0) return false;
            length += part;
        } while (part === 255);
        if (length > end - at) return false;
        for (let i = 0; i < length; i++) if (next() < 0) return false;
    }
    return false;
}

export function validAvcSample(view: DataView, offset: number, size: number, sync: boolean) {
    const end = offset + size;
    let picture = false;
    let count = 0;
    while (offset < end) {
        if (++count > 256 || end - offset < 5) return false;
        const length = view.getUint32(offset);
        offset += 4;
        if (!length || length > end - offset) return false;
        const header = view.getUint8(offset);
        const type = header & 31;
        if ((header & 128) || ![1, 5, 6, 9, 12].includes(type)) return false;
        if (type === 6 && !validSupplementalInfo(view, offset + 1, offset + length)) return false;
        if (type === 1 || type === 5) {
            if (sync !== (type === 5)) return false;
            picture = true;
        }
        offset += length;
    }
    return picture;
}
