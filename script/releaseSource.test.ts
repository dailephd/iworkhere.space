import { describe, expect, it } from "vitest";
import { assertDistributionCheckoutAttributes, assertReleaseSourceComplete, trackedSource } from "./releaseSource";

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
});
