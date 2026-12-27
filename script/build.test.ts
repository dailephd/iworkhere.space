import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildEnvironment, createOfflineGeneration, runBuild } from "./build";
import { candidateInventoryBytes, candidateInventoryFile } from "./candidateDistribution";
import { prepareBackgroundRemovalWorker, type BackgroundRemovalWorkerReceipt } from "./prepareBackgroundRemovalWorker";
import { assertPublicDistributionAdmitted } from "./verifyAdvancedUtilityDistribution";

vi.mock("node:child_process", () => ({ spawnSync: vi.fn() }));
vi.mock("node:fs", async importOriginal => ({ ...await importOriginal<typeof import("node:fs")>(), readFileSync: vi.fn(), writeFileSync: vi.fn() }));
vi.mock("./verifyAdvancedUtilityDistribution", () => ({ assertPublicDistributionAdmitted: vi.fn() }));
vi.mock("./candidateDistribution", async importOriginal => ({
    ...await importOriginal<typeof import("./candidateDistribution")>(),
    candidateInventoryBytes: vi.fn(),
}));
vi.mock("./prepareBackgroundRemovalWorker", () => ({ prepareBackgroundRemovalWorker: vi.fn() }));

// v0.6.1 M4 (DEF-04): the canonical build entrypoint gives every build its own offline generation.
describe("offline generation creation", () => {
    it("creates 128-bit lowercase hexadecimal generations that never repeat", () => {
        const generationList = Array.from({ length: 200 }, () => createOfflineGeneration());
        for (const generation of generationList) expect(generation).toMatch(/^[0-9a-f]{32}$/);
        expect(new Set(generationList).size).toBe(generationList.length);
    });

    it("always replaces an inherited generation and keeps every other variable", () => {
        const base = { IWORKHERE_OFFLINE_GENERATION: "0123456789abcdef0123456789abcdef", NEXT_PUBLIC_ADSENSE_ENABLED: "false", PATH: "/bin" };
        const environment = buildEnvironment(base, "fedcba9876543210fedcba9876543210");
        expect(environment).toEqual({ IWORKHERE_OFFLINE_GENERATION: "fedcba9876543210fedcba9876543210", NEXT_PUBLIC_ADSENSE_ENABLED: "false", PATH: "/bin" });
        expect(base.IWORKHERE_OFFLINE_GENERATION).toBe("0123456789abcdef0123456789abcdef");
    });
});

describe("T05 canonical build prepares and verifies the module before Next.js", () => {
    const projectRoot = process.cwd();
    const output = "public/vendor/background-removal-worker/0.11.0/worker.mjs";
    const workerBytes = Buffer.from("export {};");
    const receipt = { output: { path: output, bytes: workerBytes.length,
        sha256: createHash("sha256").update(workerBytes).digest("hex") } } as BackgroundRemovalWorkerReceipt;

    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(prepareBackgroundRemovalWorker).mockResolvedValue(receipt);
        vi.mocked(candidateInventoryBytes).mockResolvedValue(Buffer.from("synthetic inventory"));
        vi.mocked(readFileSync).mockImplementation(filename =>
            filename === path.join(projectRoot, output) ? workerBytes : "synthetic-build-identity");
        vi.mocked(spawnSync).mockReturnValue({ pid: 1, output: [], stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
            status: 0, signal: null });
    });

    it("awaits preparation, reads exact bytes, preserves the generation and forwards Next.js arguments", async () => {
        const preparation = Promise.withResolvers<BackgroundRemovalWorkerReceipt>();
        vi.mocked(prepareBackgroundRemovalWorker).mockReturnValueOnce(preparation.promise);
        const build = runBuild(projectRoot, ["--debug"]);
        await Promise.resolve();
        expect(prepareBackgroundRemovalWorker).toHaveBeenCalledExactlyOnceWith(projectRoot);
        expect(vi.mocked(assertPublicDistributionAdmitted).mock.invocationCallOrder[0])
            .toBeLessThan(vi.mocked(prepareBackgroundRemovalWorker).mock.invocationCallOrder[0]);
        expect(readFileSync).not.toHaveBeenCalled();
        expect(spawnSync).not.toHaveBeenCalled();
        preparation.resolve(receipt);
        await build;
        expect(vi.mocked(readFileSync).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(spawnSync).mock.invocationCallOrder[0]);
        expect(spawnSync).toHaveBeenCalledExactlyOnceWith(process.execPath,
            [path.join(projectRoot, "node_modules", "next", "dist", "bin", "next"), "build", "--debug"],
            { cwd: projectRoot, stdio: "inherit", env: expect.objectContaining({ IWORKHERE_OFFLINE_GENERATION: expect.stringMatching(/^[0-9a-f]{32}$/) }) });
        expect(readFileSync).toHaveBeenLastCalledWith(path.join(projectRoot, ".next", "BUILD_ID"), "utf8");
    });

    it("records v0.11.0 output only after successful compilation and inventory verification", async () => {
        const inventory = Buffer.from("verified fixture inventory");
        vi.mocked(assertPublicDistributionAdmitted).mockResolvedValue("v0.11.0");
        vi.mocked(candidateInventoryBytes).mockResolvedValueOnce(inventory);
        await runBuild(projectRoot, []);
        expect(vi.mocked(spawnSync).mock.invocationCallOrder[0])
            .toBeLessThan(vi.mocked(candidateInventoryBytes).mock.invocationCallOrder[0]);
        expect(writeFileSync).toHaveBeenCalledExactlyOnceWith(
            path.join(projectRoot, ".next", candidateInventoryFile), inventory,
        );
        vi.mocked(writeFileSync).mockClear();
        vi.mocked(candidateInventoryBytes).mockRejectedValueOnce(new Error("incomplete distribution output"));
        await expect(runBuild(projectRoot, [])).rejects.toThrow("incomplete distribution output");
        expect(writeFileSync).not.toHaveBeenCalled();
    });

    it("rejects preparation failure even with an older file available", async () => {
        vi.mocked(prepareBackgroundRemovalWorker).mockRejectedValueOnce(new Error("compiler failed"));
        await expect(runBuild(projectRoot, [])).rejects.toThrow("compiler failed");
        expect(readFileSync).not.toHaveBeenCalled();
        expect(spawnSync).not.toHaveBeenCalled();
    });

    it("rejects changed worker bytes and prevents compilation after public admission fails", async () => {
        vi.mocked(readFileSync).mockReturnValueOnce(Buffer.from("export { };"));
        await expect(runBuild(projectRoot, [])).rejects.toThrow("Prepared background removal worker identity mismatch.");
        vi.mocked(prepareBackgroundRemovalWorker).mockClear();
        vi.mocked(assertPublicDistributionAdmitted).mockRejectedValueOnce(new Error("restricted asset missing"));
        await expect(runBuild(projectRoot, [])).rejects.toThrow("restricted asset missing");
        expect(prepareBackgroundRemovalWorker).not.toHaveBeenCalled();
        expect(spawnSync).not.toHaveBeenCalled();
    });
});
