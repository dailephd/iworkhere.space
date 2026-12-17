import { readFileSync, realpathSync } from "node:fs";
import { describe, expect, it } from "vitest";
import decision from "./distributionDecision.json";
import material from "./distributionMaterials.json";
import { assertPublicDistributionAdmitted, verifyDistributionMaterial } from "./verifyAdvancedUtilityDistribution";

describe("public distribution admission", () => {
    it("accepts the authorized release with its exact installed decoder and delivery materials", async () => {
        await expect(assertPublicDistributionAdmitted(process.cwd())).resolves.toBeUndefined();
    });

    it.each(["corresponding source", "recipient materials", "notice or delivery material"])(
        "rejects missing %s",
        async (kind) => {
            const entries = material.filter(entry => entry.kind === kind);
            expect(entries.length).toBeGreaterThan(0);
            for (const entry of entries) {
                await expect(verifyDistributionMaterial(realpathSync("test/fixtures"), entry))
                    .rejects.toThrow(`Required ${kind} failed verification: ${entry.path}`);
            }
        },
    );

    it("rejects a same-length artifact with a different SHA256", async () => {
        const path = "README.md";
        const entry = { path, kind: "decoder package", bytes: readFileSync(path).length, sha256: "0".repeat(64) };
        await expect(verifyDistributionMaterial(realpathSync(process.cwd()), entry))
            .rejects.toThrow(expect.objectContaining({
                cause: expect.objectContaining({ message: `Runtime asset identity mismatch: ${path}` }),
            }));
    });

    it("rejects a known unsatisfied license condition", async () => {
        await expect(assertPublicDistributionAdmitted(process.cwd(), {
            ...decision,
            unsatisfiedCondition: ["Required equivalent source access is unavailable"],
        })).rejects.toThrow(/PUBLIC RELEASE BLOCKED: Required equivalent source access is unavailable/);
    });

    it("rejects missing authorization or authorization for different distribution materials", async () => {
        for (const ownerAuthorization of [null, { ...decision.ownerAuthorization, materialsSha256: "0".repeat(64) }]) {
            await expect(assertPublicDistributionAdmitted(process.cwd(), { ...decision, ownerAuthorization }))
                .rejects.toThrow(/PUBLIC RELEASE BLOCKED: missing owner release authorization/);
        }
    });
});
