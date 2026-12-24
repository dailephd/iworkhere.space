/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExifMetadataTool } from "./ExifMetadataTool";
import type { ExifClientOutcome } from "./exifMetadata.client";
import type { ExifInspection, ExifRetention } from "./exifMetadata";

const mocked = vi.hoisted(() => ({ start: vi.fn(), track: vi.fn() }));
vi.mock("./exifMetadata.client", () => ({ startExifOperation: mocked.start }));
vi.mock("@/module/observability", () => ({ trackEvent: mocked.track }));

const normal: ExifInspection = {
    width: 64, height: 32, orientation: 1, presentFamily: [], fields: [], status: "read",
    hasValidatedIcc: false, hasJfifThumbnail: false, hasJfxxThumbnail: false, hasComment: false,
};
const retention: ExifRetention = { orientation: 6, icc: true, jfif: true, adobeApp14: true };
const setQuery = vi.fn();
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();
let host: HTMLDivElement;
let root: Root | null;
let operations: { resolve: (outcome: ExifClientOutcome) => void; cancel: ReturnType<typeof vi.fn> }[];
let file: File;

function input() {
    const element = host.querySelector<HTMLInputElement>("input[type=file]");
    if (!element) throw new Error("Expected file input");
    return element;
}
function getButton(text: string) {
    return [...host.querySelectorAll("button")].find(button => button.textContent === text);
}
async function click(text: string) {
    const button = getButton(text);
    expect(button).toBeDefined();
    await act(async () => button?.click());
}
async function choose(source: File | null = file) {
    const element = input();
    Object.defineProperty(element, "files", { configurable: true, value: source ? [source] : [] });
    await act(async () => element.dispatchEvent(new Event("change", { bubbles: true })));
}
async function resolve(index: number, outcome: ExifClientOutcome) {
    await act(async () => operations[index].resolve(outcome));
}
async function ready(inspection = normal) {
    const index = operations.length;
    await choose();
    await resolve(index, { status: "inspected", inspection });
}
function removed(info = retention): ExifClientOutcome {
    return { status: "removed", blob: new Blob([new Uint8Array([255, 216, 42, 255, 217])], { type: "image/jpeg" }), retention: info };
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    operations = [];
    mocked.start.mockImplementation(() => {
        const result = Promise.withResolvers<ExifClientOutcome>();
        const cancel = vi.fn();
        operations.push({ resolve: result.resolve, cancel });
        return { promise: result.promise, cancel };
    });
    let token = 0;
    createObjectURL.mockImplementation(() => "blob:exif-test-" + ++token);
    file = new File(["private image bytes"], "private.name.jpg", { type: "image/jpeg" });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(<ExifMetadataTool toolId="exif-viewer-remover" setQuery={setQuery} />));
});

afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

it("A-T13.01 renders only local JPEG intake and the idle scope", () => {
    expect(input().accept).toBe(".jpg,.jpeg,image/jpeg");
    expect(input().multiple).toBe(false);
    expect(input().labels?.[0].textContent).toContain("Choose JPEG image");
    expect(host.textContent).toContain("Baseline JPEG only. Maximum 25 MiB and 30 megapixels.");
    expect(host.textContent).toContain("processed locally in your browser");
    expect(host.querySelector("[role=status], [role=alert], a, img, canvas")).toBeNull();
    expect(mocked.start).not.toHaveBeenCalled();
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
});

it("A-T13.02 preserves existing result when the chooser returns no file", async () => {
    await ready();
    await click("Remove metadata");
    await resolve(1, removed());
    const link = host.querySelector("a");
    await choose(null);
    expect(host.querySelector("a")).toBe(link);
    expect(host.textContent).toContain("private.name.jpg");
    expect(mocked.start).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).not.toHaveBeenCalled();
});

it("A-T13.03 A-T13.04 starts automatic inspection then unlocks removal and shows actual groups", async () => {
    await choose();
    expect(mocked.start).toHaveBeenCalledExactlyOnceWith({ id: 1, operation: "inspect", file });
    expect(host.querySelector("[role=status]")?.textContent).toContain("Reading metadata");
    expect(getButton("Remove metadata")?.disabled).toBe(true);
    expect(host.querySelector("a")).toBeNull();
    await resolve(0, { status: "inspected", inspection: {
        ...normal, orientation: 6, presentFamily: ["EXIF", "GPS (EXIF)", "XMP", "IPTC"],
        fields: [
            { family: "EXIF", label: "Camera make", value: "Known camera" },
            { family: "GPS (EXIF)", label: "Latitude", value: "42" },
            { family: "XMP", label: "Creator", value: "Local author" },
            { family: "IPTC", label: "Byline", value: "Local byline" },
        ],
        hasJfifThumbnail: true, hasJfxxThumbnail: true, hasValidatedIcc: true, hasComment: true,
    } });
    expect(host.textContent).toContain("64 × 32 px · Orientation 6");
    for (const [family, value] of [["EXIF", "Known camera"], ["GPS (EXIF)", "42"], ["XMP", "Local author"], ["IPTC", "Local byline"]]) {
        expect(host.querySelector(`[aria-label="${family}"]`)?.textContent).toContain(value);
    }
    expect(getButton("Remove metadata")?.disabled).toBe(false);
    for (const text of ["Validated ICC", "JFIF thumbnail", "JFXX thumbnail", "JPEG comment"]) expect(host.textContent).toContain(text);
});

it("A-T13.05 enables verified removal on a read without removable metadata", async () => {
    await ready();
    expect(host.textContent).toContain("No supported metadata found.");
    await click("Remove metadata");
    await resolve(1, removed({ orientation: null, icc: false, jfif: true, adobeApp14: false }));
    expect(host.querySelector("a")).not.toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[aria-label="Verified JPEG result"] li')?.textContent).toBe("JFIF density information");
});

it("A-T13.08 A-T13.09 discloses retained items conditionally and offers one local native link", async () => {
    await ready({ ...normal, orientation: 6, hasValidatedIcc: true });
    await click("Remove metadata");
    expect(mocked.start).toHaveBeenNthCalledWith(2, { id: 2, operation: "remove", file });
    expect(host.querySelector('[role="status"]')?.textContent).toContain("Removing metadata");
    expect(host.querySelector("a")).toBeNull();
    const verified = removed();
    await resolve(1, verified);
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(verified.status === "removed" && verified.blob);
    let link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe("blob:exif-test-1");
    expect(link?.download).toBe("private.name-metadata-removed.jpg");
    expect(host.querySelectorAll("a")).toHaveLength(1);
    for (const text of ["Orientation 6", "ICC color profile", "vendor or device text", "JFIF density information", "Adobe APP14"]) {
        expect(host.querySelector('[aria-label="Verified JPEG result"]')?.textContent).toContain(text);
    }
    link?.addEventListener("click", event => event.preventDefault(), { once: true });
    await act(async () => link?.click());
    expect(host.querySelector("a")).toBe(link);
    await click("Remove metadata");
    await resolve(2, removed({ orientation: null, icc: false, jfif: false, adobeApp14: false }));
    link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe("blob:exif-test-2");
    expect(host.querySelector('[aria-label="Verified JPEG result"] li')).toBeNull();
    expect(host.textContent).not.toMatch(/metadata[- ]free|anonymous/i);
});

it.each([
    ["retains orientation alone", { orientation: 6, icc: false, jfif: false, adobeApp14: false }, "Orientation 6"],
    ["retains ICC alone", { orientation: null, icc: true, jfif: false, adobeApp14: false }, "ICC color profile"],
    ["retains JFIF alone", { orientation: null, icc: false, jfif: true, adobeApp14: false }, "JFIF density information"],
    ["retains Adobe alone", { orientation: null, icc: false, jfif: false, adobeApp14: true }, "Adobe APP14"],
] as const)("A-T13.08 %s without implying another retained family", async (_label, info, text) => {
    await ready({ ...normal, orientation: info.orientation ?? 1, hasValidatedIcc: info.icc });
    await click("Remove metadata");
    await resolve(1, removed(info));
    const items = host.querySelectorAll('[aria-label="Verified JPEG result"] li');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain(text);
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", { toolId: "exif-viewer-remover", slug: "exif-viewer-remover" }]]);
});

it.each(["size", "not-jpeg", "dimensions", "unsupported-coding", "unsupported-app", "mpf", "trailing-data", "icc", "orientation"] as const)(
    "A-T13.06 shows a fixed refusal for %s without claiming no metadata", async code => {
        await choose();
        await resolve(0, { status: "failed", code });
        const alert = host.querySelector('[role="alert"]');
        expect(alert?.textContent).toMatch(/Choose/);
        expect(host.textContent).not.toContain("No supported metadata found.");
        expect(getButton("Remove metadata")?.disabled).toBe(true);
        expect(getButton("Retry inspection")).toBeUndefined();
        expect(host.querySelector("a")).toBeNull();
        expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    },
);

it.each(["partial", "unreadable"] as const)("A-T13.07 reports %s inspection and keeps removal available", async status => {
    await ready({
        ...normal, status, orientation: 6, presentFamily: ["EXIF"],
        fields: status === "partial" ? [{ family: "EXIF", label: "Artist", value: "Local author" }] : [],
    });
    expect(host.textContent).toContain("Some metadata could not be read.");
    expect(host.textContent).toContain("Orientation 6");
    expect(host.textContent?.includes("Local author")).toBe(status === "partial");
    expect(host.textContent).not.toContain("No supported metadata found.");
    expect(getButton("Remove metadata")?.disabled).toBe(false);
});

it("A-T13.10 retries transient inspection and removal faults with fresh operations", async () => {
    await choose();
    await resolve(0, { status: "failed", code: "start" });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Inspection");
    expect(host.querySelector("a")).toBeNull();
    await click("Retry inspection");
    expect(mocked.start).toHaveBeenNthCalledWith(2, { id: 2, operation: "inspect", file });
    await resolve(1, { status: "inspected", inspection: normal });
    await click("Remove metadata");
    await resolve(2, { status: "failed", code: "output" });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Removal");
    expect(host.querySelector("a")).toBeNull();
    await click("Remove metadata");
    expect(mocked.start).toHaveBeenNthCalledWith(4, { id: 4, operation: "remove", file });
    await resolve(3, removed());
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector("a")).not.toBeNull();
});

it("A-T13.11 cancels pending inspection or removal and keeps only applicable selected state", async () => {
    await choose();
    await click("Cancel");
    expect(operations[0].cancel).toHaveBeenCalledOnce();
    await resolve(0, { status: "inspected", inspection: { ...normal, width: 991 } });
    expect(host.textContent).toContain("private.name.jpg");
    expect(host.textContent).not.toContain("991");
    expect(getButton("Retry inspection")).toBeDefined();
    await click("Retry inspection");
    await resolve(1, { status: "inspected", inspection: normal });
    await click("Remove metadata");
    await click("Cancel");
    await resolve(2, removed());
    expect(operations[2].cancel).toHaveBeenCalledOnce();
    expect(getButton("Remove metadata")?.disabled).toBe(false);
    expect(host.textContent).toContain("Original JPEG metadata");
    expect(host.querySelector("[role=alert], a")).toBeNull();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("A-T13.12 revokes the prior URL on re-run and suppresses a duplicate activation", async () => {
    await ready();
    await click("Remove metadata");
    await resolve(1, removed());
    const button = getButton("Remove metadata");
    await act(async () => { button?.click(); button?.click(); });
    expect(operations).toHaveLength(3);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:exif-test-1");
    expect(host.querySelector("a")).toBeNull();
    await resolve(2, removed());
    expect(host.querySelector("a")?.getAttribute("href")).toBe("blob:exif-test-2");
});

it.each([["stale success before B", true, true], ["stale failure after B", false, false]] as const)(
    "A-T13.13 replaces source A with B and ignores %s", async (_label, success, beforeB) => {
        await ready();
        await click("Remove metadata");
        const next = new File(["B"], "next.jpg");
        await choose(next);
        expect(operations[1].cancel).toHaveBeenCalledOnce();
        expect(mocked.start).toHaveBeenNthCalledWith(3, { id: 3, operation: "inspect", file: next });
        const late = success ? removed() : ({ status: "failed", code: "deadline" } as const);
        if (beforeB) await resolve(1, late);
        await resolve(2, { status: "inspected", inspection: { ...normal, width: 27 } });
        if (!beforeB) await resolve(1, late);
        expect(host.textContent).toContain("next.jpg");
        expect(host.textContent).toContain("27 × 32 px");
        expect(host.textContent).not.toContain("private.name.jpg");
        expect(host.querySelector("[role=alert], a")).toBeNull();
        expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    },
);

it("A-T13.14 clears previous output before an invalid replacement is diagnosed", async () => {
    await ready();
    await click("Remove metadata");
    await resolve(1, removed());
    await choose(new File(["bad"], "bad.jpg"));
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:exif-test-1");
    expect(host.querySelector("a")).toBeNull();
    await resolve(2, { status: "failed", code: "not-jpeg" });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("JPEG signature");
    expect(host.textContent).not.toContain("Original JPEG metadata");
    expect(createObjectURL).toHaveBeenCalledOnce();
});

it("A-T13.15 A-T13.16 resets input and focus, ignores stale work, and reselects the identical File", async () => {
    await choose();
    const setter = vi.fn();
    Object.defineProperty(input(), "value", { get: () => "private", set: setter, configurable: true });
    await click("Reset");
    expect(setter).toHaveBeenCalledExactlyOnceWith("");
    expect(document.activeElement).toBe(input());
    expect(operations[0].cancel).toHaveBeenCalledOnce();
    await resolve(0, { status: "inspected", inspection: normal });
    expect(host.textContent).not.toContain("Original JPEG metadata");
    await ready();
    expect(mocked.start).toHaveBeenNthCalledWith(2, { id: 2, operation: "inspect", file });
    await click("Remove metadata");
    await resolve(2, removed());
    const reset = getButton("Reset");
    await act(async () => { reset?.click(); reset?.click(); });
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:exif-test-1");
    expect(host.querySelector("a,[role=alert]")).toBeNull();
    expect(host.textContent).not.toContain("private.name.jpg");
});

it("A-T13.17 cancels pending work on unmount and suppresses stale success telemetry", async () => {
    await ready();
    await click("Remove metadata");
    await act(async () => root?.unmount());
    root = null;
    expect(operations[1].cancel).toHaveBeenCalledOnce();
    await resolve(1, removed());
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(host.textContent).toBe("");
});

it("A-T13.17 unmount revokes the previous verified result exactly once", async () => {
    await ready();
    await click("Remove metadata");
    await resolve(1, removed());
    await act(async () => root?.unmount());
    root = null;
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:exif-test-1");
});

it("A-T11.06 A-T13.18 renders canary strings literally and tracks only a committed result", async () => {
    const canary = '<img src=x onerror="private">';
    file = new File(["local scan"], canary + ".jpg", { type: "image/jpeg" });
    await ready({
        ...normal, width: 4321, presentFamily: ["EXIF", "GPS (EXIF)", "XMP", "IPTC"],
        fields: [
            { family: "EXIF", label: "Camera make", value: canary },
            { family: "GPS (EXIF)", label: "Latitude", value: "12.3456789" },
            { family: "XMP", label: "Creator", value: canary },
            { family: "IPTC", label: "Byline", value: canary },
        ],
    });
    expect(host.textContent?.split(canary).length).toBe(5);
    expect(host.querySelector("img,script")).toBeNull();
    const before = window.location.href;
    const fetch = vi.fn();
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const push = vi.spyOn(History.prototype, "pushState");
    const replace = vi.spyOn(History.prototype, "replaceState");
    vi.stubGlobal("fetch", fetch);
    createObjectURL.mockImplementationOnce(() => { throw new Error("private filename diagnostic"); });
    await click("Remove metadata");
    await resolve(1, removed());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("could not be prepared");
    expect(host.textContent).not.toContain("private filename diagnostic");
    expect(host.querySelector("a")).toBeNull();
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await click("Remove metadata");
    await resolve(2, removed());
    expect(mocked.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", { toolId: "exif-viewer-remover", slug: "exif-viewer-remover" }]]);
    expect(host.querySelector("a")?.download).toBe(canary + "-metadata-removed.jpg");
    expect(host.querySelector("img,script")).toBeNull();
    expect(window.location.href).toBe(before);
    expect(setQuery).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    storage.mockRestore();
    push.mockRestore();
    replace.mockRestore();
});
