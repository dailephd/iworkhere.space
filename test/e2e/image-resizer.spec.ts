import { readFile } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForFileInput } from "./support/hydration";

function resizerPng(width: number, height: number, translucent = false, animation = false): Buffer {
    const chunk = (type: string, payload: Buffer) => {
        const body = Buffer.concat([Buffer.from(type), payload]);
        const size = Buffer.alloc(4), crc = Buffer.alloc(4);
        size.writeUInt32BE(payload.length);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([size, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; header[9] = 6;
    const stride = width * 4 + 1;
    const scanlines = Buffer.alloc(height * stride);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = y * stride + 1 + x * 4;
            const color = x < width / 4 ? 0 : x < width * 3 / 4 ? 1 : 2;
            scanlines[at + color] = 255;
            scanlines[at + 3] = translucent && x < width / 4 ? 0 : 255;
        }
    }
    const data = deflateSync(scanlines);
    const animationControl = Buffer.alloc(8);
    animationControl.writeUInt32BE(2);
    const frame = Buffer.alloc(26);
    frame.writeUInt32BE(width, 4); frame.writeUInt32BE(height, 8); frame.writeUInt16BE(1, 20); frame.writeUInt16BE(10, 22);
    const second = Buffer.from(frame); second.writeUInt32BE(1);
    return Buffer.concat([Buffer.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", header),
        ...(animation ? [chunk("acTL", animationControl), chunk("fcTL", frame)] : []), chunk("IDAT", data),
        ...(animation ? [chunk("fcTL", second), chunk("fdAT", Buffer.concat([Buffer.of(0, 0, 0, 2), data]))] : []), chunk("IEND", Buffer.alloc(0))]);
}

async function advancedInput(page: Page, width: number, height: number, alpha = false, animation = false) {
    await page.goto("/tool/image-resizer");
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles({ name: "r5-local-private.png", mimeType: "image/jpeg", buffer: resizerPng(width, height, alpha, animation) });
    await expect(page.getByText("Source: " + width + " × " + height + " px")).toBeVisible();
    await page.getByRole("button", { name: "Advanced resize", exact: true }).press("Enter");
}

async function box(page: Page, mode: string, width: number, height: number) {
    await page.getByLabel("Resize mode").selectOption(mode);
    await page.getByLabel("Width", { exact: true }).fill(String(width));
    await page.getByLabel("Height", { exact: true }).fill(String(height));
}

async function blobDownload(page: Page, action: Locator) {
    const pending = page.waitForEvent("download");
    await action.click();
    const download = await pending;
    const target = await download.path();
    return { name: download.suggestedFilename(), bytes: await readFile(target) };
}

async function readVariant(page: Page, bytes: Buffer, positions: [number, number][]) {
    return page.evaluate(async ({ encoded, positions }) => {
        const data = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([data], { type: "image/png" }));
        const image = new Image();
        try {
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(image, 0, 0);
            return { width: canvas.width, height: canvas.height,
                pixels: positions.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]) };
        } finally { URL.revokeObjectURL(url); }
    }, { encoded: bytes.toString("base64"), positions });
}

function independentZip(bytes: Buffer) {
    const end = bytes.length - 22;
    expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
    const count = bytes.readUInt16LE(end + 10);
    let central = bytes.readUInt32LE(end + 16);
    const localEnd = central;
    let local = 0;
    const members = [];
    for (let i = 0; i < count; i++) {
        expect(bytes.readUInt32LE(central)).toBe(0x02014b50);
        expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
        expect(bytes.readUInt32LE(central + 42)).toBe(local);
        expect(bytes.readUInt16LE(central + 10)).toBe(0);
        const nameBytes = bytes.readUInt16LE(central + 28);
        const name = bytes.toString("utf8", central + 46, central + 46 + nameBytes);
        expect(bytes.toString("utf8", local + 30, local + 30 + nameBytes)).toBe(name);
        const size = bytes.readUInt32LE(central + 24);
        const start = local + 30 + nameBytes;
        const body = bytes.subarray(start, start + size);
        expect(crc32(body)).toBe(bytes.readUInt32LE(central + 16));
        members.push({ name, bytes: body });
        central += 46 + nameBytes;
        local = start + size;
    }
    expect(central).toBe(end);
    expect(local).toBe(localEnd);
    return members;
}

test("I09-T01/T03 advanced PNG geometry and verified ordered ZIP match individual downloads", async ({ page }) => {
    const red = [255, 0, 0, 255], green = [0, 255, 0, 255], blue = [0, 0, 255, 255];
    await advancedInput(page, 400, 200);
    for (let index = 0; index < 3; index++) {
        if (index) await page.getByRole("button", { name: "Add variant" }).click();
        await box(page, "crop", 100, 100);
        await page.getByLabel("Focal X (%)", { exact: true }).fill(String([50, 0, 100][index]));
    }
    await expect(page.getByText("Planned output: 100 × 100 px")).toBeVisible();
    await expect(page.getByText(/Source crop: 200 × 200 px/)).toBeVisible();
    await page.getByRole("button", { name: "Create variants" }).press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "3 of 3 variants ready" })).toBeVisible();
    const expected = [[green, green], [red, green], [green, blue]];
    const individual = [];
    for (let i = 0; i < 3; i++) {
        const action = page.getByRole("link", { name: "Download variant " + (i + 1), exact: true });
        const download = await blobDownload(page, action);
        expect(download.name).toBe("r5-local-private-100x100" + (i ? "-" + (i + 1) : "") + ".png");
        expect(await readVariant(page, download.bytes, [[10, 50], [90, 50]])).toEqual({ width: 100, height: 100, pixels: expected[i] });
        individual.push(download);
    }
    const zip = await blobDownload(page, page.getByRole("button", { name: "Download ZIP", exact: true }));
    expect(zip.name).toBe("r5-local-private-variants.zip");
    expect(independentZip(zip.bytes)).toEqual(individual);
    await expect(page.getByRole("img", { name: "Selected resized variant preview" })).toBeVisible();
    await expectFixedFooterKeepsActionsReachable(page, [page.getByRole("link", { name: "Download variant 3" })]);

    await box(page, "fit", 100, 100);
    await expect(page.getByText("Planned output: 100 × 50 px")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download variant 3" })).toHaveCount(0);
    await page.getByRole("button", { name: "Create variants" }).click();
    const fit = await blobDownload(page, page.getByRole("link", { name: "Download variant 3" }));
    expect(await readVariant(page, fit.bytes, [[12, 25], [50, 25], [87, 25]])).toEqual({ width: 100, height: 50, pixels: [red, green, blue] });
});

test("I09-T01/T02 checks padding alpha, constrained geometry and centimeters at 300 DPI", async ({ page }) => {
    await advancedInput(page, 50, 25, true);
    await page.getByLabel("Prevent upscaling").check();
    for (const mode of ["crop", "resize"]) {
        await box(page, mode, 100, 100);
        await page.getByRole("button", { name: "Create variants" }).click();
        await expect(page.getByRole("alert").filter({ hasText: "This size would enlarge" })).toBeVisible();
    }
    await box(page, "fit", 100, 100);
    await expect(page.getByText("Planned output: 50 × 25 px")).toBeVisible();
    await box(page, "pad", 100, 100);
    await expect(page.getByText(/Padding .*25, 37, 25, 38 px/)).toBeVisible();
    await page.getByRole("button", { name: "Create variants" }).click();
    const transparent = await blobDownload(page, page.getByRole("link", { name: "Download variant 1" }));
    expect(await readVariant(page, transparent.bytes, [[5, 5], [50, 40]])).toEqual({
        width: 100, height: 100, pixels: [[0, 0, 0, 0], [0, 255, 0, 255]],
    });
    await page.getByLabel("Padding fill").selectOption("solid");
    await page.getByLabel("Padding color").fill("#070b13");
    await page.getByRole("button", { name: "Create variants" }).click();
    const pad = await blobDownload(page, page.getByRole("link", { name: "Download variant 1" }));
    expect(await readVariant(page, pad.bytes, [[5, 5], [30, 40], [50, 40], [50, 62]])).toEqual({
        width: 100, height: 100, pixels: [[7, 11, 19, 255], [0, 0, 0, 0], [0, 255, 0, 255], [7, 11, 19, 255]],
    });
    await page.getByLabel("Prevent upscaling").uncheck();
    await page.getByLabel("Resize mode").selectOption("resize");
    await page.getByRole("combobox", { name: "Unit", exact: true }).selectOption("cm");
    await page.getByLabel("Width", { exact: true }).fill("2.54");
    await page.getByLabel("Height", { exact: true }).fill("5.08");
    await expect(page.getByRole("spinbutton", { name: /^DPI/ })).toHaveValue("300");
    await expect(page.getByText(/DPI calculates pixels only/)).toBeVisible();
    await expect(page.getByText("Planned output: 300 × 600 px")).toBeVisible();
    await page.getByRole("button", { name: "Create variants" }).click();
    const physical = await blobDownload(page, page.getByRole("link", { name: "Download variant 1" }));
    expect(await readVariant(page, physical.bytes, [[150, 300]])).toEqual({
        width: 300, height: 600, pixels: [[0, 255, 0, 255]],
    });
});

test("I09-T03 partial real batch keeps its valid output and requires ZIP acknowledgement", async ({ page }) => {
    await advancedInput(page, 400, 200);
    await box(page, "fit", 100, 100);
    await page.getByRole("button", { name: "Add variant" }).click();
    await box(page, "resize", 65536, 1);
    await page.getByRole("button", { name: "Create variants" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1 of 2 variants ready" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download variant 2" })).toHaveCount(0);
    const zipButton = page.getByRole("button", { name: "Download ZIP", exact: true });
    await expect(zipButton).toBeDisabled();
    await page.getByLabel("Download successful variants only").check();
    const zip = await blobDownload(page, zipButton);
    expect(independentZip(zip.bytes).map(member => member.name)).toEqual(["r5-local-private-100x50.png"]);
});

test("I09-T04 cancels a deferred real second encode and Reset revokes adopted results", async ({ page }) => {
    await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.toBlob;
        const revoke = URL.revokeObjectURL;
        const revoked: string[] = [];
        Object.assign(window, { revokedVariants: revoked });
        URL.revokeObjectURL = function (url) {
            revoked.push(url);
            revoke.call(this, url);
        };
        let count = 0;
        HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
            if (++count !== 2) { original.call(this, callback, ...args); return; }
            original.call(this, blob => {
                Object.assign(window, { releaseVariant: () => callback(blob) });
            }, ...args);
        };
    });
    await advancedInput(page, 400, 200);
    await box(page, "fit", 100, 100);
    await page.getByRole("button", { name: "Add variant" }).click();
    await box(page, "fit", 120, 120);
    await page.getByRole("button", { name: "Create variants" }).click();
    await page.waitForFunction(() => "releaseVariant" in window);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.evaluate(() => (window as unknown as { releaseVariant(): void }).releaseVariant());
    await expect(page.getByRole("status").filter({ hasText: "1 of 2 variants ready (cancelled)" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download variant 2" })).toHaveCount(0);
    const url = await page.getByRole("link", { name: "Download variant 1" }).getAttribute("href");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download variant 1" })).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { revokedVariants: string[] }).revokedVariants)).toContain(url);
});

test("I09-T06 Advanced refuses APNG locally; keyboard still returns to legacy resize", async ({ page }) => {
    const outbound: string[] = [];
    page.on("request", request => outbound.push(request.url() + (request.postData() ?? "")));
    await advancedInput(page, 50, 25, false, true);
    await page.getByRole("button", { name: "Create variants" }).press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "Advanced resize needs a verified still image" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download ZIP" })).toHaveCount(0);
    await page.getByRole("button", { name: "Basic resize" }).press("Enter");
    await expect(page.getByLabel("Preserve aspect ratio")).toBeChecked();
    await page.getByRole("button", { name: "Resize image" }).press("Enter");
    await expect(page.getByRole("link", { name: "Download resized image" })).toBeVisible();
    expect(outbound.every(url => !url.includes("r5-local-private.png") && !url.includes("data:image/"))).toBe(true);
    expect(await page.evaluate(() => Object.keys(localStorage).every(key => !localStorage.getItem(key)?.includes("r5-local-private")))).toBe(true);
});

const fixturePath = (extension: string) => path.resolve(`test/fixtures/images/resizer-source.${extension}`);

/** The ordinary-flow footer follows the content and leaves natural scrolling and processed actions intact. */
async function expectFixedFooterKeepsActionsReachable(page: Page, actions: Locator[]) {
    const hrefs = async () => Promise.all(actions.map(action => action.getAttribute("href")));
    const before = await hrefs();
    expect(before.every(href => !!href)).toBe(true);
    {
        const state = "always-open";
        const layout = await page.evaluate(() => {
            const element = document.querySelector("footer")!, main = document.querySelector("main")!;
            return { position: getComputedStyle(element).position,
                scrollOwner: document.scrollingElement?.tagName, mainOverflow: getComputedStyle(main).overflowY, horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
        });
        expect(layout, `${state} footer layout`).toEqual({ position: "static", scrollOwner: "HTML", mainOverflow: "visible", horizontalOverflow: false });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const end = await page.evaluate(() => ({ mainBottom: document.querySelector("main")!.getBoundingClientRect().bottom, footerTop: document.querySelector("footer")!.getBoundingClientRect().top }));
        expect(end.mainBottom, `${state}: the last content can be brought above the footer`).toBeLessThanOrEqual(end.footerTop + 1);
        for (const action of actions) {
            await action.evaluate(element => element.scrollIntoView({ block: "nearest" }));
            await expect(action).toBeInViewport();
            const reachable = await action.evaluate(element => {
                const box = element.getBoundingClientRect(), footerBox = document.querySelector("footer")!.getBoundingClientRect();
                const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
                return { notBeneathFooter: box.bottom <= footerBox.top + 1, receivesPointer: !!hit && element.contains(hit) };
            });
            expect(reachable, `${state}: the action is not obstructed by the footer`).toEqual({ notBeneathFooter: true, receivesPointer: true });
        }
    }
    expect(await hrefs(), "The footer leaves the processed result untouched").toEqual(before);
}

async function selectSource(page: Page, extension = "jpg") {
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles(fixturePath(extension));
    await expect(page.getByText(/Source: 80 × 60 px/)).toBeVisible();
    await expect(page.getByRole("img", { name: "Selected source image preview", exact: true })).toBeVisible();
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue("80");
    await expect(page.getByLabel("Height", { exact: true })).toHaveValue("60");
    await expect(page.getByLabel("Preserve aspect ratio")).toBeChecked();
}

async function resizeTo(page: Page, width = "40") {
    await page.getByLabel("Width", { exact: true }).fill(width);
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Resized image ready" })).toBeVisible();
}

async function inspectResult(page: Page) {
    const image = page.getByRole("img", { name: "Resized image preview", exact: true });
    await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    return image.evaluate(async element => {
        const preview = element as HTMLImageElement;
        const blob = await (await fetch(preview.src)).blob();
        const bitmap = await createImageBitmap(blob);
        try {
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext("2d")!;
            context.drawImage(bitmap, 0, 0);
            return {
                width: preview.naturalWidth, height: preview.naturalHeight,
                decodedWidth: bitmap.width, decodedHeight: bitmap.height,
                mime: blob.type, bytes: blob.size, alpha: context.getImageData(2, 2, 1, 1).data[3],
            };
        } finally { bitmap.close(); }
    });
}

test("resizer route, image category and discovery use existing routing", async ({ page }) => {
    expect((await page.goto("/tool/image-resizer"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Image Resizer", exact: true })).toBeVisible();
    await expect(page.getByLabel("Choose image")).toBeVisible();
    await page.goto("/category/image");
    await page.getByRole("link", { name: "Image Resizer", exact: false }).click();
    await expect(page).toHaveURL(/\/tool\/image-resizer$/);
    await page.goto("/discover");
    await page.getByRole("main").getByRole("link", { name: /Image Resizer/ }).click();
    await expect(page).toHaveURL(/\/tool\/image-resizer$/);
});

for (const [extension, mime] of [["jpg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"]]) {
    test(`${extension} resizes locally with exact dimensions, MIME and download`, async ({ page }, testInfo) => {
        await page.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.toBlob;
            const encoding: { mime?: string; quality?: number }[] = [];
            Object.assign(window, { resizerEncoding: encoding });
            HTMLCanvasElement.prototype.toBlob = function(callback, type, quality) {
                encoding.push({ mime: type, quality });
                return original.call(this, callback, type, quality);
            };
        });
        await page.goto("/tool/image-resizer");
        await selectSource(page, extension);
        const previewStage = page.getByRole("region", { name: "Image preview and result" });
        await expect(previewStage.getByRole("img", { name: "Selected source image preview" })).toBeVisible();
        const workspace = await page.evaluate(() => {
            const stage = document.querySelector('[aria-label="Image preview and result"]')!.getBoundingClientRect();
            const source = document.querySelector('[aria-labelledby="resizer-source-title"]')!.getBoundingClientRect();
            return { width: innerWidth, stageWidth: stage.width, sourceWidth: source.width, horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
        });
        expect(workspace.horizontalOverflow).toBe(false);
        if (workspace.width >= 1024) {
            expect(workspace.sourceWidth).toBeGreaterThanOrEqual(280);
            expect(workspace.sourceWidth).toBeLessThanOrEqual(340);
            expect(workspace.stageWidth).toBeGreaterThan(workspace.sourceWidth);
        } else {
            const order = await page.evaluate(() => {
                const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;
                return [top('[aria-labelledby="resizer-source-title"]'), top('[aria-label="Image preview and result"]'), top('[aria-labelledby="resizer-dimension-title"]')];
            });
            expect(order[0]).toBeLessThan(order[1]);
            expect(order[1]).toBeLessThan(order[2]);
        }
        await page.getByLabel("Width", { exact: true }).fill("40");
        await expect(page.getByLabel("Height", { exact: true })).toHaveValue("30");
        await resizeTo(page);
        await expect(previewStage.getByRole("img", { name: "Resized image preview" })).toBeVisible();
        const result = await inspectResult(page);
        expect(result).toMatchObject({ width: 40, height: 30, decodedWidth: 40, decodedHeight: 30, mime });
        expect(result.bytes).toBeGreaterThan(0);
        expect(result.alpha).toBe(extension === "png" ? 0 : 255);
        const encoding = await page.evaluate(() => (window as unknown as { resizerEncoding: { mime: string; quality?: number }[] }).resizerEncoding);
        expect(encoding).toEqual([{ mime, quality: extension === "png" ? undefined : 0.92 }]);
        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("link", { name: "Download resized image", exact: true }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe(`resizer-source-40x30.${extension}`);
        const downloadedPath = testInfo.outputPath(`resized.${extension}`);
        await download.saveAs(downloadedPath);
        expect((await readFile(downloadedPath)).length).toBeGreaterThan(0);
        await testInfo.attach("resize-proof", { body: JSON.stringify({ ...result, encoding, filename: download.suggestedFilename() }), contentType: "application/json" });
    });
}

test("unlocked dimensions change the aspect ratio and fit the responsive workspace", async ({ page }, testInfo) => {
    await page.goto("/tool/image-resizer");
    await selectSource(page);
    await page.getByLabel("Preserve aspect ratio").uncheck();
    await page.getByLabel("Width", { exact: true }).fill("35");
    await page.getByLabel("Height", { exact: true }).fill("20");
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Resized image ready" })).toBeVisible();
    expect(await inspectResult(page)).toMatchObject({ width: 35, height: 20 });
    const layout = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        return { horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
            scrollOwner: document.scrollingElement?.tagName, mainOverflow: getComputedStyle(main).overflowY,
            previewsFit: [...document.querySelectorAll("main img")].every(image => image.getBoundingClientRect().width <= main.clientWidth),
        };
    });
    expect(layout).toEqual({ horizontalOverflow: false, scrollOwner: "HTML", mainOverflow: "visible", previewsFit: true });
    await expectFixedFooterKeepsActionsReachable(page, [page.getByRole("link", { name: "Download resized image" })]);
    await page.getByRole("link", { name: "Download resized image" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("link", { name: "Download resized image" })).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    await testInfo.attach("responsive-resizer", { body: JSON.stringify(layout), contentType: "application/json" });
});

test("unsupported and empty files produce recoverable validation feedback", async ({ page }) => {
    await page.goto("/tool/image-resizer");
    await waitForFileInput(page, page.getByLabel("Choose image"));
    await page.getByLabel("Choose image").setInputFiles({ name: "wrong.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("not valid JPEG, PNG, or WebP image content");
    await page.getByLabel("Choose image").setInputFiles({ name: "empty.png", mimeType: "image/png", buffer: Buffer.alloc(0) });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("non-empty");
    await expect(page.getByRole("main").getByRole("img").and(page.locator(":not([data-example-asset])"))).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
});

test("supported signature with corrupt payload fails browser decode recoverably", async ({ page }) => {
    await page.goto("/tool/image-resizer");
    await waitForFileInput(page, page.getByLabel("Choose image"));
    await page.getByLabel("Choose image").setInputFiles({ name: "corrupt.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]) });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be decoded");
    await expect(page.getByRole("main").getByRole("img").and(page.locator(":not([data-example-asset])"))).toHaveCount(0);
    await selectSource(page);
    await resizeTo(page);
});

test("actual signature overrides misleading filename and declared MIME", async ({ page }) => {
    await page.goto("/tool/image-resizer");
    await waitForFileInput(page, page.getByLabel("Choose image"));
    await page.getByLabel("Choose image").setInputFiles({ name: "misleading.png", mimeType: "image/webp", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 80 × 60 px/)).toBeVisible();
    await resizeTo(page);
    expect(await inspectResult(page)).toMatchObject({ mime: "image/jpeg" });
    await expect(page.getByRole("link", { name: "Download resized image" })).toHaveAttribute("download", "misleading-40x30.jpg");
});

test("target resource limit and invalid dimensions block processing", async ({ page }) => {
    await page.goto("/tool/image-resizer");
    await selectSource(page);
    await page.getByLabel("Preserve aspect ratio").uncheck();
    await page.getByLabel("Width", { exact: true }).fill("6000");
    await page.getByLabel("Height", { exact: true }).fill("5001");
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("30,000,000 pixels (30 MP)");
    await page.getByLabel("Width", { exact: true }).fill("0");
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Width must be a positive whole number");
    await page.getByLabel("Width", { exact: true }).fill("40");
    await page.getByLabel("Height", { exact: true }).fill("1.5");
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Height must be a positive whole number");
    await expect(page.getByRole("img", { name: "Resized image preview" })).toHaveCount(0);
});

test("source and result URLs are revoked on replacement, Reset and unmount", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
        const log = { created: [] as string[], revoked: [] as string[] };
        Object.assign(window, { resizerUrls: log });
        const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = blob => { const url = create(blob); log.created.push(url); return url; };
        URL.revokeObjectURL = url => { log.revoked.push(url); revoke(url); };
    });
    const urls = () => page.evaluate(() => (window as unknown as { resizerUrls: { created: string[]; revoked: string[] } }).resizerUrls);
    await page.goto("/tool/image-resizer");
    await selectSource(page); await resizeTo(page); await inspectResult(page);
    expect((await urls()).created).toHaveLength(2);
    await selectSource(page, "png");
    expect((await urls()).revoked.slice().sort()).toEqual((await urls()).created.slice(0, 2).sort());
    await resizeTo(page); await inspectResult(page);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("region", { name: "Image preview and result" }).getByRole("img")).toHaveCount(0);
    expect((await urls()).revoked.slice().sort()).toEqual((await urls()).created.slice().sort());
    await expect(page.getByLabel("Choose image")).toHaveValue("");
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Preserve aspect ratio")).toBeChecked();
    await selectSource(page, "png"); await resizeTo(page); await inspectResult(page);
    // Below 1024px the primary links are inside the Menu.
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "All tools", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect.poll(async () => (await urls()).revoked.length).toBe(6);
    const log = await urls(); expect(log.revoked.slice().sort()).toEqual(log.created.slice().sort());
    await testInfo.attach("object-url-lifecycle", { body: JSON.stringify(log), contentType: "application/json" });
});

test("Reset and new selection reject a pending stale resize and close its bitmap", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
        const native = window.createImageBitmap.bind(window);
        const control = { hold: false, pending: false, closed: false, release: () => {} };
        Object.assign(window, { resizerDecode: control });
        window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
            const operation = native(...args);
            if (!control.hold) return operation;
            control.hold = false;
            return operation.then(bitmap => new Promise<ImageBitmap>(resolve => {
                const close = bitmap.close.bind(bitmap);
                bitmap.close = () => { control.closed = true; close(); };
                control.pending = true;
                control.release = () => resolve(bitmap);
            }));
        }) as typeof createImageBitmap;
    });
    await page.goto("/tool/image-resizer"); await selectSource(page);
    await page.evaluate(() => { (window as unknown as { resizerDecode: { hold: boolean } }).resizerDecode.hold = true; });
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { resizerDecode: { pending: boolean } }).resizerDecode.pending)).toBe(true);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await selectSource(page, "png");
    await page.evaluate(() => { (window as unknown as { resizerDecode: { release: () => void } }).resizerDecode.release(); });
    await expect.poll(() => page.evaluate(() => (window as unknown as { resizerDecode: { closed: boolean } }).resizerDecode.closed)).toBe(true);
    await expect(page.getByText("resizer-source.png", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue("80");
    await expect(page.getByRole("img", { name: "Resized image preview" })).toHaveCount(0);
    await testInfo.attach("stale-operation", { body: JSON.stringify({ reset: true, newerSelectionPreserved: true, staleBitmapClosed: true, staleResultAdopted: false }), contentType: "application/json" });
});

test("selected file information stays outside URL and network requests", async ({ page }, testInfo) => {
    const marker = "PRIVATE_FILENAME_MARKER";
    const requests: { url: string; body: string | null }[] = [];
    page.on("request", request => requests.push({ url: request.url(), body: request.postData() }));
    await page.goto("/tool/image-resizer");
    await waitForFileInput(page, page.getByLabel("Choose image"));
    await page.getByLabel("Choose image").setInputFiles({ name: `${marker}.jpg`, mimeType: "image/jpeg", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 80 × 60 px/)).toBeVisible();
    await resizeTo(page);
    expect(page.url()).not.toContain(marker);
    expect(new URL(page.url()).search).toBe("");
    expect(requests.every(request => !request.url.includes(marker) && !request.body?.includes(marker))).toBe(true);
    const api = requests.filter(request => new URL(request.url).pathname.startsWith("/api/"));
    expect(api.every(request => !/image\/jpeg|blob:|80.?60|40.?30/.test(request.body ?? ""))).toBe(true);
    expect(requests.filter(request => request.body && new URL(request.url).pathname !== "/api/log")).toEqual([]);
    await testInfo.attach("file-privacy", { body: JSON.stringify({ url: page.url(), markerAbsentFromRequests: true, apiRequests: api }), contentType: "application/json" });
});

for (const failure of ["context", "encoding"] as const) {
    test(`canvas ${failure} failure stays inside the tool`, async ({ page }) => {
        await page.goto("/tool/image-resizer"); await selectSource(page);
        await page.evaluate(kind => {
            if (kind === "context") HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
            else HTMLCanvasElement.prototype.toBlob = callback => callback(null);
        }, failure);
        await page.getByRole("button", { name: "Resize image", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText(failure === "context" ? "could not create the canvas" : "could not encode");
        await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
        await expect(page.getByRole("img", { name: "Resized image preview" })).toHaveCount(0);
    });
}
