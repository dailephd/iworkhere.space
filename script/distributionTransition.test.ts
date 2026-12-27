import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
    applicationArchive, applicationArchiveForRelease, applicationIntegrationSource, buildFingerprintInput, candidateInventoryBytes, resolveDistributionRelease,
    trackedDistributionInput, vercelInventoryBytes, vercelInventoryFile, verifyCandidateInputs,
} from "./candidateDistribution";
import material from "./candidateDistributionMaterials.json";
import { assertCandidateBuildAdmitted, assertCandidateOutputAdmitted, assertPublicDistributionAdmitted } from "./verifyAdvancedUtilityDistribution";

describe("release transition with the admitted codec materials", () => {
    const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
    const avifWasm = "node_modules/@jsquash/avif/codec/enc/avif_enc.wasm";
    const archiveHeader = "PRODUCTION-APPLICATION.txt";
    const historical = "0.11.0";
    const successor = "0.11.1";
    const projectRoot = process.cwd();
    let root: string;

    const write = async (file: string, contents: Buffer | string) => {
        const target = path.join(root, file);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, contents);
    };

    const release = async (version: string, lockVersion = version, dependency = "admitted") => {
        const app = JSON.parse(await readFile("package.json", "utf8"));
        const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
        app.version = version;
        lock.version = lockVersion;
        lock.packages[""].version = lockVersion;
        if (dependency === "legacy") app.dependencies["heic-to"] = "file:vendor/heic-to/heic-to-1.5.2-rebuild.1.tgz";
        if (dependency === "avif") lock.packages["node_modules/@jsquash/avif"].integrity = "changed";
        await write("package.json", JSON.stringify(app));
        await write("package-lock.json", JSON.stringify(lock));
    };

    beforeAll(async () => {
        root = await realpath(await mkdtemp(path.join(tmpdir(), "distribution-transition-")));
        const installed = material.map(entry => entry.path).filter(file => file.startsWith("node_modules/"));
        for (const file of [...trackedDistributionInput, ...installed]) {
            const target = path.join(root, file);
            await mkdir(path.dirname(target), { recursive: true });
            await copyFile(path.join(projectRoot, file), target);
        }
        const historicalSource = ["package.json", "package-lock.json", ...applicationIntegrationSource];
        for (const file of historicalSource) {
            const original = execFileSync("tar", ["-xOzf", applicationArchive, file], { windowsHide: true });
            await write(file, original);
        }
        await write(".next/BUILD_ID", "synthetic-build-id\n");
        await write(".next/standalone/.next/BUILD_ID", "synthetic-build-id\n");
        await write(".next/standalone/server.js", "// synthetic output\n");
        await write(".next/static/chunks/image.js", "// heic-to:1.5.2-rebuild.2:top-level-item\n");
        await write(".next/static/media/avif_enc.fixture.wasm", await readFile(avifWasm));
    }, 60_000);

    afterAll(async () => {
        if (root) await rm(root, { recursive: true, force: true });
    });

    it("admits historical build inputs through the actual application-release selector", async () => {
        expect(await assertPublicDistributionAdmitted(root)).toBe("v0.11.0");
    }, 30_000);

    it("resolves the successor independently of the decoder and qualifies its real materials", async () => {
        await release(successor);
        expect(await resolveDistributionRelease(root)).toBe("v0.11.1");
        expect(await verifyCandidateInputs(root)).toBe("v0.11.1");
        await expect(assertCandidateBuildAdmitted(root, null)).rejects.toThrow("missing owner authorization for the v0.11.1");
    }, 30_000);

    it("rejects unknown releases, stale decoder pins and inconsistent lock identities", async () => {
        await release("0.11.99");
        await expect(verifyCandidateInputs(root)).rejects.toThrow("Unsupported application distribution release");
        await expect(assertPublicDistributionAdmitted(root)).rejects.toThrow("Unsupported application distribution release");
        await release(successor, successor, "legacy");
        expect(await resolveDistributionRelease(root)).toBe("v0.11.1");
        await expect(verifyCandidateInputs(root)).rejects.toThrow("codec or application pin mismatch");
        await release(successor, historical);
        await expect(verifyCandidateInputs(root)).rejects.toThrow("codec or application pin mismatch");
        await release(successor, successor, "avif");
        await expect(verifyCandidateInputs(root)).rejects.toThrow("codec or application pin mismatch");
    });

    it("rejects changed locally installed material bytes", async () => {
        await release(successor);
        const original = await readFile(avifWasm);
        const changed = Buffer.from(original);
        changed[changed.length - 1] ^= 1;
        await write(avifWasm, changed);
        try {
            await expect(verifyCandidateInputs(root)).rejects.toThrow("Runtime asset identity mismatch");
        } finally {
            await write(avifWasm, original);
        }
    }, 30_000);

    it("requires successor-specific rights, correspondence and exact publisher-authorized output", async () => {
        await release(successor);
        const disposition = { disposition: "satisfied", evidence: "SYNTHETIC TEST EVIDENCE ONLY" };
        const rights = { aomNecessaryClaims: disposition, aomDefensiveTermination: disposition,
            hevcApplicabilityAndCoverage: disposition, productionCorrespondenceAndDelivery: disposition };
        const rightsSha256 = sha256(JSON.stringify(rights));
        const approval = { project: "iworkhere.space", release: "v0.11.1", owner: "Synthetic test owner",
            scope: "Synthetic test scope only", rightsSha256 };
        const successorArchive = applicationArchiveForRelease("v0.11.1");
        const pack = async (version: string) => {
            await write(archiveHeader, `iworkhere.space v${version} production application correspondence\nSynthetic fixture only.\n`);
            execFileSync("tar", ["-czf", successorArchive, archiveHeader, "package.json", "package-lock.json",
                ...applicationIntegrationSource], { cwd: root, windowsHide: true });
        };
        const authorizeBuild = async () => ({
            ...approval, correspondenceSha256: sha256(await readFile(path.join(root, successorArchive))),
            materialsSha256: sha256(JSON.stringify(await Promise.all(buildFingerprintInput("v0.11.1").map(
                async filename => sha256(await readFile(path.join(root, filename))),
            )))),
        });
        await pack(historical);
        await expect(assertCandidateBuildAdmitted(root, await authorizeBuild(), { rights, ownerAuthorization: null }))
            .rejects.toThrow("correspondence identifies a different release");
        await release(successor, historical);
        await pack(successor);
        await release(successor);
        await expect(assertCandidateBuildAdmitted(root, await authorizeBuild(), { rights, ownerAuthorization: null }))
            .rejects.toThrow("correspondence differs at package-lock.json");
        await pack(successor);
        const build = await authorizeBuild();
        const inventory = await candidateInventoryBytes(root);
        const inventoryPath = ".next/candidate-distribution.json";
        await write(inventoryPath, inventory);
        const ownerAuthorization = { ...approval, inventorySha256: sha256(inventory) };
        const decision = { ownerAuthorization, rights };

        await expect(assertCandidateOutputAdmitted(root)).rejects.toThrow("missing explicit owner authorization");
        await expect(assertCandidateOutputAdmitted(root, {
            ...decision, ownerAuthorization: { ...ownerAuthorization, release: "v0.11.0" },
        })).rejects.toThrow("missing explicit owner authorization");
        await expect(assertCandidateOutputAdmitted(root, {
            ...decision, rights: { ...rights, productionCorrespondenceAndDelivery: null },
        })).rejects.toThrow("missing rights disposition");
        await expect(assertCandidateOutputAdmitted(root, decision, inventoryPath, build)).resolves.toBeUndefined();

        const bundle = ".vercel/output";
        const handler = `${bundle}/functions/index.func`;
        const dependency = "node_modules/example/runtime.js";
        const entry = ".next/server/app/page.js";
        await write(".next/standalone/.next/app-path-routes-manifest.json", JSON.stringify({ "/page": "/" }));
        await write(".next/standalone/.next/server/app-paths-manifest.json", JSON.stringify({ "/page": "app/page.js" }));
        await write(`${entry}.nft.json`, JSON.stringify({ files: [`../../../${dependency}`] }));
        await write(`.next/standalone/${entry}`, "// route output");
        await write(`.next/standalone/${dependency}`, "// runtime dependency");
        await write(inventoryPath, await candidateInventoryBytes(root));
        await cp(path.join(root, "public"), path.join(root, bundle, "static"), { recursive: true });
        await cp(path.join(root, ".next/static"), path.join(root, bundle, "static/_next/static"), { recursive: true });
        await write(`${bundle}/config.json`, JSON.stringify({ version: 3, routes: [{ src: "/", dest: "/index" }] }));
        await write(`${handler}/.vc-config.json`, JSON.stringify({
            architecture: "x86_64", runtime: "nodejs24.x", handler: "launcher.cjs",
        }));
        await write(`${handler}/launcher.cjs`, "// generated by platform");
        await write(`${handler}/.next/BUILD_ID`, "synthetic-build-id\n");
        await write(`${handler}/${entry}`, "// route output");
        await expect(vercelInventoryBytes(root)).rejects.toThrow("missing traced runtime files");
        await write(`${handler}/${dependency}`, "// runtime dependency");

        const vercel = await vercelInventoryBytes(root);
        await write(vercelInventoryFile, vercel);
        await expect(assertCandidateOutputAdmitted(root, decision, vercelInventoryFile, build))
            .rejects.toThrow("does not match the candidate inventory");
        const vercelDecision = { rights, ownerAuthorization: { ...approval, inventorySha256: sha256(vercel) } };
        await expect(assertCandidateOutputAdmitted(root, vercelDecision, vercelInventoryFile, build)).resolves.toBeUndefined();
        await write(`${handler}/${dependency}`, "// changed runtime dependency");
        await expect(assertCandidateOutputAdmitted(root, vercelDecision, vercelInventoryFile, build))
            .rejects.toThrow("function runtime differs");
        await write(`${handler}/${dependency}`, "// runtime dependency");
        await write(`${bundle}/static/_next/static/chunks/image.js`, "// changed browser worker");
        await expect(assertCandidateOutputAdmitted(root, vercelDecision, vercelInventoryFile, build))
            .rejects.toThrow("static file differs");
        await write(inventoryPath, inventory);
        await rm(path.join(root, ".next/standalone/.next/app-path-routes-manifest.json"));
        await rm(path.join(root, ".next/standalone/.next/server/app-paths-manifest.json"));
        await rm(path.join(root, ".next/standalone", entry));
        await rm(path.join(root, ".next/standalone", dependency));
        await write(".next/static/chunks/image.js", "// changed output; heic-to:1.5.2-rebuild.2:top-level-item\n");
        await expect(assertCandidateOutputAdmitted(root, decision, inventoryPath, build)).rejects.toThrow("artifacts do not match");
        await pack(historical);
        await expect(assertCandidateOutputAdmitted(root, decision, inventoryPath, build)).rejects.toThrow("correspondence does not match");
    }, 60_000);
});
