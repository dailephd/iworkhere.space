import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { campaignReportDirectory, campaignScratchDirectory } from "../test/campaignOutput";

it("uses Vitest's enclosing campaign for both default and explicit QPDF destinations", () => {
    const root = process.cwd();
    const runId = process.env.VITEST_RUN_ID;
    expect(runId).toBeTruthy();
    expect(campaignScratchDirectory(root, runId, "qpdf")).toBe(
        path.join(root, ".my-dev-kit-workflow", "tmp", "test-runs", runId!, "qpdf"));
    expect(campaignScratchDirectory(root, runId, "qpdf", ".my-dev-kit-workflow/tmp/custom-test")).toBe(
        path.join(root, ".my-dev-kit-workflow", "tmp", "custom-test", "qpdf", runId!));
    expect(campaignReportDirectory(root, runId, "qpdf")).toBe(path.join(root, "test-report", runId!, "qpdf"));
});

it.each(["", "..", "../run", "/run", "C:\\run", "run\\other", "CON.txt", "run."])(
    "rejects an unsafe campaign identity %j", runId => {
        expect(() => campaignReportDirectory(process.cwd(), runId)).toThrow("safe single path component");
        expect(() => campaignScratchDirectory(process.cwd(), runId, "qpdf")).toThrow("safe single path component");
    });

it("rejects scratch outside the allowed area and redirected scratch or report directories", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "campaign-routing-"));
    try {
        const outside = path.join(root, "outside");
        const scratch = path.join(root, ".my-dev-kit-workflow", "tmp");
        await mkdir(outside);
        await mkdir(scratch, { recursive: true });
        await symlink(outside, path.join(scratch, "redirect"), "junction");
        await symlink(outside, path.join(root, "test-report"), "junction");
        expect(() => campaignScratchDirectory(root, "run", "qpdf", outside)).toThrow("authorized root");
        expect(() => campaignScratchDirectory(root, "run", "qpdf", path.join(scratch, "redirect"))).toThrow("redirected");
        expect(() => campaignReportDirectory(root, "run", "qpdf")).toThrow("redirected");
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
