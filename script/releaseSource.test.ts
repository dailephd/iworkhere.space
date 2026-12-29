import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { animationReleaseSource } from "./candidateDistribution";
import { assertDistributionCheckoutAttributes, assertReleaseSourceComplete, trackedSource, verifyCandidateSource } from "./releaseSource";

describe("release source completeness", () => {
    it("protects all tracked distribution inputs from checkout transformations", () => {
        expect(assertDistributionCheckoutAttributes(process.cwd())).toContain("package-lock.json");
    });

    it.each([".gitignore", ".env.example", "AGENTS.md", ".github/workflows/build.yaml", "package-lock.json",
        "script/candidateDistributionMaterials.json", "test/e2e/image-converter.spec.ts", "docs/DEPLOYMENT.md"])(
        "rejects an assembled source tree missing %s",
        filename => {
            const trusted = trackedSource(process.cwd(), "HEAD");
            expect(trusted).toContain(filename);
            expect(() => assertReleaseSourceComplete(trusted, trusted.filter(file => file !== filename)))
                .toThrow(filename);
            expect(() => assertReleaseSourceComplete(trusted, trusted)).not.toThrow();
        },
    );

    it("rejects a successor tree whose Git source has omitted the release-specific material", async () => {
        const root = await mkdtemp(path.join(tmpdir(), "animation-release-source-"));
        try {
            await writeFile(path.join(root, "package.json"), '{"version":"0.12.0"}');
            await expect(verifyCandidateSource(process.cwd(), root))
                .rejects.toThrow("script/candidateDistributionMaterials-v0.12.0.json");
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });

    it("preserves the new manifest and delivery bytes across Git checkouts", () => {
        for (const filename of animationReleaseSource()) {
            const actual = execFileSync("git", ["check-attr", "text", "--", filename], { encoding: "utf8", windowsHide: true });
            expect(actual.trim()).toBe(`${filename}: text: unset`);
        }
    });
});
