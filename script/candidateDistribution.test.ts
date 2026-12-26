import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { candidateInventoryBytes, candidateInventoryFile, resolveCandidateWorkspace } from "./candidateDistribution";
import { assertCandidateDistributionAdmitted } from "./verifyAdvancedUtilityDistribution";

vi.mock("./candidateDistribution", async importOriginal => ({
    ...await importOriginal<typeof import("./candidateDistribution")>(),
    candidateInventoryBytes: vi.fn(),
}));

describe("successor public distribution admission", () => {
    const recorded = Buffer.from("fixture inventory bytes\n");
    const relative = ".my-dev-kit-workflow/tmp/v0110/implementation/test/candidate";
    const disposition = { disposition: "satisfied" as const, evidence: "test fixture only" };
    const rights = {
        aomNecessaryClaims: disposition,
        aomDefensiveTermination: disposition,
        hevcApplicabilityAndCoverage: disposition,
        productionCorrespondenceAndDelivery: disposition,
    };
    const ownerAuthorization = {
        project: "iworkhere.space",
        release: "v0.11.0",
        owner: "test fixture owner",
        scope: "test fixture scope",
        inventorySha256: createHash("sha256").update(recorded).digest("hex"),
        rightsSha256: createHash("sha256").update(JSON.stringify(rights)).digest("hex"),
    };
    let root: string;

    beforeEach(async () => {
        root = await mkdtemp(path.join(tmpdir(), "candidate-distribution-"));
        const workspace = path.join(root, relative);
        await mkdir(workspace, { recursive: true });
        await writeFile(path.join(workspace, "package.json"), JSON.stringify({ version: "0.11.0" }));
        await writeFile(path.join(workspace, candidateInventoryFile), recorded);
        vi.mocked(candidateInventoryBytes).mockReset().mockResolvedValue(recorded);
    });

    afterEach(async () => rm(root, { recursive: true, force: true }));

    it("requires the committed owner decision even when a private inventory exists", async () => {
        await expect(assertCandidateDistributionAdmitted(root, relative)).rejects.toThrow("missing explicit owner authorization");
        expect(candidateInventoryBytes).not.toHaveBeenCalled();
    });

    it.each(Object.keys(rights))("requires documented %s", async condition => {
        await expect(assertCandidateDistributionAdmitted(root, relative, {
            ownerAuthorization, rights: { ...rights, [condition]: null },
        })).rejects.toThrow(condition);
    });

    it("rejects rights and inventory digests outside the fixture authorization", async () => {
        await expect(assertCandidateDistributionAdmitted(root, relative, {
            ownerAuthorization: { ...ownerAuthorization, rightsSha256: "0".repeat(64) }, rights,
        })).rejects.toThrow("does not match the rights dispositions");
        await expect(assertCandidateDistributionAdmitted(root, relative, {
            ownerAuthorization: { ...ownerAuthorization, inventorySha256: "0".repeat(64) }, rights,
        })).rejects.toThrow("does not match the candidate inventory");
    });

    it("rejects changed emitted bytes and incomplete notice delivery", async () => {
        vi.mocked(candidateInventoryBytes).mockResolvedValueOnce(Buffer.from("changed fixture inventory"));
        await expect(assertCandidateDistributionAdmitted(root, relative, { ownerAuthorization, rights }))
            .rejects.toThrow("artifacts do not match");
        vi.mocked(candidateInventoryBytes).mockRejectedValueOnce(new Error("Missing runtime asset or notice"));
        await expect(assertCandidateDistributionAdmitted(root, relative, { ownerAuthorization, rights }))
            .rejects.toThrow("Missing runtime asset or notice");
    });

    it("requires a private workspace and verifies a matching fixture inventory", async () => {
        await expect(resolveCandidateWorkspace(root, ".")).rejects.toThrow("isolated");
        await expect(assertCandidateDistributionAdmitted(root, relative, { ownerAuthorization, rights })).resolves.toBeUndefined();
    });
});
