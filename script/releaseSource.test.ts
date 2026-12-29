import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { animationReleaseSource, trackedDistributionInput } from "./candidateDistribution";
import {
    assertDistributionCheckoutAttributes, assertReleaseSourceComplete, distributionCheckoutPaths,
    trackedSource, verifyCandidateSource,
} from "./releaseSource";

const successorManifest = "script/candidateDistributionMaterials-v0.12.0.json";
const successorArchive = "public/licenses/heic-to-1.5.2-rebuild.2/production-application-v0.12.0.tar.gz";
const successorDelivery = "public/licenses/gifenc-1.0.3/corresponding-source.tar.gz";

async function withSourceFixture(version: string, files: readonly string[], check: (root: string) => Promise<void>) {
    const fixtureParent = path.join(tmpdir(), "release-source-fixtures");
    await mkdir(fixtureParent, { recursive: true });
    const root = await realpath(await mkdtemp(path.join(fixtureParent, "membership-")));
    const git = (...args: string[]) => execFileSync("git", args, {
        cwd: root, windowsHide: true, stdio: "pipe",
    });
    try {
        await writeFile(path.join(root, ".gitattributes"), "* -text\n");
        const membership = [...new Set(["package.json", ...files])];
        const directories = new Set(membership.map(file => path.dirname(path.join(root, file))));
        for (const directory of directories) await mkdir(directory, { recursive: true });
        await Promise.all(membership.map(async file => {
            const target = path.join(root, file);
            await writeFile(target, file === "package.json"
                ? JSON.stringify({ version })
                : "Synthetic Git membership fixture only.\n");
        }));
        git("init", "--quiet");
        git("add", "--force", "--", ".");
        git("-c", "user.name=Source Fixture", "-c", "user.email=source-fixture@example.invalid",
            "-c", "commit.gpgsign=false", "-c", "core.hooksPath=.git/disabled-hooks",
            "commit", "--quiet", "-m", "Record synthetic membership");
        await check(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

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

    const successorFiles = [...trackedDistributionInput, ...animationReleaseSource(), successorArchive];

    it("admits the complete synthetic successor membership and checkout paths", async () => {
        await withSourceFixture("0.12.0", successorFiles, async root => {
            await expect(verifyCandidateSource(root, root)).resolves.toBeUndefined();
            expect(assertDistributionCheckoutAttributes(root)).toEqual([...new Set(successorFiles)].sort());
            expect(distributionCheckoutPaths(root)).toEqual(expect.arrayContaining([
                successorManifest, successorArchive, successorDelivery,
            ]));
        });
    }, 30_000);

    it.each([successorManifest, successorArchive, successorDelivery])(
        "rejects successor Git membership missing only %s",
        async missing => {
            expect(successorFiles).toContain(missing);
            await withSourceFixture("0.12.0", successorFiles.filter(file => file !== missing), async root => {
                await expect(verifyCandidateSource(root, root)).rejects.toThrow(
                    new Error(`Incomplete release source:\n${missing}`),
                );
                expect(() => distributionCheckoutPaths(root)).toThrow(new Error(`Incomplete release source:\n${missing}`));
            });
        },
        30_000,
    );

    it.each(["0.11.0", "0.11.1"])("retains the historical checkout membership for v%s", async version => {
        const publicFile = "public/fixture.txt";
        await withSourceFixture(version, [...trackedDistributionInput, publicFile], async root => {
            await expect(verifyCandidateSource(root, root)).resolves.toBeUndefined();
            expect(assertDistributionCheckoutAttributes(root)).toEqual([...trackedDistributionInput, publicFile].sort());
        });
    }, 30_000);

    it("preserves the new manifest and delivery bytes across Git checkouts", () => {
        for (const filename of animationReleaseSource()) {
            const actual = execFileSync("git", ["check-attr", "text", "--", filename], { encoding: "utf8", windowsHide: true });
            expect(actual.trim()).toBe(`${filename}: text: unset`);
        }
    });
});
