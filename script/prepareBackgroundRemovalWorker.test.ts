import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepareBackgroundRemovalWorker } from "./prepareBackgroundRemovalWorker";

const project = process.cwd();
const entry = "src/module/tool/image/backgroundRemoval.worker.ts";
const sources = [
    entry,
    "src/module/tool/image/backgroundRemoval.ts",
    "src/module/tool/image/backgroundRemoval.workerType.ts",
    "src/module/tool/image/imageFile.ts",
];
const output = "public/vendor/background-removal-worker/0.11.0/worker.mjs";
let root: string;

beforeEach(async () => {
    root = await mkdtemp(path.join(await realpath(tmpdir()), "background-worker-test-"));
    const binary = `node_modules/@esbuild/${process.platform}-${process.arch}`;
    for (const file of ["package.json", "package-lock.json", "tsconfig.json", ...sources,
        "node_modules/tsx/package.json", "node_modules/esbuild", binary]) {
        await mkdir(path.dirname(path.join(root, file)), { recursive: true });
        await cp(path.join(project, file), path.join(root, file), { recursive: true });
    }
});

afterEach(async () => {
    if (root && path.dirname(root) === await realpath(tmpdir()) && path.basename(root).startsWith("background-worker-test-")) {
        const fixtureRequire = createRequire(path.join(root, "node_modules/tsx/package.json"));
        const esbuild: typeof import("esbuild") = fixtureRequire("esbuild");
        await esbuild.stop();
        await rm(root, { recursive: true, maxRetries: 5, retryDelay: 50 });
    }
});

describe("private Background Remover module preparation", () => {
    // This case bundles the real worker twice and can overlap browser qualification on Windows.
    it("T01 T03 authenticates the actual source closure and produces byte-identical standalone ESM", async () => {
        const first = await prepareBackgroundRemovalWorker(root);
        const bytes = await readFile(path.join(root, output));
        const second = await prepareBackgroundRemovalWorker(root);
        expect(first).toEqual(second);
        expect(await readFile(path.join(root, output))).toEqual(bytes);
        expect(first.output).toEqual({ path: output, bytes: bytes.byteLength,
            sha256: createHash("sha256").update(bytes).digest("hex") });
        expect(first.compiler).toMatchObject({ tsxVersion: "4.21.0", esbuildVersion: "0.27.2" });
        expect(first.configuration).toMatchObject({
            platform: "browser", format: "esm", bundle: true, splitting: false, write: false, metafile: true,
        });
        expect(first.entry.path).toBe(entry);
        expect(first.inputs.map(input => input.path)).toEqual(sources);
        for (const input of first.inputs) {
            const raw = await readFile(path.join(root, input.path));
            expect(input.bytes).toBe(raw.byteLength);
            expect(input.sha256).toBe(createHash("sha256").update(raw).digest("hex"));
            expect(input.bytesInOutput).toBeGreaterThan(0);
        }
        expect(await readdir(path.dirname(path.join(root, output)))).toEqual(["worker.mjs"]);
    }, 30_000);

    it("T02 rejects failed compilation and withholds a successful receipt even if old bytes exist", async () => {
        const artifact = path.join(root, output);
        await mkdir(path.dirname(artifact), { recursive: true });
        await writeFile(artifact, "old prepared artifact");
        await writeFile(path.join(root, entry), "const =");
        await expect(prepareBackgroundRemovalWorker(root)).rejects.toThrow(/build failed/i);
        expect(await readFile(artifact, "utf8")).toBe("old prepared artifact");
        expect(await readdir(path.dirname(artifact))).toEqual(["worker.mjs"]);
    });

    it.each([
        ['import "node:fs";', /node:fs/],
        ['void import("https://invalid.example/engine.mjs");', /dependency closure/],
        ['void import("./unadmitted.ts");', /unadmitted.ts/],
        ['import "./unadmitted.wasm";', /unadmitted.wasm/],
        ['void import(globalThis.location.href);', /Unexpected dynamic import/],
        ['importScripts("/unexpected.js");', /Unexpected execution primitive/],
    ])("T04 refuses %s before placing any bytes", async (extra, error) => {
        const filename = path.join(root, entry);
        await writeFile(filename, `${await readFile(filename, "utf8")}\n${extra}\n`);
        await expect(prepareBackgroundRemovalWorker(root)).rejects.toThrow(error);
        await expect(readFile(path.join(root, output))).rejects.toMatchObject({ code: "ENOENT" });
    });

    it("T04 rejects a resolvable fifth source before placing any bytes", async () => {
        const filename = path.join(root, entry);
        await writeFile(path.join(path.dirname(filename), "unadmitted.ts"), "export const name = 17;");
        await writeFile(filename, `${await readFile(filename, "utf8")}\nexport { name } from "./unadmitted";\n`);
        await expect(prepareBackgroundRemovalWorker(root)).rejects.toThrow("Unexpected background removal worker dependency closure.");
        await expect(readFile(path.join(root, output))).rejects.toMatchObject({ code: "ENOENT" });
    });

    it("T04 rejects a substituted ONNX module even when routed through the original dynamic import", async () => {
        const filename = path.join(root, entry);
        const source = await readFile(filename, "utf8");
        const substituted = source.replace('absolute(ORT_BASE + "ort.wasm.min.mjs")', 'absolute("https://invalid.example/engine.mjs")');
        expect(substituted).not.toBe(source);
        await writeFile(filename, substituted);
        await expect(prepareBackgroundRemovalWorker(root)).rejects.toThrow("Unexpected ONNX Runtime path");
        await expect(readFile(path.join(root, output))).rejects.toMatchObject({ code: "ENOENT" });
    });

    it("T08 executes the emitted entry and dispatches an invalid packet through its installed handler", async () => {
        await prepareBackgroundRemovalWorker(root);
        const consumer = path.join(root, "observe-module.mjs");
        await writeFile(consumer, `
            const packets = [];
            globalThis.self = { location: { origin: "http://127.0.0.1" },
                onmessage: null, postMessage: packet => packets.push(packet) };
            await import("./${output}");
            if (typeof self.onmessage !== "function") throw new Error("No worker message handler");
            self.onmessage({ data: { id: 41, type: "unsupported" } });
            self.onmessage({ data: { id: 42, type: "unsupported" } });
            process.stdout.write(JSON.stringify(packets));
        `);
        const packets = JSON.parse(execFileSync(process.execPath, [consumer], { cwd: root, encoding: "utf8", windowsHide: true }));
        expect(packets).toEqual([{ id: 41, type: "failed", code: "protocol", cleanupAttested: true }]);
    });
});
