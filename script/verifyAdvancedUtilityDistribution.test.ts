import { readFileSync, realpathSync } from "node:fs";
import { describe, expect, it } from "vitest";
import decision from "./distributionDecision.json";
import buildAuthorization from "../public/licenses/heic-to-1.5.2-rebuild.2/build-authorization.json";
import material from "./distributionMaterials.json";
import { assertCandidateBuildAdmitted, assertLegacyPublicDistributionAdmitted, assertPublicDistributionAdmitted, verifyDistributionMaterial } from "./verifyAdvancedUtilityDistribution";

describe("public distribution admission", () => {
    it("admits only the release-specific pinned materials", async () => {
        const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
        const admission = assertPublicDistributionAdmitted(process.cwd());
        switch (dependencies["heic-to"]) {
            case "file:vendor/heic-to/heic-to-1.5.2-rebuild.1.tgz":
                await expect(admission).resolves.toBeUndefined();
                break;
            case "file:vendor/heic-to/heic-to-1.5.2-rebuild.2.tgz":
                await expect(admission).resolves.toBe("v0.11.0");
                break;
            default:
                await expect(admission).rejects.toThrow("PUBLIC RELEASE BLOCKED");
                throw new Error("Unexpected HEIC decoder pin in this distribution test.");
        }
    }, 30_000);

    it("rejects missing v0.11.0 authorization and authorization for different build inputs", async () => {
        await expect(assertCandidateBuildAdmitted(process.cwd(), null)).rejects.toThrow("missing owner authorization");
        await expect(assertCandidateBuildAdmitted(process.cwd(), {
            ...buildAuthorization, materialsSha256: "0".repeat(64),
        })).rejects.toThrow("does not match the v0.11.0 build inputs");
    }, 30_000);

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
        await expect(assertLegacyPublicDistributionAdmitted(process.cwd(), {
            ...decision,
            unsatisfiedCondition: ["Required equivalent source access is unavailable"],
        })).rejects.toThrow(/PUBLIC RELEASE BLOCKED: Required equivalent source access is unavailable/);
    });

    it("rejects missing authorization or authorization for different distribution materials", async () => {
        for (const ownerAuthorization of [null, { ...decision.ownerAuthorization, materialsSha256: "0".repeat(64) }]) {
            await expect(assertLegacyPublicDistributionAdmitted(process.cwd(), { ...decision, ownerAuthorization }))
                .rejects.toThrow(/PUBLIC RELEASE BLOCKED: missing owner release authorization/);
        }
    });
});
