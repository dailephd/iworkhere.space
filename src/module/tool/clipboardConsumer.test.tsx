/** @vitest-environment jsdom */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolComponentProp } from "./type";
import { Base64Tool } from "./developer/Base64Tool";
import { HashGeneratorTool } from "./developer/HashGeneratorTool";
import { JsonFormatterTool } from "./developer/JsonFormatterTool";
import { JwtDecoderTool } from "./developer/JwtDecoderTool";
import { PasswordGeneratorTool } from "./developer/PasswordGeneratorTool";
import { UrlCodecTool } from "./developer/UrlCodecTool";
import { UuidGeneratorTool } from "./developer/UuidGeneratorTool";
import { TemperatureConverterTool } from "./converter/TemperatureConverterTool";
import { VolumeConverterTool } from "./converter/VolumeConverterTool";
import { AreaConverterTool } from "./converter/AreaConverterTool";
import { SpeedConverterTool } from "./converter/SpeedConverterTool";
import { DataStorageConverterTool } from "./converter/DataStorageConverterTool";
import { PressureConverterTool } from "./converter/PressureConverterTool";
import { EnergyConverterTool } from "./converter/EnergyConverterTool";
import { PowerConverterTool } from "./converter/PowerConverterTool";
import { FuelEconomyConverterTool } from "./converter/FuelEconomyConverterTool";
import { AngleConverterTool } from "./converter/AngleConverterTool";
import { PercentageCalculatorTool } from "./math/PercentageCalculatorTool";
import { HtmlTextExtractorTool } from "./text/HtmlTextExtractorTool";
import { MarkdownToHtmlTool } from "./text/MarkdownToHtmlTool";
import { AgeCalculatorTool } from "./time/AgeCalculatorTool";
import { TimestampDateConverterTool } from "./time/TimestampDateConverterTool";
import * as markdownRunner from "./text/markdownRunner.client";
import * as textHtmlRunner from "./text/textHtmlRunner.client";

/**
 * M5 per-consumer clipboard regression (DEF-11).
 * Every production clipboard consumer is exercised through its real component: exact payload per target,
 * its own success and failure feedback, content-free telemetry, and stale completions after every applicable
 * invalidation (edit, mode change, result replacement, Reset), unmount and out-of-order settlement.
 * Only observability and the two worker runners are replaced; the clipboard is a deferred fake.
 */

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);
vi.mock("./text/markdownRunner.client", { spy: true });
vi.mock("./text/textHtmlRunner.client", { spy: true });

const SENTINEL = "M5 sentinel ✓ private";
const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtNS1zZW50aW5lbCJ9.c2ln";
const WORKER_OUTPUT = "M5 converted sentinel ✓\n  second line";

let host: HTMLDivElement;
let root: Root | null;
const writeText = vi.fn();

// ---------- DOM helpers ----------
const $ = <T extends Element = HTMLInputElement>(selector: string) => host.querySelector<T>(selector)!;
const buttonNamed = (name: string) => [...host.querySelectorAll("button")].find(node => node.textContent === name || node.getAttribute("aria-label") === name)!;
const feedback = () => [...host.querySelectorAll('[role="status"], [role="alert"], button')].map(node => node.textContent).join("|");
const hasText = (text: string) => [...host.querySelectorAll('[role="status"], [role="alert"]')].some(node => node.textContent?.includes(text));

async function type(selector: string, value: string) {
    const node = $<HTMLInputElement | HTMLTextAreaElement>(selector);
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value);
        node.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function typeArea(index: number, value: string) {
    const node = host.querySelectorAll("textarea")[index];
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(node, value);
        node.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function choose(selector: string, value: string) {
    const node = $<HTMLSelectElement>(selector);
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(node, value);
        node.dispatchEvent(new Event("change", { bubbles: true }));
    });
}
async function press(name: string) { await act(async () => buttonNamed(name).click()); }
async function pressId(id: string) { await act(async () => $<HTMLButtonElement>(`#${id}`).click()); }
async function settleWork() { await act(async () => { for (let index = 0; index < 5; index++) await Promise.resolve(); }); }

function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

// ---------- consumer table ----------
interface CopyTarget {
    readonly name: string;
    readonly press: () => Promise<void>;
    /** Independently expected exact payload for the result produced by produce(). */
    readonly expected: () => string;
    /** True when the consumer shows its existing success feedback for this target. */
    readonly copied: () => boolean;
}
interface Consumer {
    readonly name: string;
    readonly component: ComponentType<ToolComponentProp>;
    readonly toolId: string;
    readonly slug: string;
    readonly boundary: string;
    readonly failureText: string;
    readonly produce: () => Promise<void>;
    readonly targets: readonly CopyTarget[];
    readonly invalidator: Readonly<Record<string, () => Promise<void>>>;
}

const labelled = (name: string, text: string) => () => buttonNamed(name) === undefined && [...host.querySelectorAll("button")].some(node => node.textContent === text);
const statusSays = (text: string) => () => hasText(text);

function single(name: string, pressCopy: () => Promise<void>, expected: () => string, copied: () => boolean): CopyTarget[] {
    return [{ name, press: pressCopy, expected, copied }];
}

const CONSUMER: readonly Consumer[] = [
    {
        name: "Base64Tool", component: Base64Tool, toolId: "base64-encoder-decoder", slug: "base64-encoder-decoder",
        boundary: "Base64Tool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#base64-input", SENTINEL); await press("Encode"); },
        targets: single("result", () => press("Copy result"), () => Buffer.from(SENTINEL, "utf8").toString("base64"), labelled("Copy result", "Copied!")),
        invalidator: {
            edit: () => type("#base64-input", `${SENTINEL}!`),
            mode: () => choose("#base64-alphabet", "url"),
            replace: () => press("Encode"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "UrlCodecTool", component: UrlCodecTool, toolId: "url-encoder-decoder", slug: "url-encoder-decoder",
        boundary: "UrlCodecTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#url-input", SENTINEL); await press("Encode"); },
        targets: single("result", () => press("Copy result"), () => encodeURIComponent(SENTINEL), labelled("Copy result", "Copied!")),
        invalidator: {
            edit: () => type("#url-input", "other"),
            mode: () => choose("#url-mode", "uri"),
            replace: () => press("Encode"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "JsonFormatterTool", component: JsonFormatterTool, toolId: "json-formatter", slug: "json-formatter",
        boundary: "JsonFormatterTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#json-input", `{"note":"${SENTINEL}","n":-12.5}`); await press("Format JSON"); },
        targets: single("result", () => press("Copy result"), () => `{\n  "note": "${SENTINEL}",\n  "n": -12.5\n}`, labelled("Copy result", "Copied!")),
        invalidator: {
            edit: () => type("#json-input", "{}"),
            replace: () => press("Minify JSON"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "JwtDecoderTool", component: JwtDecoderTool, toolId: "jwt-decoder", slug: "jwt-decoder",
        boundary: "JwtDecoderTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#jwt-input", JWT); await press("Decode token"); },
        targets: [
            { name: "header", press: () => press("Copy header"), expected: () => '{\n  "alg": "HS256",\n  "typ": "JWT"\n}', copied: () => buttonNamed("Copy header") === undefined && buttonNamed("Copy payload") !== undefined },
            { name: "payload", press: () => press("Copy payload"), expected: () => '{\n  "sub": "m5-sentinel"\n}', copied: () => buttonNamed("Copy payload") === undefined && buttonNamed("Copy header") !== undefined },
        ],
        invalidator: {
            edit: () => type("#jwt-input", `${JWT}x`),
            replace: () => press("Decode token"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "HashGeneratorTool", component: HashGeneratorTool, toolId: "hash-generator", slug: "hash-generator",
        boundary: "HashGeneratorTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#hash-input", SENTINEL); await press("Generate hash"); await settleWork(); await vi.waitFor(() => expect($("#hash-output").value).not.toBe("")); },
        targets: single("result", () => press("Copy result"), () => createHash("sha256").update(SENTINEL, "utf8").digest("hex"), statusSays("Copied to the clipboard.")),
        invalidator: {
            edit: () => type("#hash-input", "other"),
            mode: () => choose("#hash-algorithm", "SHA-512"),
            replace: async () => { await press("Generate hash"); await vi.waitFor(() => expect($("#hash-output").value).not.toBe("")); },
            reset: () => press("Reset"),
        },
    },
    {
        name: "PasswordGeneratorTool", component: PasswordGeneratorTool, toolId: "password-generator", slug: "password-generator",
        boundary: "PasswordGeneratorTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: () => press("Generate password"),
        targets: single("result", () => press("Copy password"), () => $("#password-output").value, statusSays("Password copied to the clipboard.")),
        invalidator: {
            edit: () => type("#password-length", "24"),
            mode: async () => { await act(async () => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()); },
            replace: () => press("Generate password"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "UuidGeneratorTool", component: UuidGeneratorTool, toolId: "uuid-generator", slug: "uuid-generator",
        boundary: "UuidGeneratorTool.handleCopy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await type("#uuid-count", "3"); await press("Generate UUIDs"); },
        targets: single("result", () => press("Copy all"), () => $<HTMLTextAreaElement>("#uuid-output").value, statusSays("Copied to the clipboard.")),
        invalidator: {
            edit: () => type("#uuid-count", "4"),
            replace: () => press("Generate UUIDs"),
            reset: () => press("Reset"),
        },
    },
    {
        name: "PercentageCalculatorTool", component: PercentageCalculatorTool, toolId: "percentage-calculator", slug: "percentage-calculator",
        boundary: "PercentageCalculatorTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#percentage-a", "-12.5"); await type("#percentage-b", "80"); await pressId("percentage-calculate"); },
        targets: single("result", () => pressId("percentage-copy"), () => "-10", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#percentage-a", "-12.6"),
            mode: () => choose("#percentage-mode", "part-of-whole"),
            replace: () => pressId("percentage-calculate"),
            reset: () => pressId("percentage-reset"),
        },
    },
    {
        name: "TemperatureConverterTool", component: TemperatureConverterTool, toolId: "temperature-converter", slug: "temperature-converter",
        boundary: "TemperatureConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#temperature-value", "-12.5"); await pressId("temperature-convert"); },
        targets: single("result", () => pressId("temperature-copy"), () => "9.5 °F", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#temperature-value", "-12.6"),
            mode: () => choose("#temperature-to", "k"),
            swap: () => pressId("temperature-swap"),
            replace: () => pressId("temperature-convert"),
            reset: () => pressId("temperature-reset"),
        },
    },
    {
        name: "VolumeConverterTool", component: VolumeConverterTool, toolId: "volume-converter", slug: "volume-converter",
        boundary: "VolumeConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#volume-value", "3.785411784"); await pressId("volume-convert"); },
        targets: single("result", () => pressId("volume-copy"), () => "1 US liquid gal", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#volume-value", "3.785411785"),
            mode: () => choose("#volume-to", "imp-gal"),
            swap: () => pressId("volume-swap"),
            replace: () => pressId("volume-convert"),
            reset: () => pressId("volume-reset"),
        },
    },
    {
        name: "AreaConverterTool", component: AreaConverterTool, toolId: "area-converter", slug: "area-converter",
        boundary: "AreaConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#area-value", "0.09290304"); await pressId("area-convert"); },
        targets: single("result", () => pressId("area-copy"), () => "1 ft²", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#area-value", "0.09290305"),
            mode: () => choose("#area-to", "acre"),
            swap: () => pressId("area-swap"),
            replace: () => pressId("area-convert"),
            reset: () => pressId("area-reset"),
        },
    },
    {
        name: "SpeedConverterTool", component: SpeedConverterTool, toolId: "speed-converter", slug: "speed-converter",
        boundary: "SpeedConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#speed-value", "96.56064"); await pressId("speed-convert"); },
        targets: single("result", () => pressId("speed-copy"), () => "60 mph", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#speed-value", "96.56065"),
            mode: () => choose("#speed-to", "knot"),
            swap: () => pressId("speed-swap"),
            replace: () => pressId("speed-convert"),
            reset: () => pressId("speed-reset"),
        },
    },
    {
        name: "DataStorageConverterTool", component: DataStorageConverterTool, toolId: "data-storage-converter", slug: "data-storage-converter",
        boundary: "DataStorageConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#data-storage-value", "1024"); await pressId("data-storage-convert"); },
        targets: single("result", () => pressId("data-storage-copy"), () => "953.67431640625 GiB", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#data-storage-value", "1025"),
            mode: () => choose("#data-storage-to", "MiB"),
            swap: () => pressId("data-storage-swap"),
            replace: () => pressId("data-storage-convert"),
            reset: () => pressId("data-storage-reset"),
        },
    },
    {
        name: "PressureConverterTool", component: PressureConverterTool, toolId: "pressure-converter", slug: "pressure-converter",
        boundary: "PressureConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#pressure-value", "1290320"); await pressId("pressure-convert"); },
        targets: single("result", () => pressId("pressure-copy"), () => "8896443.230521 kPa", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#pressure-value", "1290321"),
            mode: () => choose("#pressure-to", "bar"),
            swap: () => pressId("pressure-swap"),
            replace: () => pressId("pressure-convert"),
            reset: () => pressId("pressure-reset"),
        },
    },
    {
        name: "EnergyConverterTool", component: EnergyConverterTool, toolId: "energy-converter", slug: "energy-converter",
        boundary: "EnergyConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#energy-value", "1"); await pressId("energy-convert"); },
        targets: single("result", () => pressId("energy-copy"), () => "3.6 MJ", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#energy-value", "2"),
            mode: () => choose("#energy-to", "j"),
            swap: () => pressId("energy-swap"),
            replace: () => pressId("energy-convert"),
            reset: () => pressId("energy-reset"),
        },
    },
    {
        name: "PowerConverterTool", component: PowerConverterTool, toolId: "power-converter", slug: "power-converter",
        boundary: "PowerConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#power-value", "1"); await pressId("power-convert"); },
        targets: single("result", () => pressId("power-copy"), () => "0.74569987158227022 kW", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#power-value", "2"),
            mode: () => choose("#power-to", "hp-metric"),
            swap: () => pressId("power-swap"),
            replace: () => pressId("power-convert"),
            reset: () => pressId("power-reset"),
        },
    },
    {
        name: "FuelEconomyConverterTool", component: FuelEconomyConverterTool, toolId: "fuel-economy-converter", slug: "fuel-economy-converter",
        boundary: "FuelEconomyConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#fuel-economy-value", "20"); await choose("#fuel-economy-from", "km-l"); await pressId("fuel-economy-convert"); },
        targets: single("result", () => pressId("fuel-economy-copy"), () => "5 L/100 km", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#fuel-economy-value", "10"),
            mode: () => choose("#fuel-economy-to", "mpg-imp"),
            swap: () => pressId("fuel-economy-swap"),
            replace: () => pressId("fuel-economy-convert"),
            reset: () => pressId("fuel-economy-reset"),
        },
    },
    {
        name: "AngleConverterTool", component: AngleConverterTool, toolId: "angle-converter", slug: "angle-converter",
        boundary: "AngleConverterTool.handleCopy", failureText: "Copying failed. Select the result above and copy it manually.",
        produce: async () => { await type("#angle-value", "360"); await choose("#angle-to", "turn"); await pressId("angle-convert"); },
        targets: single("result", () => pressId("angle-copy"), () => "1 turn", statusSays("Result copied to the clipboard.")),
        invalidator: {
            edit: () => type("#angle-value", "720"),
            mode: () => choose("#angle-to", "gon"),
            swap: () => pressId("angle-swap"),
            replace: () => pressId("angle-convert"),
            reset: () => pressId("angle-reset"),
        },
    },
    {
        name: "AgeCalculatorTool", component: AgeCalculatorTool, toolId: "age-calculator", slug: "age-calculator",
        boundary: "AgeCalculatorTool.handleCopy", failureText: "Copying failed. Select the results above and copy them manually.",
        produce: async () => { await type("#age-birth-date", "1990-06-15"); await type("#age-reference-date", "2026-12-03"); await pressId("age-calculate"); },
        targets: single("summary", () => pressId("age-copy-summary"), () => [
            "Age on 2026-12-03: 36 years, 5 months, 18 days",
            "Completed months: 437",
            "Completed weeks: 1902",
            "Elapsed days: 13320",
            "Next birthday: 2027-06-15",
            "Days until birthday: 194",
        ].join("\n"), statusSays("Summary copied to the clipboard.")),
        invalidator: {
            edit: () => type("#age-birth-date", "1990-06-16"),
            replace: () => pressId("age-calculate"),
            reset: () => pressId("age-reset"),
        },
    },
    {
        name: "TimestampDateConverterTool", component: TimestampDateConverterTool, toolId: "timestamp-date-converter", slug: "timestamp-date-converter",
        boundary: "TimestampDateConverterTool.handleCopy", failureText: "Copying failed. Select the value above and copy it manually.",
        produce: async () => { await type("#timestamp-input", "1704067200"); await pressId("timestamp-convert"); },
        targets: [
            { name: "utc", press: () => press("Copy UTC / ISO 8601"), expected: () => "2024-01-01T00:00:00.000Z", copied: statusSays("UTC / ISO 8601 copied to the clipboard.") },
            { name: "local", press: () => press("Copy Browser-local time"), expected: () => $("#timestamp-result-local").textContent!, copied: statusSays("Browser-local time copied to the clipboard.") },
            { name: "seconds", press: () => press("Copy Unix seconds"), expected: () => "1704067200", copied: statusSays("Unix seconds copied to the clipboard.") },
            { name: "milliseconds", press: () => press("Copy Unix milliseconds"), expected: () => "1704067200000", copied: statusSays("Unix milliseconds copied to the clipboard.") },
        ],
        invalidator: {
            edit: () => type("#timestamp-input", "1704067201"),
            mode: () => choose("#timestamp-mode", "date-to-timestamp"),
            unit: () => choose("#timestamp-unit", "milliseconds"),
            replace: () => pressId("timestamp-convert"),
            reset: () => pressId("timestamp-reset"),
        },
    },
    {
        name: "HtmlTextExtractorTool", component: HtmlTextExtractorTool, toolId: "html-text-extractor", slug: "html-text-extractor",
        boundary: "HtmlTextExtractorTool.copy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await typeArea(0, `<p>${SENTINEL}</p>`); await press("Extract text"); await settleWork(); },
        targets: single("result", () => press("Copy result"), () => WORKER_OUTPUT, statusSays("Result copied.")),
        invalidator: {
            edit: () => typeArea(0, "<p>other</p>"),
            mode: () => choose("select", "text-to-html"),
            replace: async () => { await press("Extract text"); await settleWork(); },
            reset: () => press("Reset"),
            download: () => press("Download result"),
        },
    },
    {
        name: "MarkdownToHtmlTool", component: MarkdownToHtmlTool, toolId: "markdown-to-html", slug: "markdown-to-html",
        boundary: "MarkdownToHtmlTool.copy", failureText: "Failed to copy to clipboard.",
        produce: async () => { await typeArea(0, `# ${SENTINEL}`); await press("Convert to HTML"); await settleWork(); },
        targets: single("result", () => press("Copy HTML"), () => WORKER_OUTPUT, statusSays("HTML copied.")),
        invalidator: {
            edit: () => typeArea(0, "# other"),
            mode: () => choose("select", "html-to-markdown"),
            replace: async () => { await press("Convert to HTML"); await settleWork(); },
            reset: () => press("Reset"),
        },
    },
];

// ---------- harness ----------
async function render(consumer: Consumer) {
    await act(async () => root!.render(createElement(consumer.component, { toolId: consumer.toolId, query: {}, setQuery: vi.fn() })));
}
const copiedEvents = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_result_copied");
const reports = () => copiedEvents().length + obs.captureError.mock.calls.length;
function telemetryDisclosure(): string {
    return JSON.stringify([
        obs.trackEvent.mock.calls,
        obs.captureError.mock.calls.map(([error, meta]) => [String(error), (error as Error)?.stack ?? "", meta]),
        obs.logEvent.mock.calls,
    ]);
}
function expectNoDisclosure(payload: string) {
    const disclosed = telemetryDisclosure();
    expect(disclosed).not.toContain("sentinel");
    expect(disclosed).not.toContain("Denied");
    if (payload.length >= 4) expect(disclosed).not.toContain(payload);
}
function expectFixedFailure(consumer: Consumer) {
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: consumer.toolId, boundary: consumer.boundary });
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", vi.fn());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    vi.mocked(markdownRunner.startMarkdownOperation).mockImplementation(() => ({ promise: Promise.resolve(WORKER_OUTPUT), cancel: vi.fn() }));
    vi.mocked(textHtmlRunner.startTextHtmlOperation).mockImplementation(() => ({ promise: Promise.resolve(WORKER_OUTPUT), cancel: vi.fn() }));
    localStorage.clear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    host.remove();
    expect(JSON.stringify({ ...localStorage })).not.toContain("sentinel");
    vi.unstubAllGlobals();
});

describe.each(CONSUMER)("$name clipboard integration", consumer => {
    describe.each(consumer.targets)("target $name", target => {
        it("copies the exact current payload and shows its existing success feedback", async () => {
            await render(consumer);
            await consumer.produce();
            const pending = deferred();
            writeText.mockReturnValueOnce(pending.promise);
            await target.press();
            expect(writeText).toHaveBeenCalledOnce();
            expect(writeText.mock.calls[0][0]).toBe(target.expected());
            expect(target.copied()).toBe(false);
            await act(async () => pending.resolve());
            expect(target.copied()).toBe(true);
            expect(hasText(consumer.failureText)).toBe(false);
            expect(copiedEvents()).toEqual([["tool_result_copied", { toolId: consumer.toolId, slug: consumer.slug }]]);
            expect(obs.captureError).not.toHaveBeenCalled();
            expectNoDisclosure(target.expected());
            for (const other of consumer.targets) if (other !== target) expect(other.copied()).toBe(false);
        });

        it("shows its existing failure feedback and reports only the fixed error", async () => {
            await render(consumer);
            await consumer.produce();
            const payload = target.expected();
            writeText.mockRejectedValueOnce(new DOMException(`Denied ${payload} ${SENTINEL}`, "NotAllowedError"));
            await target.press();
            await settleWork();
            expect(hasText(consumer.failureText)).toBe(true);
            expect(target.copied()).toBe(false);
            expectFixedFailure(consumer);
            expect(copiedEvents()).toHaveLength(0);
            expectNoDisclosure(payload);
        });
    });

    for (const [transition, invalidate] of Object.entries(consumer.invalidator)) {
        for (const outcome of ["success", "failure"] as const) {
            it(`ignores a ${outcome} that settles after ${transition}`, async () => {
                await render(consumer);
                await consumer.produce();
                const pending = deferred();
                writeText.mockReturnValueOnce(pending.promise);
                await consumer.targets[0].press();
                obs.trackEvent.mockClear();
                await invalidate();
                await settleWork();
                const before = feedback();
                const executedBefore = obs.trackEvent.mock.calls.length;
                await act(async () => outcome === "success" ? pending.resolve() : pending.reject(new Error(SENTINEL)));
                await settleWork();
                expect(feedback()).toBe(before);
                expect(obs.trackEvent.mock.calls.length).toBe(executedBefore);
                expect(copiedEvents()).toHaveLength(0);
                expect(obs.captureError).not.toHaveBeenCalled();
                for (const target of consumer.targets) expect(target.copied()).toBe(false);
            });
        }
    }

    for (const outcome of ["success", "failure"] as const) {
        it(`ignores a ${outcome} that settles after unmount`, async () => {
            await render(consumer);
            await consumer.produce();
            const pending = deferred();
            writeText.mockReturnValueOnce(pending.promise);
            await consumer.targets[0].press();
            await act(async () => root!.unmount());
            root = null;
            await act(async () => outcome === "success" ? pending.resolve() : pending.reject(new Error(SENTINEL)));
            expect(copiedEvents()).toHaveLength(0);
            expect(obs.captureError).not.toHaveBeenCalled();
        });
    }

    it("lets the latest attempt win when attempts settle out of order", async () => {
        await render(consumer);
        await consumer.produce();
        const older = deferred(), newer = deferred();
        writeText.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
        const last = consumer.targets[consumer.targets.length - 1];
        await consumer.targets[0].press();
        await last.press();
        await act(async () => newer.reject(new Error(SENTINEL)));
        expect(hasText(consumer.failureText)).toBe(true);
        await act(async () => older.resolve());
        await settleWork();
        expect(hasText(consumer.failureText)).toBe(true);
        for (const target of consumer.targets) expect(target.copied()).toBe(false);
        expect(reports()).toBe(1);
        expectFixedFailure(consumer);
    });

    it("starts idle after remount and never copies without a result", async () => {
        await render(consumer);
        await consumer.produce();
        await consumer.targets[0].press();
        await settleWork();
        expect(consumer.targets[0].copied()).toBe(true);
        await act(async () => root!.unmount());
        root = createRoot(host);
        await render(consumer);
        for (const target of consumer.targets) expect(target.copied()).toBe(false);
        expect(hasText(consumer.failureText)).toBe(false);
        writeText.mockClear();
        const buttons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter(node => /^Copy/.test(node.textContent ?? "") || /^Copy /.test(node.getAttribute("aria-label") ?? ""));
        for (const node of buttons) await act(async () => node.click());
        expect(writeText).not.toHaveBeenCalled();
    });
});

const EXPECTED_CONSUMER = [
    "AgeCalculatorTool", "AngleConverterTool", "AreaConverterTool", "Base64Tool", "DataStorageConverterTool", "EnergyConverterTool", "FuelEconomyConverterTool", "HashGeneratorTool", "HtmlTextExtractorTool", "JsonFormatterTool", "JwtDecoderTool",
    "MarkdownToHtmlTool", "PasswordGeneratorTool", "PercentageCalculatorTool", "PowerConverterTool", "PressureConverterTool", "SpeedConverterTool", "TemperatureConverterTool",
    "TimestampDateConverterTool", "UrlCodecTool", "UuidGeneratorTool", "VolumeConverterTool",
];

it("covers every production clipboard consumer exactly once", () => {
    expect(EXPECTED_CONSUMER).toHaveLength(22);
    expect(CONSUMER.map(consumer => consumer.name).sort()).toEqual(EXPECTED_CONSUMER);
});

it("lists exactly the production sources that use the clipboard hook", () => {
    function sourceFile(directory: string): string[] {
        return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
            const full = path.join(directory, entry.name);
            if (entry.isDirectory()) return sourceFile(full);
            return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
        });
    }
    const user = sourceFile(path.resolve(__dirname, "..", ".."))
        .filter(file => path.basename(file) !== "useClipboardResult.ts" && /from "@\/component\/tool\/useClipboardResult"/.test(readFileSync(file, "utf8")))
        .map(file => path.basename(file).replace(/\.tsx?$/, ""))
        .sort();
    // The two v0.9.0 consumers exercise their lifecycle in their colocated B1 suites.
    expect(user).toEqual([...EXPECTED_CONSUMER, "CurrencyConverterTool", "ImageOcrTool"].sort());
});
