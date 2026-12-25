/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Mp4ToMp3Tool } from "./Mp4ToMp3Tool";
import type { Mp4ClientInput, Mp4Operation } from "./mp4ToMp3.client";

const mock = vi.hoisted(() => ({ start: vi.fn(), track: vi.fn() }));
vi.mock("./mp4ToMp3.client", () => ({ startMp4Operation: mock.start }));
vi.mock("@/module/observability", () => ({ trackEvent: mock.track }));

const makeUrl = vi.fn();
const revoke = vi.fn();
const setQuery = vi.fn();
type Result = Awaited<Mp4Operation["promise"]>;
let element: HTMLDivElement;
let root: Root | null;
let operations: { finish(outcome: Result): void; input: Mp4ClientInput; cancel: ReturnType<typeof vi.fn> }[];
const localFile = (name = "private movie.mp4") => new File(["test media"], name);
const success = () => ({
    ok: true as const, value: { blob: new Blob(["qualified MP3"], { type: "audio/mpeg" }),
        encoding: { channels: 2 as const, hz: 44100 as const, kbps: 192 as const } },
});
const find = (label: string) => [...element.querySelectorAll("button")].find(button => button.textContent?.trim() === label);
const picker = () => element.querySelector<HTMLInputElement>("input[type=file]")!;
const alert = () => element.querySelector('[role="alert"]');
const link = () => element.querySelector<HTMLAnchorElement>("a[download]");

async function select(...files: File[]) {
    Object.defineProperty(picker(), "files", { configurable: true, value: files });
    await act(async () => { picker().dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(text: string) {
    const button = find(text);
    expect(button).toBeDefined();
    await act(async () => { button?.click(); });
}
async function finish(index: number, result: Result) {
    await act(async () => { operations[index].finish(result); });
}
async function remove() {
    await act(async () => { root?.unmount(); });
    root = null;
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: makeUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    makeUrl.mockReset().mockReturnValue("blob:verified-media");
    operations = [];
    mock.start.mockImplementation((input: Mp4ClientInput) => {
        input.onAdmitted?.();
        const result = Promise.withResolvers<Result>();
        const cancel = vi.fn();
        operations.push({ finish: result.resolve, input, cancel });
        return { promise: result.promise, cancel };
    });
    element = document.createElement("div");
    document.body.append(element);
    root = createRoot(element);
    await act(async () => { root?.render(<Mp4ToMp3Tool toolId="mp4-to-mp3" setQuery={setQuery} />); });
});

afterEach(async () => {
    await remove();
    element.remove();
    vi.unstubAllGlobals();
});

it("D-T14-01/02/03 presents the fixed contract and only starts after explicit Convert", async () => {
    expect(picker().closest("label")?.textContent).toContain("Choose MP4 file");
    expect(element.textContent).toMatch(/first audio stream must use AAC/);
    expect(element.textContent).toContain("44.1 kHz and 192 kb/s");
    expect(find("Convert")?.disabled).toBe(true);
    await select();
    expect(find("Convert")?.disabled).toBe(true);
    await select(localFile());
    expect(element.textContent).toContain("private movie.mp4");
    expect(find("Convert")?.disabled).toBe(false);
    await select();
    expect(find("Convert")?.disabled).toBe(false);
    expect(element.textContent).toContain("private movie.mp4");
    expect(mock.start).not.toHaveBeenCalled();
    expect(makeUrl).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
});

it.each(["multiple", "empty", "large"] as const)("D-T14-04/05 refuses %s selection immediately", async kind => {
    const file = kind === "empty" ? new File([], "empty.mp4") : localFile();
    if (kind === "large") Object.defineProperty(file, "size", { value: 26_214_401 });
    await select(...(kind === "multiple" ? [localFile(), localFile("other")] : [file]));
    expect(alert()?.textContent).toBe("Choose one non-empty MP4 file up to 25 MiB.");
    expect(find("Convert")?.disabled).toBe(true);
    expect(link()).toBeNull();
    expect(mock.start).not.toHaveBeenCalled();
});

it("D-T14-06/07/08/14 and D-R1-T21 preserves one active owner and current safe progress", async () => {
    await select(localFile());
    await click("Convert");
    await click("Convert");
    expect(mock.start).toHaveBeenCalledTimes(1);
    expect(find("Cancel")).toBeDefined();
    expect(element.querySelector("progress")?.hasAttribute("value")).toBe(false);
    for (const fraction of [0.4, NaN, Infinity, 1, 0.2]) {
        await act(async () => { operations[0].input.onProgress(fraction); });
        expect(element.querySelector("progress")?.value).toBe(0.4);
    }
    await act(async () => { operations[0].input.onProgress(0.7); });
    expect(element.querySelector("progress")?.value).toBe(0.7);
    await click("Cancel");
    await finish(0, success());
    expect(operations[0].cancel).toHaveBeenCalledTimes(1);
    expect(element.querySelector("progress")).toBeNull();
    expect(find("Convert")?.disabled).toBe(false);
    expect(alert()).toBeNull();
    expect(link()).toBeNull();
});

it("D-T13-02 D-T14-09/10 displays harmless file text and assigns only a local repeatable link", async () => {
    const label = "<img src=local onerror=ignored>.mp4";
    await select(localFile(label));
    expect(element.textContent).toContain(label);
    expect(element.querySelector("img")).toBeNull();
    await click("Convert");
    const result = success();
    await finish(0, result);
    expect(link()?.getAttribute("href")).toBe("blob:verified-media");
    expect(link()?.download).toBe("converted.mp3");
    expect(makeUrl).toHaveBeenCalledExactlyOnceWith(result.value.blob);
    const identity = { toolId: "mp4-to-mp3", slug: "mp4-to-mp3" };
    expect(mock.track.mock.calls).toEqual([
        ["tool_interacted", identity],
        ["tool_execution_attempted", identity],
        ["tool_execution_succeeded", identity],
    ]);
    link()?.addEventListener("click", event => event.preventDefault());
    await act(async () => { link()?.click(); link()?.click(); });
    expect(link()?.getAttribute("href")).toBe("blob:verified-media");
    expect(revoke).not.toHaveBeenCalled();
});

it.each(["reset", "replace", "rerun", "unmount"] as const)("D-T14-11/12/13/15 %s revokes the prior result once", async end => {
    await select(localFile());
    await click("Convert");
    await finish(0, success());
    expect(link()).not.toBeNull();
    if (end === "reset") await click("Reset");
    if (end === "replace") await select(localFile("new.mp4"));
    if (end === "rerun") await click("Convert");
    if (end === "unmount") await remove();
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:verified-media");
    expect(link()).toBeNull();
    expect(alert()).toBeNull();
    if (end === "reset") {
        expect(picker().value).toBe("");
        expect(find("Convert")?.disabled).toBe(true);
    }
});

it.each(["replace", "reset", "unmount"] as const)(
    "D-T11-04/05/06 D-T14-16/17 ignores a late success after active %s", async end => {
        await select(localFile());
        await click("Convert");
        if (end === "replace") {
            await select(localFile("replacement.mp4"));
            await click("Convert");
            await finish(1, success());
        }
        if (end === "reset") await click("Reset");
        if (end === "unmount") await remove();
        await finish(0, success());
        await act(async () => { operations[0].input.onProgress(0.7); });
        expect(operations[0].cancel).toHaveBeenCalledTimes(1);
        expect(makeUrl).toHaveBeenCalledTimes(end === "replace" ? 1 : 0);
        if (end === "replace") expect(element.textContent).toContain("replacement.mp4");
        else expect(link()).toBeNull();
    },
);

it("D-T14-18 hides the local URL exception", async () => {
    await select(localFile());
    await click("Convert");
    makeUrl.mockImplementationOnce(() => { throw new Error("private file handle"); });
    await finish(0, success());
    expect(alert()?.textContent).toBe("The MP3 download could not be prepared. Try converting again.");
    expect(link()).toBeNull();
    const identity = { toolId: "mp4-to-mp3", slug: "mp4-to-mp3" };
    expect(mock.track.mock.calls).toEqual([
        ["tool_interacted", identity],
        ["tool_execution_attempted", identity],
        ["tool_execution_failed", identity],
    ]);
});

it("D-T13-03 D-T14-13/19 recovers from safe failure by explicit retry", async () => {
    await select(localFile());
    await click("Convert");
    await finish(0, { ok: false, code: "engine-load" });
    expect(alert()?.textContent).toBe("The converter could not start. Try again.");
    expect(link()).toBeNull();
    await click("Convert");
    expect(alert()).toBeNull();
    expect(operations[1].input.id).toBeGreaterThan(operations[0].input.id);
    await finish(1, success());
    expect(link()).not.toBeNull();
});
