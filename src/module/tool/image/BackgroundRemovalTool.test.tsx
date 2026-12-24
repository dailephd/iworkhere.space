/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackgroundRemovalTool } from "./BackgroundRemovalTool";
import type {
    BackgroundRemovalCapacity, BackgroundRemovalResult, BackgroundRemovalSelection, BackgroundRemovalSelectionResult,
} from "./backgroundRemoval.client";
import type { BackgroundRemovalPhase } from "./backgroundRemoval.workerType";
import type { ToolComponentProp } from "../type";

const fake = vi.hoisted(() => {
    const handlers = new Set<() => void>();
    return { inspect: vi.fn(), start: vi.fn(), track: vi.fn(), handlers, capacity: "available" };
});
vi.mock("./backgroundRemoval.client", () => ({
    inspectBackgroundRemovalSource: fake.inspect,
    startBackgroundRemoval: fake.start,
    getBackgroundRemovalCapacity: () => fake.capacity,
    getBackgroundRemovalServerCapacity: () => "available",
    subscribeBackgroundRemovalCapacity: (callback: () => void) => { fake.handlers.add(callback); return () => fake.handlers.delete(callback) },
}));
vi.mock("@/module/observability", () => ({ trackEvent: fake.track }));

const toolId = "background-remover" as ToolComponentProp["toolId"];
const setQuery = vi.fn();
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();
let host: HTMLDivElement;
let root: Root | undefined;

interface MockInspection {
    file: File;
    signal: AbortSignal;
    resolve: (result: BackgroundRemovalSelectionResult) => void;
}
interface MockOperation {
    phase: (phase: BackgroundRemovalPhase) => void;
    finish: (result: BackgroundRemovalResult, capacity?: "available" | "reload-required") => void;
    resolve: (result: BackgroundRemovalResult) => void;
    cancel: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
}
let inspections: MockInspection[];
let operations: MockOperation[];

function publish(capacity: BackgroundRemovalCapacity) {
    fake.capacity = capacity;
    for (const update of fake.handlers) update();
}

function fixture(name = "private.name.png") { return new File(["private bitmap"], name, { type: "image/png" }) }
const image = (file: File): BackgroundRemovalSelection => ({ file, format: "png", dimension: { width: 3, height: 2 } });
const output = () => ({ kind: "png", png: new Blob(["private PNG"], { type: "image/png" }), dimension: { width: 3, height: 2 } }) as const;

function field() {
    const element = host.querySelector<HTMLInputElement>("input[type=file]");
    if (!element) throw new Error("file picker missing");
    return element;
}
function button(label: string) {
    const element = [...host.querySelectorAll("button")].find(candidate => candidate.textContent === label);
    if (!element) throw new Error("button missing: " + label);
    return element;
}
const click = (label: string) => act(async () => { button(label).click() });
const link = () => host.querySelector<HTMLAnchorElement>("a[download]");
const status = () => Array.from(host.querySelectorAll("[role=status]"), element => element.textContent).join(" ");
const alert = () => host.querySelector("[role=alert]")?.textContent;

async function choose(file: File | null) {
    const input = field();
    Object.defineProperty(input, "files", { configurable: true, value: file ? [file] : [] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })) });
}

async function matchInspection(file = fixture()) {
    await choose(file);
    const entry = inspections.at(-1);
    if (!entry) throw new Error("inspection missing");
    await act(async () => { entry.resolve({ kind: "selected", source: image(file) }) });
}

async function start() {
    await click("Remove background");
    const item = operations.at(-1);
    if (!item) throw new Error("operation missing");
    return item;
}

async function mount() {
    root = createRoot(host);
    await act(async () => { root?.render(<BackgroundRemovalTool toolId={toolId} setQuery={setQuery} />) });
}

async function unmount() {
    if (root) await act(async () => { root?.unmount() });
    root = undefined;
}

beforeEach(async () => {
    vi.clearAllMocks();
    fake.capacity = "available";
    fake.handlers.clear();
    operations = [];
    inspections = [];
    host = document.createElement("div");
    document.body.append(host);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    let token = 0;
    createObjectURL.mockImplementation(() => "blob:background-removal-" + ++token);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    fake.inspect.mockImplementation((file: File, _limits: unknown, signal: AbortSignal) => {
        const request = Promise.withResolvers<BackgroundRemovalSelectionResult>();
        inspections.push({ file, signal, resolve: request.resolve });
        return request.promise;
    });
    fake.start.mockImplementation((_source: BackgroundRemovalSelection, phase: MockOperation["phase"]) => {
        const result = Promise.withResolvers<BackgroundRemovalResult>();
        const capacity = Promise.withResolvers<"available" | "reload-required">();
        const cancel = vi.fn(() => {
            result.resolve({ kind: "cancelled" });
            publish("draining");
        });
        const dispose = vi.fn(() => {
            result.resolve({ kind: "cancelled" });
            capacity.resolve("reload-required");
            publish("reload-required");
        });
        function finish(outcome: BackgroundRemovalResult, released: "available" | "reload-required" = "available") {
            result.resolve(outcome);
            capacity.resolve(released);
            publish(released);
        }
        publish("active");
        operations.push({ cancel, dispose, phase, finish, resolve: result.resolve });
        return { result: result.promise, capacity: capacity.promise, cancel, dispose };
    });
    await mount();
});
afterEach(async () => {
    await unmount();
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("Background Remover local input and lifecycle", () => {
    it("C-T11-01 idle uses labeled input and true admitted limits without activating engine", () => {
        expect(field().labels?.[0].textContent).toBe("Choose image");
        expect(field().classList.contains("tool-file-input")).toBe(true);
        expect(field().multiple).toBe(false);
        expect(host.textContent).toContain("12 megapixels");
        expect(host.textContent).toContain("8,192 pixels per side");
        expect(host.textContent).toContain("hair may be lost");
        expect(button("Remove background").disabled).toBe(true);
        expect(host.querySelector("img, progress, a[download]")).toBeNull();
        expect(host.querySelectorAll("a")).toHaveLength(1);
        expect(host.querySelector("a")?.getAttribute("href")).toBe("/licenses/u2netp/NOTICE.txt");
        expect(mockSideEffects()).toEqual([0, 0, 0, 0, 0]);
    });
    it("C-T11-02 C-T13-01 displays the filename as text and keeps diagnostics private", async () => {
        const name = "<img src=x onerror=C_CANARY_NAME>.png";
        await matchInspection(fixture(name));
        expect(host.textContent).toContain(name);
        expect(host.textContent).toContain("3 × 2 px");
        expect(host.querySelectorAll("img")).toHaveLength(1);
        expect(host.querySelector("[onerror]")).toBeNull();
        expect(createObjectURL).toHaveBeenCalledOnce();
        expect(fake.start).not.toHaveBeenCalled();
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    });
    it.each(["format", "source-limit", "dimension"] as const)("C-T11-03 C-T13-03 rejects selection fault %s privately", async code => {
        await choose(fixture());
        await act(async () => { inspections[0].resolve({ kind: "failure", code }) });
        expect(alert()).toMatch(/Choose|Try/);
        expect(host.querySelector("img")).toBeNull();
        expect(button("Remove background").disabled).toBe(true);
        expect(fake.start).not.toHaveBeenCalled();
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    });
    it("C-T11-04 keeps one pending replacement while physically stale decode drains", async () => {
        const first = fixture("first.png");
        const second = fixture("second.png");
        const third = fixture("third.png");
        await choose(first);
        await choose(second);
        await choose(third);
        expect(fake.inspect).toHaveBeenCalledOnce();
        expect(inspections[0].signal.aborted).toBe(true);
        await act(async () => { inspections[0].resolve({ kind: "selected", source: image(first) }) });
        expect(fake.inspect).toHaveBeenCalledTimes(2);
        expect(inspections[1].file).toBe(third);
        expect(createObjectURL).not.toHaveBeenCalled();
        await act(async () => { inspections[1].resolve({ kind: "selected", source: image(third) }) });
        expect(host.textContent).toContain("third.png");
        expect(host.textContent).not.toContain("first.png");
        expect(host.textContent).not.toContain("second.png");
    });
    it.each(["reset", "unmount"])("C-T11-04 drops queued decode and source URLs on %s", async action => {
        await choose(fixture("first.png"));
        await choose(fixture("queued.png"));
        if (action === "reset") await click("Reset");
        else await unmount();
        await act(async () => { inspections[0].resolve({ kind: "selected", source: image(inspections[0].file) }) });
        expect(fake.inspect).toHaveBeenCalledOnce();
        expect(createObjectURL).not.toHaveBeenCalled();
    });
    it("C-T01-13 slow source inspection times out logically and late decode cannot produce a URL", async () => {
        vi.useFakeTimers();
        await choose(fixture());
        expect(status()).toContain("Checking image");
        await act(async () => { await vi.advanceTimersByTimeAsync(120_000) });
        expect(inspections[0].signal.aborted).toBe(true);
        expect(alert()).toContain("within the size limits");
        await act(async () => { inspections[0].resolve({ kind: "selected", source: image(inspections[0].file) }) });
        expect(createObjectURL).not.toHaveBeenCalled();
        expect(fake.start).not.toHaveBeenCalled();
    });
    it("C-T11-05 C-T11-07 C-T13-02 exposes one verified local download and exact telemetry", async () => {
        await matchInspection();
        const work = await start();
        const outputFile = output();
        for (const [phase, expected] of [["decode", "Decoding"], ["initialize", "Loading"], ["infer", "Removing"], ["encode", "Creating"]] as const) {
            await act(async () => { work.phase(phase) });
            expect(status()).toContain(expected);
            expect(link()).toBeNull();
        }
        await act(async () => { work.finish(outputFile) });
        expect(link()?.download).toBe("private.name-background-removed.png");
        expect(link()?.getAttribute("href")).toBe("blob:background-removal-2");
        expect(createObjectURL).toHaveBeenNthCalledWith(2, outputFile.png);
        const anchor = link();
        anchor?.focus();
        expect(document.activeElement).toBe(anchor);
        anchor?.addEventListener("click", event => event.preventDefault());
        await act(async () => { anchor?.click(); anchor?.click() });
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", { toolId, slug: "background-remover" }]]);
        expect(fake.start).toHaveBeenCalledOnce();
        expect(setQuery).not.toHaveBeenCalled();
    });
    it("C-T11-06 C-T13-03 models no-object as a status without download or event", async () => {
        await matchInspection();
        const work = await start();
        await act(async () => { work.finish({ kind: "no-object" }) });
        expect(status()).toContain("No clear subject was found. Try a photo with a distinct foreground.");
        expect(link()).toBeNull();
        expect(alert()).toBeUndefined();
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    });
    it("C-T11-08 starting a repeated operation revokes the superseded result immediately", async () => {
        await matchInspection();
        const first = await start();
        await act(async () => { first.finish(output()) });
        expect(link()).not.toBeNull();
        const second = await start();
        expect(link()).toBeNull();
        expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:background-removal-2");
        await act(async () => { second.finish(output()) });
        expect(link()?.getAttribute("href")).toBe("blob:background-removal-3");
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(2);
    });
    it("C-T11-09 C-R1-T16 C-R1-T23 cancellation removes progress and prevents a stale URL while draining", async () => {
        await matchInspection();
        const first = await start();
        const track = fake.track;
        await click("Cancel");
        expect(first.cancel).toHaveBeenCalledOnce();
        expect(status()).toContain("Finishing the previous operation");
        expect(host.querySelector("progress")).toBeNull();
        expect(button("Remove background").disabled).toBe(true);
        await act(async () => { first.phase("encode"); first.finish(output()) });
        expect(link()).toBeNull();
        expect(createObjectURL).toHaveBeenCalledOnce();
        expect(track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
        const fresh = await start();
        await act(async () => { fresh.finish(output()) });
        expect(link()).not.toBeNull();
    });
    it.each(["replace", "reset", "unmount"])("C-T11-10 C-R1-T23 suppresses late callbacks after %s", async action => {
        await matchInspection();
        const work = await start();
        if (action === "replace") await matchInspection(fixture("replacement.png"));
        else if (action === "reset") await click("Reset");
        else await unmount();
        await act(async () => { work.phase("encode"); work.resolve(output()) });
        expect(status()).not.toContain("Creating PNG");
        expect(link()).toBeNull();
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
        expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:background-removal-1");
        expect(action === "unmount" ? work.dispose : work.cancel).toHaveBeenCalledOnce();
    });
    it("C-T11-11 C-R1-T20 safe failure retries; reset and replacement preserve unsafe reload latch", async () => {
        await matchInspection();
        const first = await start();
        await act(async () => { first.finish({ kind: "failure", code: "infer" }) });
        expect(alert()).toContain("Try it again");
        const next = await start();
        await act(async () => { next.finish({ kind: "failure", code: "cleanup" }, "reload-required") });
        const reload = "Processing was stopped. Reload this page before trying again.";
        expect(alert()).toBe(reload);
        await click("Reset");
        await matchInspection(fixture("replacement.png"));
        expect(alert()).toBe(reload);
        expect(button("Remove background").disabled).toBe(true);
        expect(fake.start).toHaveBeenCalledTimes(2);
    });
    it.each([0, 1])("C-T11-12 URL failure at source/result stage %i no result or event", async stage => {
        const fail = () => { throw new Error("private exception") };
        if (!stage) createObjectURL.mockImplementationOnce(fail);
        await matchInspection();
        if (stage) {
            createObjectURL.mockImplementationOnce(fail);
            const work = await start();
            await act(async () => { work.finish(output()) });
        }
        expect(alert()).toContain("preview couldn’t be opened");
        expect(link()).toBeNull();
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    });
    it.each(["reset", "empty"])("C-T11-13 native cancel preserves result; actual %s invalidates file and output", async action => {
        await matchInspection();
        const work = await start();
        await act(async () => { work.finish(output()) });
        await act(async () => { field().dispatchEvent(new Event("cancel", { bubbles: true })) });
        expect(link()).not.toBeNull();
        if (action === "reset") await click("Reset");
        else await choose(null);
        expect(link()).toBeNull();
        expect(host.querySelector("img")).toBeNull();
        expect(revokeObjectURL.mock.calls.flat()).toEqual(["blob:background-removal-2", "blob:background-removal-1"]);
    });
    it("C-T11-14 unmount revokes both current URLs and ignores older callbacks", async () => {
        await matchInspection();
        const work = await start();
        await act(async () => { work.finish(output()) });
        await unmount();
        await act(async () => { work.phase("encode"); work.resolve(output()) });
        expect(revokeObjectURL.mock.calls.flat()).toEqual(["blob:background-removal-1", "blob:background-removal-2"]);
        expect(fake.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
    });
    it("C-R1-T20 C-R1-T25 unmount supervised draining run latches a new mount without stale callbacks", async () => {
        await matchInspection();
        const work = await start();
        await click("Cancel");
        await unmount();
        expect(work.dispose).toHaveBeenCalledOnce();
        await mount();
        await matchInspection(fixture("new.png"));
        expect(button("Remove background").disabled).toBe(true);
        expect(alert()).toBe("Processing was stopped. Reload this page before trying again.");
        expect(fake.start).toHaveBeenCalledOnce();
    });
    it("C-T13-01 C-T13-03 keeps diagnostics private and distinguishes vendor failure from cancellation", async () => {
        const network = vi.fn();
        vi.stubGlobal("fetch", network);
        const storage = vi.spyOn(Storage.prototype, "setItem");
        await matchInspection(fixture("C_CANARY_NAME.png"));
        const failed = await start();
        await act(async () => { failed.finish({ kind: "failure", code: "initialize" }) });
        const cancelled = await start();
        await click("Cancel");
        await act(async () => { cancelled.finish({ kind: "cancelled" }) });
        expect([network, storage, setQuery].map(at => at.mock.calls.length)).toEqual([0, 0, 0]);
        const identity = { toolId, slug: "background-remover" };
        expect(fake.track.mock.calls).toEqual([
            ["tool_interacted", identity],
            ["tool_execution_attempted", identity],
            ["tool_execution_failed", identity],
            ["tool_execution_attempted", identity],
        ]);
        expect(link()).toBeNull();
        expect(host.textContent).not.toContain("C_PRIVATE_MODEL_DIAGNOSTIC");
    });
});

function mockSideEffects() {
    return [fake.inspect, fake.start, fake.track, createObjectURL, setQuery].map(at => at.mock.calls.length);
}
