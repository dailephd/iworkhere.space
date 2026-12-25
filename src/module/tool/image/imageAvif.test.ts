import { describe, expect, it } from "vitest";
import { inspectAvifStill } from "./imageAvif";
import { MAX_SOURCE_BYTES } from "./imageFile";

// Independently made from four constant RGBA quadrants by sharp 0.35.5/libheif 1.23.5.
const alphaFixture = "AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAXBtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABlAABAAAAAAAAAE8AAgAAAAAB4wABAAAAAAAAACcAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAr2lwcnAAAACKaXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAEAAAAAgAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAcAAAAAA5waXhpAAAAAAEIAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAdaXBtYQAAAAAAAAACAAEDgQIDAAIEhAIFhgAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAfm1kYXQSAAoJOBU/+0gIaDSAMkARAiNSgADyAADuIS4sJ98YNCKOsmNOS8mpbmP+51/rjuYa3pYts6TfoXm1ZKinLEA1zVDYmxLTMvJEDiFDkjLAEgAKBhgVP/sKgDIbEMAAAQDpRjkan9IMTn2hTU6tPQ4f7eCLlN8o";
const candidateFixture = "AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUEAAAGNbWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAsaWxvYwAAAABEAAACAAEAAAABAAAB5wAAAEQAAgAAAAEAAAG1AAAAMgAAAEJpaW5mAAAAAAACAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAAAaaW5mZQIAAAAAAgAAYXYwMUFscGhhAAAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAw2lwcnAAAACdaXBjbwAAABRpc3BlAAAAAAAAAIAAAABAAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgSAAAAAAABNjb2xybmNseAACAAIABoAAAAAOcGl4aQAAAAABCAAAAAxhdjFDgQAcAAAAADhhdXhDAAAAAHVybjptcGVnOm1wZWdCOmNpY3A6c3lzdGVtczphdXhpbGlhcnk6YWxwaGEAAAAAHmlwbWEAAAAAAAAAAgABBAECgwQAAgQBBYYHAAAAfm1kYXQSAAoGGBl//sKgMiYQAAC0VANo/xpgxhkIJyauFfHCGhBAhijY9A5sC/x6woWZKZlmIBIACgk4GX/+wgQEDSAyNRDAAAAgtFVVN7AEZyGZ/DPBkLbyCotVujv0CfTfWXI/fWjx10h+TvJltdVhSueM77Q8ULvm";
const independent = () => Buffer.from(alphaFixture, "base64");
const candidate = () => Buffer.from(candidateFixture, "base64");

describe("still AVIF admission", () => {
    it("admits the independent and exact encoder stills by actual bytes", () => {
        expect(inspectAvifStill(independent())).toEqual({ ok: true, value: {
            dimensions: { width: 64, height: 32 }, alpha: "present", bitDepth: 8,
            orientation: "normalized", rotation: 0, mirrored: false,
        } });
        expect(inspectAvifStill(candidate())).toMatchObject({ ok: true, value: { dimensions: { width: 128, height: 64 } } });
    });

    it.each([
        ["size-zero", (bytes: Buffer) => bytes.writeUInt32BE(0)],
        ["extended size", (bytes: Buffer) => bytes.writeUInt32BE(1)],
        ["wrong AVIF brand", (bytes: Buffer) => { bytes.write("heic", 8); bytes.write("heic", 20); }],
        ["sequence brand", (bytes: Buffer) => bytes.write("avis", 20)],
        ["track box", (bytes: Buffer) => bytes.write("moov", bytes.indexOf("meta"))],
        ["out-of-bounds item", (bytes: Buffer) => bytes.writeUInt32BE(bytes.length, bytes.indexOf("iloc") + 16)],
        ["three items", (bytes: Buffer) => bytes.writeUInt16BE(3, bytes.indexOf("iinf") + 8)],
        ["missing essential codec config", (bytes: Buffer) => { bytes[bytes.indexOf("ipma") + 15] = 1; }],
        ["unsupported auxiliary link", (bytes: Buffer) => bytes.write("thmb", bytes.indexOf("auxl"))],
        ["malformed alpha identifier", (bytes: Buffer) => bytes.write("depth", bytes.indexOf(":alpha") + 1)],
        ["high bit depth", (bytes: Buffer) => { bytes[bytes.indexOf("av1C") + 6] |= 0x40; }],
        ["encoded rotation", (bytes: Buffer) => bytes.write("irot", bytes.indexOf("pixi"))],
        ["encoded mirror", (bytes: Buffer) => bytes.write("imir", bytes.indexOf("pixi"))],
        ["decoded area beyond 30 MP", (bytes: Buffer) => {
            const ispe = bytes.indexOf("ispe");
            bytes.writeUInt32BE(30_000_001, ispe + 8);
            bytes.writeUInt32BE(1, ispe + 12);
        }],
    ] as const)("refuses %s", (_reason, change) => {
        const bytes = independent();
        change(bytes);
        expect(inspectAvifStill(bytes).ok).toBe(false);
    });

    it.each([16, 18])("refuses explicit HDR transfer %i", transfer => {
        const bytes = candidate();
        bytes.writeUInt16BE(transfer, bytes.indexOf("nclx") + 6);
        expect(inspectAvifStill(bytes)).toMatchObject({ ok: false, code: "unsupported-representation" });
    });

    it("refuses truncation and distinguishes the exact byte cap", () => {
        const bytes = independent();
        expect(inspectAvifStill(bytes.subarray(0, -1)).ok).toBe(false);
        const max = Buffer.alloc(MAX_SOURCE_BYTES);
        bytes.copy(max);
        max.writeUInt32BE(max.length - bytes.length, bytes.length);
        max.write("free", bytes.length + 4);
        expect(inspectAvifStill(max).ok).toBe(true);
        expect(inspectAvifStill(new Uint8Array(MAX_SOURCE_BYTES + 1))).toMatchObject({ ok: false, code: "resource-limit" });
    });
});
