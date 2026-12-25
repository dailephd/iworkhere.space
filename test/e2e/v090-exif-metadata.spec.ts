import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { expect, isolatedTest, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

const toolPath = "/tool/exif-viewer-remover";
const maxBytes = 25 * 1024 * 1024;
const fixtureRoot = path.resolve("test/fixtures/exif-metadata");
const manifest = JSON.parse(readFileSync(path.join(fixtureRoot, "manifest.json"), "utf8")) as {
    fixture: { file: string; bytes: number; sha256: string }[];
};
const b3Digest: Record<string, string> = {
    "B3-A-gray.jpg": "625f22c7ce772772c4d4f7ee95b0418d564c32d1473dda9e4dfe38e126883404",
    "B3-A-progressive.jpg": "491b1f13618048bf257362c47900a1f0569a01be1f814d48f81ec820ae5fefae",
    "B3-A-restart.jpg": "59698dcb6800ccd2ac56e2cce606fb10b5b7e0dcb1e3cd9efd5a560b98b9abb5",
    "B3-A-cmyk.jpg": "3a2cb652c697c05b66d3a9f6890580654a4f0fc361788d0e0ddc326504815af8",
};
const jpeg = {
    bare: "A01-no-exif.jpg",
    camera: "A02-camera-exposure.jpg",
    cameraBigEndian: "A02b-camera-exposure-bigendian.jpg",
    gps: "A03-gps.jpg",
    icc: "A05-icc.jpg",
    orientedIcc: "A05b-icc-with-exif-orientation-6.jpg",
    mixed: "A06-xmp-iptc.jpg",
    partial: "A07b-gps-pointer-out-of-range.jpg",
};
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function fixture(name: string): Buffer {
    const bytes = readFileSync(path.join(fixtureRoot, name));
    const record = manifest.fixture.find(value => value.file === name);
    if (record) expect(bytes.length, name).toBe(record.bytes);
    expect(sha256(bytes), name).toBe(record?.sha256 ?? b3Digest[name]);
    return bytes;
}

interface HeaderMarker {
    code: number;
    bytes: Buffer;
    payload: Buffer;
}

// Independent wire oracle for the small, baseline, single-scan known-answer
// inputs. It intentionally does not share the product's admission parser.
function header(bytes: Buffer): { markers: HeaderMarker[]; scanOffset: number } {
    expect(bytes.readUInt16BE(0)).toBe(0xffd8);
    const markers: HeaderMarker[] = [];
    let offset = 2;
    while (offset + 4 <= bytes.length) {
        expect(bytes[offset]).toBe(0xff);
        const code = bytes[offset + 1];
        const length = bytes.readUInt16BE(offset + 2);
        const end = offset + length + 2;
        expect(length).toBeGreaterThanOrEqual(2);
        expect(end).toBeLessThanOrEqual(bytes.length);
        markers.push({ code, bytes: bytes.subarray(offset, end), payload: bytes.subarray(offset + 4, end) });
        offset = end;
        if (code === 0xda) return { markers, scanOffset: end };
    }
    throw new Error("Fixture oracle expected one SOS marker");
}

function primaryEnd(bytes: Buffer): number {
    const end = bytes.indexOf(Buffer.from("ffd9", "hex"), header(bytes).scanOffset);
    expect(end).toBeGreaterThan(0);
    return end + 2;
}

function omitHeader(bytes: Buffer, codes: number[]): Buffer {
    const frame = header(bytes);
    return Buffer.concat([bytes.subarray(0, 2), ...frame.markers.filter(marker => !codes.includes(marker.code)).map(marker => marker.bytes),
        bytes.subarray(frame.scanOffset)]);
}

function canonicalOrientation(orientation: number): Buffer {
    const canonical = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000000000000000000", "hex");
    canonical[28] = orientation;
    return canonical;
}

function verifyDownload(source: Buffer, output: Buffer, orientation: number) {
    const before = header(source);
    const after = header(output);
    expect(primaryEnd(output)).toBe(output.length);
    const keepCodingMarker = (marker: HeaderMarker) => marker.code < 0xe0 || marker.code === 0xee;
    expect(after.markers.filter(keepCodingMarker).map(value => value.bytes.toString("hex")))
        .toEqual(before.markers.filter(keepCodingMarker).map(value => value.bytes.toString("hex")));
    expect(sha256(output.subarray(after.scanOffset, -2))).toBe(sha256(source.subarray(before.scanOffset, primaryEnd(source) - 2)));
    const outputApp = after.markers.filter(value => value.code >= 0xe0);
    const known = outputApp.every(({ code, payload }) =>
        (code === 0xe0 && payload.length === 14 && payload.subarray(0, 5).toString("latin1") === "JFIF\0" && payload[12] === 0 && payload[13] === 0) ||
        (code === 0xe1 && payload.subarray(0, 6).toString("latin1") === "Exif\0\0") ||
        (code === 0xe2 && payload.subarray(0, 12).toString("latin1") === "ICC_PROFILE\0") ||
        (code === 0xee && payload.subarray(0, 5).toString("latin1") === "Adobe"));
    expect(known, "Only retained JFIF, canonical orientation, ICC and Adobe markers").toBe(true);
    expect(outputApp.filter(value => value.code === 0xe1).map(value => value.bytes.toString("hex")))
        .toEqual(orientation === 1 ? [] : [canonicalOrientation(orientation).toString("hex")]);
    if (orientation !== 1) {
        expect(after.markers[after.markers[0].code === 0xe0 ? 1 : 0].bytes.toString("hex"))
            .toBe(canonicalOrientation(orientation).toString("hex"));
    }
    expect(outputApp.filter(value => value.code === 0xe2).map(value => value.bytes.toString("hex")))
        .toEqual(before.markers.filter(value => value.code === 0xe2).map(value => value.bytes.toString("hex")));
}

async function decoded(page: Page, bytes: Buffer) {
    return page.evaluate(async values => {
        const blob = new Blob([Uint8Array.from(values)], { type: "image/jpeg" });
        const url = URL.createObjectURL(blob);
        async function pixels(image: CanvasImageSource, width: number, height: number) {
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Independent decoder needs a 2D canvas");
            context.drawImage(image, 0, 0);
            const rgba = context.getImageData(0, 0, width, height).data;
            const hash = await crypto.subtle.digest("SHA-256", rgba);
            return { width, height, pixels: Array.from(new Uint8Array(hash)) };
        }
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const bitmap = await createImageBitmap(blob);
            try {
                return {
                    img: await pixels(image, image.naturalWidth, image.naturalHeight),
                    bitmap: await pixels(bitmap, bitmap.width, bitmap.height),
                };
            } finally {
                bitmap.close();
            }
        } finally {
            URL.revokeObjectURL(url);
        }
    }, Array.from(bytes));
}

const picker = (page: Page) => page.getByLabel("Choose JPEG image");
const removeButton = (page: Page) => page.getByRole("button", { name: "Remove metadata" });
const resultLink = (page: Page) => page.getByRole("link", { name: "Download JPEG" });
const summary = (page: Page) => page.getByRole("region", { name: "Original JPEG metadata" });
const toolAlert = (page: Page) => page.getByRole("region", { name: "Source JPEG" }).getByRole("alert");

async function openTool(page: Page, url = toolPath) {
    const response = await page.goto(url);
    expect(response?.status()).toBe(200);
    await waitForHydration(page);
    await expect(page.getByRole("heading", { name: "EXIF Viewer / Remover", exact: true })).toBeVisible();
}

async function choose(page: Page, bytes: Buffer, name = "local-source.jpg", mimeType = "image/jpeg") {
    await picker(page).setInputFiles({ name, mimeType, buffer: bytes });
}

async function downloaded(page: Page, name: string, info: TestInfo) {
    await expect(removeButton(page)).toBeEnabled();
    await removeButton(page).click();
    await expect(resultLink(page)).toBeVisible({ timeout: 32_000 });
    const mimeType = await resultLink(page).evaluate(async link => (await (await fetch((link as HTMLAnchorElement).href)).blob()).type);
    expect(mimeType).toBe("image/jpeg");
    const [download] = await Promise.all([page.waitForEvent("download"), resultLink(page).click()]);
    expect(download.suggestedFilename()).toBe(name);
    const filename = await download.path();
    if (!filename) throw new Error("Native JPEG download did not expose a local file");
    const bytes = readFileSync(filename);
    await info.attach("JPEG download identity", { contentType: "application/json", body: JSON.stringify({ bytes: bytes.length, sha256: sha256(bytes) }) });
    return bytes;
}

interface NativeProbe {
    begun: string[];
    ended: number;
    created: string[];
    revoked: string[];
    failure: string[];
    read: number[];
    sliced: number;
    hold: boolean;
    operationStart: number[];
    operationEnd: number[];
}

type ProbeWindow = Window & { exifB3?: NativeProbe };

async function installProbe(page: Page) {
    await page.addInitScript(() => {
        const trace: NativeProbe = {
            begun: [], ended: 0, created: [], revoked: [], failure: [], read: [], sliced: 0, hold: false,
            operationStart: [], operationEnd: [],
        };
        (window as ProbeWindow).exifB3 = trace;
        const NativeWorker = Worker;
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                trace.begun.push(new URL(url, location.href).href);
                const send = this.postMessage.bind(this);
                Object.defineProperty(this, "postMessage", {
                    value: (message: unknown, transfer: Transferable[]) => {
                        if (!trace.hold) send(message, transfer);
                    },
                });
                this.addEventListener("message", event => {
                    const packet = event.data;
                    if (packet?.status === "failed" && typeof packet.code === "string") trace.failure.push(packet.code);
                });
            }
            terminate() {
                trace.ended++;
                trace.operationEnd.push(performance.now());
                super.terminate();
            }
        };
        const read = FileReader.prototype.readAsArrayBuffer;
        FileReader.prototype.readAsArrayBuffer = function (blob: Blob) {
            trace.read.push(blob.size);
            return read.call(this, blob);
        };
        const slice = Blob.prototype.slice;
        Blob.prototype.slice = function (start?: number, end?: number, contentType?: string) {
            if (this instanceof File) {
                trace.sliced++;
                trace.operationStart.push(performance.now());
            }
            return slice.call(this, start, end, contentType);
        };
        const create = URL.createObjectURL.bind(URL);
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = object => {
            const url = create(object);
            if (object instanceof Blob && object.type === "image/jpeg") trace.created.push(url);
            return url;
        };
        URL.revokeObjectURL = url => {
            trace.revoked.push(url);
            revoke(url);
        };
    });
}

const resources = (page: Page) => page.evaluate(() => {
    const trace = (window as ProbeWindow).exifB3;
    if (!trace) throw new Error("EXIF native resource probe was not installed");
    return trace;
});

function holdWorkerRequests(page: Page, hold: boolean) {
    return page.evaluate(value => {
        const trace = (window as ProbeWindow).exifB3;
        if (!trace) throw new Error("EXIF native resource probe was not installed");
        trace.hold = value;
    }, hold);
}

function marker(code: number, payload: Buffer) {
    const prefix = Buffer.from([0xff, code, 0, 0]);
    prefix.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([prefix, payload]);
}

function thumbnailJpeg(): Buffer {
    const bytes = fixture(jpeg.camera);
    const jfif = header(bytes).markers[0];
    expect(jfif.payload.subarray(0, 5).toString("latin1")).toBe("JFIF\0");
    const rgb = Buffer.from([20, 90, 200]);
    const extendedJfif = marker(0xe0, Buffer.concat([jfif.payload.subarray(0, 12), Buffer.from([1, 1]), rgb]));
    const jfxx = marker(0xe0, Buffer.concat([Buffer.from("JFXX\0\x13\x01\x01", "latin1"), rgb]));
    return Buffer.concat([bytes.subarray(0, 2), extendedJfif, jfxx, bytes.subarray(2 + jfif.bytes.length)]);
}

test("A-I01 A-I03 A-E2E02 reads known camera and GPS values using the packaged worker and serves the exact notice", async ({ page, request }, info) => {
    await installProbe(page);
    await openTool(page);
    await expect(page.getByRole("link", { name: "Read the exifr license" })).toHaveAttribute("href", "/licenses/exifr-7.1.3-LICENSE.txt");
    const license = await request.get("/licenses/exifr-7.1.3-LICENSE.txt");
    expect(license.ok()).toBe(true);
    expect(sha256(await license.body())).toBe("e32a745bc4816c774d8e26bb9f04acde451b54669079e8b728d22fe9805c1225");
    for (const filename of [jpeg.camera, jpeg.cameraBigEndian, jpeg.gps]) {
        await choose(page, fixture(filename));
        const camera = summary(page).getByRole("region", { name: "EXIF", exact: true });
        await expect(camera.getByText("CANARY-MAKE", { exact: true })).toBeVisible();
        for (const value of ["CANARY-MODEL-X1", "0.004", "2.8", "400"]) {
            await expect(camera.getByText(value, { exact: true })).toBeVisible();
        }
        expect(await camera.getByText("2026:01:02 03:04:05", { exact: true }).count()).toBeGreaterThan(0);
        if (filename === jpeg.gps) {
            const values = await summary(page).getByRole("region", { name: "GPS (EXIF)" }).locator("dd").allTextContents();
            expect(Number(values[0])).toBeCloseTo(12.5824388889, 9);
            expect(Number(values[1])).toBeCloseTo(-98.1184722222, 9);
            expect(Number(values[2])).toBeCloseTo(123.4, 9);
        }
    }
    const trace = await resources(page);
    expect(trace.begun).toHaveLength(3);
    expect(trace.ended).toBe(3);
    expect(trace.failure).toEqual([]);
    for (const worker of new Set(trace.begun)) {
        expect(new URL(worker).origin).toBe(new URL(page.url()).origin);
        expect(new URL(worker).pathname).toMatch(/^\/_next\/static\/.+\.js$/);
        const resource = await request.get(worker);
        expect(resource.ok()).toBe(true);
        expect(resource.headers()["content-security-policy"]).toContain("script-src 'self' 'wasm-unsafe-eval'");
        await info.attach("EXIF packaged worker", { contentType: "application/json", body: JSON.stringify({
            path: new URL(worker).pathname, sha256: sha256(await resource.body()), csp: resource.headers()["content-security-policy"],
        }) });
    }
    const available = fixture(jpeg.gps);
    const output = await downloaded(page, "local-source-metadata-removed.jpg", info);
    verifyDownload(available, output, 1);
    expect(output.equals(fixture(jpeg.bare))).toBe(true);
});

test("A-I02 A-E2E01 preserves every orientation and both native decoded pixel paths", async ({ page }, info) => {
    await openTool(page);
    const unrotated = await decoded(page, fixture(jpeg.bare));
    for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const file = `A04-o${orientation}-orientation-${orientation}${orientation === 1 ? "-explicit" : ""}.jpg`;
        const source = fixture(file);
        await choose(page, source, `orientation-${orientation}.jpg`);
        await expect(summary(page)).toContainText(`64 × 32 px · Orientation ${orientation}`);
        const output = await downloaded(page, `orientation-${orientation}-metadata-removed.jpg`, info);
        verifyDownload(source, output, orientation);
        const inputFrame = await decoded(page, source);
        const outputFrame = await decoded(page, output);
        expect(outputFrame).toEqual(inputFrame);
        for (const mode of ["img", "bitmap"] as const) {
            expect([outputFrame[mode].width, outputFrame[mode].height]).toEqual(orientation < 5 ? [64, 32] : [32, 64]);
            if (orientation !== 1) expect(outputFrame[mode]).not.toEqual(unrotated[mode]);
        }
    }
});

test("A-I02 A-E2E01 preserves ICC bytes and displayed color with an ICC-drop negative control", async ({ page }, info) => {
    await openTool(page);
    for (const [file, orientation] of [[jpeg.icc, 1], [jpeg.orientedIcc, 6]] as const) {
        const source = fixture(file);
        await choose(page, source);
        await expect(summary(page)).toContainText("Validated ICC color profile present.");
        const output = await downloaded(page, "local-source-metadata-removed.jpg", info);
        await expect(page.getByRole("region", { name: "Verified JPEG result" })).toContainText("ICC color profile, which can contain vendor or device text");
        verifyDownload(source, output, orientation);
        const before = await decoded(page, source);
        expect(await decoded(page, output)).toEqual(before);
        const withoutIcc = await decoded(page, omitHeader(source, [0xe2]));
        for (const mode of ["img", "bitmap"] as const) expect(withoutIcc[mode].pixels).not.toEqual(before[mode].pixels);
    }
});

function appMarker(code: number, payload: Buffer): Buffer {
    const marker = Buffer.alloc(4);
    marker.writeUInt16BE(0xff00 | code);
    marker.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([marker, payload]);
}

function insertMetadataMarkers(source: Buffer, markers: Buffer[]): Buffer {
    const first = header(source).markers[0];
    const offset = first.code === 0xe0 && first.payload.subarray(0, 5).toString("latin1") === "JFIF\0"
        ? 2 + first.bytes.length
        : 2;
    return Buffer.concat([source.subarray(0, offset), ...markers, source.subarray(offset)]);
}

test("B4-R3 A-E2E01 preserves swapped ICC color and physically reordered fragments", async ({ page }, info) => {
    const source = fixture(jpeg.bare);
    const profile = fixture("icc-swapped-rg.icc");
    const icc = (sequence: number, total: number, bytes: Buffer) =>
        appMarker(0xe2, Buffer.concat([Buffer.from("ICC_PROFILE\0"), Buffer.from([sequence, total]), bytes]));
    const split = Math.floor(profile.length / 2);
    const first = icc(1, 2, profile.subarray(0, split));
    const second = icc(2, 2, profile.subarray(split));
    const single = insertMetadataMarkers(source, [icc(1, 1, profile)]);
    await openTool(page);
    const expected = await decoded(page, insertMetadataMarkers(source, [first, second]));
    expect(await decoded(page, single)).toEqual(expected);
    const absent = await decoded(page, source);
    for (const mode of ["img", "bitmap"] as const) expect(expected[mode].pixels).not.toEqual(absent[mode].pixels);
    for (const [label, input] of [["swapped", single], ["reordered", insertMetadataMarkers(source, [second, first])]] as const) {
        await choose(page, input, `${label}.jpg`);
        await expect(summary(page)).toContainText("Validated ICC color profile present.");
        const output = await downloaded(page, `${label}-metadata-removed.jpg`, info);
        verifyDownload(input, output, 1);
        expect(await decoded(page, input)).toEqual(expected);
        expect(await decoded(page, output)).toEqual(expected);
    }
});

test("B4-R3 A-E2E01 strips conflicting XMP and retains trusted EXIF orientation", async ({ page }, info) => {
    const reference = fixture("A04-o6-orientation-6.jpg");
    const xmp = appMarker(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0" +
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description ' +
        'xmlns:tiff="http://ns.adobe.com/tiff/1.0/" tiff:Orientation="1"/></rdf:RDF>'));
    const input = insertMetadataMarkers(reference, [xmp]);
    await openTool(page);
    await choose(page, input, "conflicting-xmp.jpg");
    await expect(summary(page).getByRole("region", { name: "XMP" })).toBeVisible();
    const output = await downloaded(page, "conflicting-xmp-metadata-removed.jpg", info);
    verifyDownload(input, output, 6);
    const expected = await decoded(page, reference);
    for (const mode of ["img", "bitmap"] as const) expect([expected[mode].width, expected[mode].height]).toEqual([32, 64]);
    expect(await decoded(page, input)).toEqual(expected);
    expect(await decoded(page, output)).toEqual(expected);
});

test("B4-R3 A-E2E02 displays inert markup-shaped EXIF metadata literally", async ({ page }, info) => {
    const input = Buffer.from(fixture(jpeg.camera));
    const original = Buffer.from("CANARY-MAKE");
    const markup = "<b>EXIF</b>";
    const offset = input.indexOf(original);
    expect(offset).toBeGreaterThan(0);
    expect(Buffer.byteLength(markup)).toBe(original.length);
    input.write(markup, offset, "ascii");
    await openTool(page);
    await choose(page, input, "markup-shaped-text.jpg");
    const exif = summary(page).getByRole("region", { name: "EXIF", exact: true });
    await expect(exif.getByText(markup, { exact: true })).toBeVisible();
    await expect(exif.locator("b").filter({ hasText: /^EXIF$/ })).toHaveCount(0);
    const output = await downloaded(page, "markup-shaped-text-metadata-removed.jpg", info);
    verifyDownload(input, output, 1);
    expect(output.includes(Buffer.from(markup))).toBe(false);
});

test("A-E2E01 A-E2E02 removes EXIF, JFIF and JFXX thumbnails and preserves legal grayscale", async ({ page }, info) => {
    await openTool(page);
    const source = thumbnailJpeg();
    await choose(page, source);
    await expect(summary(page)).toContainText("Embedded JFIF thumbnail present.");
    await expect(summary(page)).toContainText("Embedded JFXX thumbnail present.");
    const output = await downloaded(page, "local-source-metadata-removed.jpg", info);
    verifyDownload(source, output, 1);
    expect(output.equals(fixture(jpeg.bare))).toBe(true);

    const grayscale = fixture("B3-A-gray.jpg");
    expect(header(grayscale).markers.find(item => item.code === 0xc0)?.payload[5]).toBe(1);
    await choose(page, grayscale);
    await expect(summary(page)).toContainText("No supported metadata found.");
    const grayResult = await downloaded(page, "local-source-metadata-removed.jpg", info);
    verifyDownload(grayscale, grayResult, 1);
    expect(await decoded(page, grayResult)).toEqual(await decoded(page, grayscale));
});

test("A-E2E02 separates XMP and IPTC and distinguishes empty from incomplete inspection", async ({ page }, info) => {
    await openTool(page);
    const mixed = fixture(jpeg.mixed);
    await choose(page, mixed);
    await expect(summary(page).getByRole("region", { name: "XMP" })).toBeVisible();
    await expect(summary(page).getByRole("region", { name: "IPTC" })).toBeVisible();
    await expect(summary(page).getByRole("region", { name: "GPS (EXIF)" })).toHaveCount(0);
    const output = await downloaded(page, "local-source-metadata-removed.jpg", info);
    verifyDownload(mixed, output, 1);
    expect(output.equals(fixture(jpeg.bare))).toBe(true);

    await choose(page, fixture(jpeg.bare));
    await expect(summary(page)).toContainText("No supported metadata found.");
    await choose(page, fixture(jpeg.partial));
    await expect(summary(page).getByRole("status")).toHaveText("Some metadata could not be read.");
    await expect(summary(page).getByText("No supported metadata found.")).toHaveCount(0);
    const partial = await downloaded(page, "local-source-metadata-removed.jpg", info);
    verifyDownload(fixture(jpeg.partial), partial, 6);
});

test("A-E2E01 A-E2E02 refuses unsupported coding, damaged structures, ICC and non-JPEG inputs", async ({ page }) => {
    await openTool(page);
    const invalidIcc = Buffer.from(fixture(jpeg.icc));
    const iccTag = invalidIcc.indexOf(Buffer.from("ICC_PROFILE\0", "latin1"));
    expect(iccTag).toBeGreaterThan(0);
    invalidIcc[iccTag + 12] = 0;
    const examples = [
        { bytes: fixture("A10h-png-exif-chunk.png"), text: "does not have a JPEG signature" },
        { bytes: fixture("A08c-eoi-missing-only.jpg"), text: "structure could not be read safely" },
        { bytes: fixture("A10e-jumbf-app11.jpg"), text: "contains an unsupported structure" },
        { bytes: fixture("A10c-conflicting-orientation.jpg"), text: /orientation or colors.*choose another JPEG/i },
        { bytes: invalidIcc, text: /orientation or colors.*choose another JPEG/i },
        ...["progressive", "restart", "cmyk"].map(code => ({
            bytes: fixture(`B3-A-${code}.jpg`), text: "JPEG encoding is unsupported",
        })),
    ];
    for (const example of examples) {
        await choose(page, example.bytes);
        await expect(toolAlert(page)).toContainText(example.text);
        await expect(removeButton(page)).toBeDisabled();
        await expect(resultLink(page)).toHaveCount(0);
    }
});

test("A-E2E02 checks the corrected trailer and MPF precedence in native worker responses", async ({ page }) => {
    await installProbe(page);
    await openTool(page);
    const both = fixture("A10a-mpf-with-secondary-image.jpg");
    const mpfOnly = both.subarray(0, primaryEnd(both));
    expect(mpfOnly.includes(Buffer.from("MPF\0", "latin1"))).toBe(true);
    const samples = [fixture("A10b-trailing-nonzero-data.jpg"), mpfOnly, both];
    const codes = ["trailing-data", "mpf", "trailing-data"];
    for (const [index, bytes] of samples.entries()) {
        await choose(page, bytes);
        await expect(toolAlert(page)).toContainText("contains an unsupported structure");
        expect((await resources(page)).failure).toEqual(codes.slice(0, index + 1));
        await expect(resultLink(page)).toHaveCount(0);
    }
});

test("A-E2E03 cancels, replaces, resets and unmounts real workers and revokes stale result URLs", async ({ page }, info) => {
    await installProbe(page);
    await openTool(page);
    const held = () => holdWorkerRequests(page, true);
    const released = () => holdWorkerRequests(page, false);
    const observePending = async () => {
        await expect.poll(async () => {
            const trace = await resources(page);
            return trace.begun.length - trace.ended;
        }).toBe(1);
        await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    };
    const allStopped = async () => {
        await expect.poll(async () => {
            const trace = await resources(page);
            return trace.begun.length - trace.ended;
        }).toBe(0);
    };

    await held();
    await choose(page, fixture(jpeg.gps));
    await observePending();
    await page.getByRole("button", { name: "Cancel" }).click();
    await allStopped();
    await expect(picker(page)).toBeFocused();
    await expect(summary(page)).toHaveCount(0);

    await choose(page, fixture(jpeg.gps));
    await observePending();
    await released();
    const current = fixture(jpeg.bare);
    await choose(page, current, "replacement.jpg");
    await expect(summary(page)).toContainText("No supported metadata found.");
    await allStopped();
    const output = await downloaded(page, "replacement-metadata-removed.jpg", info);
    verifyDownload(current, output, 1);
    const retired = await resultLink(page).getAttribute("href");
    await held();
    await removeButton(page).click();
    await observePending();
    await expect(resultLink(page)).toHaveCount(0);
    expect((await resources(page)).revoked).toContain(retired);
    await page.getByRole("button", { name: "Cancel" }).click();
    await allStopped();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(picker(page)).toBeFocused();
    await expect(resultLink(page)).toHaveCount(0);

    await held();
    await choose(page, fixture(jpeg.gps));
    await observePending();
    await page.getByRole("button", { name: "Reset" }).click();
    await allStopped();
    await expect(summary(page)).toHaveCount(0);
    await expect(picker(page)).toHaveValue("");

    const started = page.waitForEvent("worker");
    await choose(page, fixture(jpeg.gps));
    await observePending();
    const worker = await started;
    const closed = worker.waitForEvent("close");
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Home" }).click();
    await closed;
    await expect(page).toHaveURL(/\/$/);
    await openTool(page);
    await choose(page, current, "after-exit.jpg");
    await expect(summary(page)).toContainText("No supported metadata found.");
    await expect(resultLink(page)).toHaveCount(0);
});

isolatedTest("A-I01 A-E2E03 contains an unavailable actual worker asset and recovers with a fresh operation", async ({ baseURL, createIsolatedContext }) => {
    const origin = new URL(baseURL!);
    expect(origin.protocol + "//" + origin.hostname).toBe("http://127.0.0.1");
    let blockedPath: string | null = null;
    let withheld = 0;
    // Chromium can load the initial dedicated-worker script outside Playwright routing.
    // As in v050-worker-runtime, control the actual HTTP delivery on a private loopback port.
    const proxy = createServer((incoming, outgoing) => {
        const route = incoming.url ?? "/";
        if (route === blockedPath) {
            withheld++;
            outgoing.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
            outgoing.end("B3 EXIF controlled worker fault");
            return;
        }
        const worker = /^\/_next\/static\/chunks\/turbopack-worker-/.test(route);
        const upstream = httpRequest({
            hostname: origin.hostname, port: origin.port, path: route, method: incoming.method, headers: incoming.headers,
        }, response => {
            outgoing.writeHead(response.statusCode ?? 502, worker ? { ...response.headers, "cache-control": "no-store" } : response.headers);
            response.pipe(outgoing);
        });
        upstream.on("error", () => outgoing.destroy());
        outgoing.on("close", () => upstream.destroy());
        incoming.pipe(upstream);
    });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const address = proxy.address();
    try {
        if (!address || typeof address === "string") throw new Error("Missing EXIF loopback proxy address");
        const proxyOrigin = `http://127.0.0.1:${address.port}`;
        const context = await createIsolatedContext({ serviceWorkers: "block", baseURL: proxyOrigin });
        const page = await context.newPage();
        await installProbe(page);
        await openTool(page, proxyOrigin + toolPath);
        await choose(page, fixture(jpeg.bare));
        await expect(summary(page)).toContainText("No supported metadata found.");
        const worker = new URL((await resources(page)).begun[0]);
        expect(worker.origin).toBe(proxyOrigin);
        expect(worker.pathname).toMatch(/^\/_next\/static\/chunks\/turbopack-worker-.+\.js$/);
        blockedPath = worker.pathname + worker.search;

        await choose(page, fixture(jpeg.gps), "fault.jpg");
        await expect(toolAlert(page)).toContainText(/couldn.t finish processing this JPEG/i);
        expect(withheld).toBe(1);
        expect((await resources(page)).ended).toBe(2);
        await expect(resultLink(page)).toHaveCount(0);

        blockedPath = null;
        await page.getByRole("button", { name: "Retry inspection" }).click();
        await expect(summary(page).getByText("CANARY-MAKE")).toBeVisible();
        expect((await resources(page)).ended).toBe(3);
    } finally {
        proxy.close();
        proxy.closeAllConnections();
    }
});

test("A-E2E04 keeps idle pages worker-free and metadata and filenames inside the hydrated tool", async ({ page }) => {
    const requests: string[] = [];
    const consoleLog: string[] = [];
    page.on("request", request => requests.push(request.url(), request.postData() ?? ""));
    page.on("console", message => consoleLog.push(message.text()));
    await installProbe(page);
    for (const url of ["/", "/category/image", "/tool/length-converter", toolPath]) {
        await page.goto(url);
        await waitForHydration(page);
        expect((await resources(page)).begun, url).toEqual([]);
    }
    await picker(page).focus();
    await expect(picker(page)).toBeFocused();
    const persistence = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }));
    const before = await persistence();
    const priorRequests = [...requests];
    const filename = "PRIVATE-EXIF-B3-ORBIT-3819.jpg";
    await choose(page, fixture(jpeg.gps), filename);
    await expect(summary(page).getByText("CANARY-MAKE")).toBeVisible();
    await removeButton(page).press("Enter");
    await expect(resultLink(page)).toBeVisible();
    const trace = await resources(page);
    expect(trace.begun).toHaveLength(2);
    expect(trace.ended).toBe(2);
    for (const worker of trace.begun) expect(priorRequests).not.toContain(worker);
    const after = await persistence();
    if (process.env.B3_EXPECT_ENABLED_CONTENT_TELEMETRY === "true") {
        await expect.poll(() => requests.some(data => data.includes('"event":"tool_execution_succeeded"') && data.includes('"toolId":"exif-viewer-remover"'))).toBe(true);
        expect(after).toEqual(before);
    } else {
        const oldCounter = JSON.parse(before.local.analytic_event_count ?? "{}") as Record<string, number>;
        const expectedCounter = { ...oldCounter };
        for (const event of ["tool_interacted", "tool_calculation_ready", "tool_execution_attempted", "tool_execution_succeeded"]) {
            expectedCounter[event] = (expectedCounter[event] ?? 0) + 1;
        }
        expect(after).toEqual({ ...before, local: { ...before.local, analytic_event_count: JSON.stringify(expectedCounter) } });
    }
    expect(new URL(page.url()).search + new URL(page.url()).hash).toBe("");
    await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const observed = [...requests, ...consoleLog, page.url(), JSON.stringify(after)].join("\n");
    for (const canary of [filename, "CANARY-MAKE", "CANARY-MODEL-X1", "12.582438", "-98.118472", fixture(jpeg.gps).toString("base64")]) {
        expect(observed).not.toContain(canary);
    }
});

test("A-E2E05 refuses 25 MiB plus one before reading or starting a worker", async ({ page }) => {
    await installProbe(page);
    await openTool(page);
    // Build an exact-size browser File in the page to avoid passing 25 MiB through Playwright's file chooser serialization.
    await picker(page).evaluate((element, size) => {
        const carrier = new DataTransfer();
        carrier.items.add(new File([new Uint8Array(size)], "oversize.jpg", { type: "image/jpeg" }));
        const input = element as HTMLInputElement;
        input.files = carrier.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }, maxBytes + 1);
    await expect(toolAlert(page)).toContainText("exceeds the 25 MiB source limit");
    expect(await resources(page)).toMatchObject({ begun: [], read: [], sliced: 0 });
    await expect(resultLink(page)).toHaveCount(0);
});

test("A-E2E05 processes a digest-pinned 30 MP source at the exact byte ceiling under the 30 second operation deadline", async ({ page }, info) => {
    test.setTimeout(80_000);
    const retained = process.env.E2E_EXIF_L1_FIXTURE ?? path.resolve("test/fixtures/exif-metadata/qualification/L1-near-limit-30mp.jpg");
    const source = readFileSync(retained);
    expect(source.length).toBe(25_798_310);
    expect(sha256(source)).toBe("722fd000e827270a206d68bd02086cf4a798f3680317a277b71a20485f2319fb");
    const frame = header(source).markers.find(item => item.code === 0xc0);
    expect(frame?.payload.readUInt16BE(1)).toBe(5000);
    expect(frame?.payload.readUInt16BE(3)).toBe(6000);
    const padded = Buffer.alloc(maxBytes);
    source.copy(padded);

    await installProbe(page);
    await openTool(page);
    const start = performance.now();
    await choose(page, padded, "near-limit.jpg");
    await expect(summary(page)).toContainText("6000 × 5000 px · Orientation 6", { timeout: 32_000 });
    const inspectMs = performance.now() - start;
    const removeStart = performance.now();
    const output = await downloaded(page, "near-limit-metadata-removed.jpg", info);
    const removeMs = performance.now() - removeStart;
    verifyDownload(padded, output, 6);
    const trace = await resources(page);
    expect(trace.ended).toBe(2);
    expect(trace.operationStart).toHaveLength(2);
    const workerOperationMs = trace.operationEnd.map((end, index) => end - trace.operationStart[index]);
    for (const elapsed of workerOperationMs) expect(elapsed).toBeLessThan(30_000);
    await info.attach("Ceiling fixture and elapsed browser observations", { contentType: "application/json", body: JSON.stringify({
        sourceBytes: padded.length, sourceSha256: sha256(padded), width: 6000, height: 5000,
        inspectMs, removeAndDownloadMs: removeMs, workerOperationMs, platform: process.platform, project: info.project.name,
    }) });
});
