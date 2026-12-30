import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
    animationReleaseSource, applicationArchive, applicationArchiveForRelease, applicationIntegrationSource, buildFingerprintInput, candidateInventoryBytes, resolveDistributionRelease,
    trackedDistributionInput, vercelInventoryBytes, vercelInventoryFile, verifyCandidateInputs,
} from "./candidateDistribution";
import material from "./candidateDistributionMaterials.json";
import animationMaterial from "./candidateDistributionMaterials-v0.12.0.json";
import historicalAuthorization from "../public/licenses/heic-to-1.5.2-rebuild.2/build-authorization.json";
import { assertCandidateBuildAdmitted, assertCandidateOutputAdmitted, assertPublicDistributionAdmitted } from "./verifyAdvancedUtilityDistribution";

describe("release transition with the admitted codec materials", () => {
    const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
    const avifWasm = "node_modules/@jsquash/avif/codec/enc/avif_enc.wasm";
    const archiveHeader = "PRODUCTION-APPLICATION.txt";
    const historical = "0.11.0";
    const successor = "0.11.1";
    const successorArchive = applicationArchiveForRelease("v0.11.1");
    const inventoryPath = ".next/candidate-distribution.json";
    const imageChunk = ".next/static/chunks/image.js";
    const admittedChunk = "// heic-to:1.5.2-rebuild.2:top-level-item\n";
    const disposition = { disposition: "satisfied", evidence: "SYNTHETIC TEST EVIDENCE ONLY" };
    const rights = { aomNecessaryClaims: disposition, aomDefensiveTermination: disposition,
        hevcApplicabilityAndCoverage: disposition, productionCorrespondenceAndDelivery: disposition };
    const approval = { project: "iworkhere.space", release: "v0.11.1", owner: "Synthetic test owner",
        scope: "Synthetic test scope only", rightsSha256: sha256(JSON.stringify(rights)) };
    const projectRoot = process.cwd();
    let root: string;
    let historicalRoot: string;

    const write = async (file: string, contents: Buffer | string, directory = root) => {
        const target = path.join(directory, file);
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

    const packSuccessorCorrespondence = async (version: string) => {
        await write(archiveHeader, `iworkhere.space v${version} production application correspondence\nSynthetic fixture only.\n`);
        execFileSync("tar", ["-czf", successorArchive, archiveHeader, "package.json", "package-lock.json",
            ...applicationIntegrationSource], { cwd: root, windowsHide: true });
    };

    const authorizeSuccessorBuild = async () => {
        const digests = await Promise.all(buildFingerprintInput("v0.11.1").map(
            async filename => sha256(await readFile(path.join(root, filename))),
        ));
        return { ...approval, correspondenceSha256: digests.at(-1), materialsSha256: sha256(JSON.stringify(digests)) };
    };

    beforeAll(async () => {
        root = await realpath(await mkdtemp(path.join(tmpdir(), "distribution-transition-")));
        historicalRoot = await realpath(await mkdtemp(path.join(tmpdir(), "distribution-historical-")));
        const installed = material.map(entry => entry.path).filter(file => file.startsWith("node_modules/"));
        // The retained archive carries the released bytes even in shallow CI checkouts.
        const historicalSource = new Set([...buildFingerprintInput("v0.11.0"), ...applicationIntegrationSource]);
        historicalSource.delete(applicationArchive);
        for (const file of [...trackedDistributionInput, ...installed]) {
            const target = path.join(root, file);
            await mkdir(path.dirname(target), { recursive: true });
            await copyFile(path.join(projectRoot, file), target);
            if (!historicalSource.has(file)) {
                const retained = path.join(historicalRoot, file);
                await mkdir(path.dirname(retained), { recursive: true });
                await copyFile(target, retained);
            }
        }
        execFileSync("tar", ["-xzf", applicationArchive, "-C", historicalRoot, ...historicalSource], { windowsHide: true });
        await write(".next/BUILD_ID", "synthetic-build-id\n");
        await write(".next/standalone/.next/BUILD_ID", "synthetic-build-id\n");
        await write(".next/standalone/server.js", "// synthetic output\n");
        await write(imageChunk, admittedChunk);
        await write(".next/static/media/avif_enc.fixture.wasm", await readFile(avifWasm));
    }, 60_000);

    afterAll(async () => {
        if (root) await rm(root, { recursive: true, force: true });
        if (historicalRoot) await rm(historicalRoot, { recursive: true, force: true });
    });

    it("admits historical build inputs through the actual application-release selector", async () => {
        expect(await assertPublicDistributionAdmitted(historicalRoot)).toBe("v0.11.0");
        await expect(assertCandidateBuildAdmitted(historicalRoot, null)).rejects.toThrow("missing owner authorization");
        await expect(assertCandidateBuildAdmitted(historicalRoot, { ...historicalAuthorization, release: "v0.11.1" }))
            .rejects.toThrow("missing owner authorization");
        await expect(assertCandidateBuildAdmitted(historicalRoot, { ...historicalAuthorization, materialsSha256: "0".repeat(64) }))
            .rejects.toThrow("does not match the v0.11.0 build inputs");
        const notice = "THIRD_PARTY_NOTICES.md";
        const original = await readFile(path.join(historicalRoot, notice));
        await write(notice, Buffer.concat([original, Buffer.from("\nChanged historical notice\n")]), historicalRoot);
        await expect(assertPublicDistributionAdmitted(historicalRoot)).rejects.toThrow("does not match the v0.11.0 build inputs");
    }, 30_000);

    it("resolves the successor independently of the decoder and qualifies its real materials", async () => {
        await release(successor);
        expect(await resolveDistributionRelease(root)).toBe("v0.11.1");
        expect(await verifyCandidateInputs(root)).toBe("v0.11.1");
        await expect(assertCandidateBuildAdmitted(root, null)).rejects.toThrow("missing owner authorization for the v0.11.1");
        await expect(assertCandidateBuildAdmitted(root, historicalAuthorization))
            .rejects.toThrow("missing owner authorization for the v0.11.1");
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
        await packSuccessorCorrespondence(historical);
        const wrongCorrespondence = await readFile(path.join(root, successorArchive));
        await expect(assertCandidateBuildAdmitted(root, await authorizeSuccessorBuild(), { rights, ownerAuthorization: null }))
            .rejects.toThrow("correspondence identifies a different release");
        await release(successor, historical);
        await packSuccessorCorrespondence(successor);
        await release(successor);
        await expect(assertCandidateBuildAdmitted(root, await authorizeSuccessorBuild(), { rights, ownerAuthorization: null }))
            .rejects.toThrow("correspondence differs at package-lock.json");
        await packSuccessorCorrespondence(successor);
        const build = await authorizeSuccessorBuild();
        const inventory = await candidateInventoryBytes(root);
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
        await write(imageChunk, "// changed output\n" + admittedChunk);
        try {
            await expect(assertCandidateOutputAdmitted(root, decision, inventoryPath, build)).rejects.toThrow("artifacts do not match");
        } finally {
            await write(imageChunk, admittedChunk);
        }
        await write(successorArchive, wrongCorrespondence);
        await expect(assertCandidateOutputAdmitted(root, decision, inventoryPath, build)).rejects.toThrow("correspondence does not match");
    }, 60_000);

    it("requires a separately authorized Vercel inventory with the exact static and traced runtime files", async () => {
        await release(successor);
        await packSuccessorCorrespondence(successor);
        const build = await authorizeSuccessorBuild();
        const bundle = ".vercel/output";
        const handler = `${bundle}/functions/index.func`;
        const dependency = "node_modules/example/runtime.js";
        const entry = ".next/server/app/page.js";
        await write(".next/standalone/.next/app-path-routes-manifest.json", JSON.stringify({ "/page": "/" }));
        await write(".next/standalone/.next/server/app-paths-manifest.json", JSON.stringify({ "/page": "app/page.js" }));
        await write(`${entry}.nft.json`, JSON.stringify({ files: [`../../../${dependency}`] }));
        await write(`.next/standalone/${entry}`, "// route output");
        await write(`.next/standalone/${dependency}`, "// runtime dependency");
        const inventory = await candidateInventoryBytes(root);
        await write(inventoryPath, inventory);
        const decision = { rights, ownerAuthorization: { ...approval, inventorySha256: sha256(inventory) } };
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
        await rm(path.join(root, ".next/standalone/.next/app-path-routes-manifest.json"));
        await rm(path.join(root, ".next/standalone/.next/server/app-paths-manifest.json"));
        await rm(path.join(root, ".next/standalone", entry));
        await rm(path.join(root, ".next/standalone", dependency));
    }, 60_000);

    it("binds the animation release to its own pins, source materials, correspondence and authorization", async () => {
        const version = "0.12.0";
        const target = "v0.12.0";
        const manifest = "script/candidateDistributionMaterials-v0.12.0.json";
        const archive = applicationArchiveForRelease(target);
        await release(version);
        for (const filename of [manifest, ...animationMaterial.map(entry => entry.path)]) {
            await write(filename, await readFile(path.join(projectRoot, filename)));
        }
        expect(await verifyCandidateInputs(root)).toBe(target);
        expect(buildFingerprintInput(target)).toEqual([
            ...buildFingerprintInput("v0.11.1").slice(0, -1), manifest, archive,
        ]);
        expect(archive).toBe("public/licenses/heic-to-1.5.2-rebuild.2/production-application-v0.12.0.tar.gz");
        const artifactPaths = JSON.parse((await candidateInventoryBytes(root)).toString()).artifacts
            .map((entry: { path: string }) => entry.path);
        expect(artifactPaths).toEqual(expect.arrayContaining([manifest, ...animationMaterial.map(entry => entry.path)]));

        const lockBytes = await readFile(path.join(root, "package-lock.json"));
        for (const name of ["gifenc", "mp4box", "omggif"]) {
            const lock = JSON.parse(lockBytes.toString());
            lock.packages[`node_modules/${name}`].integrity = "sha512-wrong";
            await write("package-lock.json", JSON.stringify(lock));
            await expect(verifyCandidateInputs(root)).rejects.toThrow(`dependency pin mismatch: ${name}`);
        }
        await write("package-lock.json", lockBytes);
        for (const filename of ["public/licenses/gifenc-1.0.3/corresponding-source.tar.gz", "node_modules/mp4box/dist/mp4box.all.mjs"]) {
            await rm(path.join(root, filename));
            await expect(verifyCandidateInputs(root)).rejects.toThrow();
            await write(filename, "altered bytes");
            await expect(verifyCandidateInputs(root)).rejects.toThrow();
            await write(filename, await readFile(path.join(projectRoot, filename)));
        }

        await expect(assertPublicDistributionAdmitted(root)).rejects.toThrow("missing owner authorization for the v0.12.0");
        await expect(assertCandidateBuildAdmitted(root, historicalAuthorization)).rejects.toThrow("missing owner authorization for the v0.12.0");
        await expect(assertCandidateOutputAdmitted(root)).rejects.toThrow("missing explicit owner authorization for the v0.12.0");

        const disposition = { disposition: "satisfied", evidence: "SYNTHETIC TEST EVIDENCE ONLY" };
        const rights = { aomNecessaryClaims: disposition, aomDefensiveTermination: disposition,
            hevcApplicabilityAndCoverage: disposition, productionCorrespondenceAndDelivery: disposition,
            animationDependencyNoticesAndSource: disposition, avcApplicabilityAndCoverage: disposition };
        const decision = { rights, ownerAuthorization: null };
        const authorization = { project: "iworkhere.space", release: target, owner: "Synthetic test owner",
            scope: "Synthetic test scope only", rightsSha256: sha256(JSON.stringify(rights)), materialsSha256: "" };
        await expect(assertCandidateBuildAdmitted(root, authorization, {
            ...decision, rights: { ...rights, avcApplicabilityAndCoverage: null },
        })).rejects.toThrow("avcApplicabilityAndCoverage");
        await expect(assertCandidateBuildAdmitted(root, authorization, decision)).rejects.toThrow("production-application-v0.12.0.tar.gz");
        const pack = async (marker: string) => {
            await write(archiveHeader, `iworkhere.space ${marker} production application correspondence\n`);
            execFileSync("tar", ["-czf", archive, archiveHeader, "package.json", "package-lock.json",
                ...applicationIntegrationSource, ...animationReleaseSource()], { cwd: root, windowsHide: true });
            const digests = await Promise.all(buildFingerprintInput(target).map(async file => sha256(await readFile(path.join(root, file)))));
            return { ...authorization, correspondenceSha256: digests.at(-1), materialsSha256: sha256(JSON.stringify(digests)) };
        };
        await expect(assertCandidateBuildAdmitted(root, await pack("v0.11.1"), decision))
            .rejects.toThrow("correspondence identifies a different release");
        const build = await pack(target);
        await expect(assertCandidateBuildAdmitted(root, build, decision)).resolves.toBe(target);
        await write("public/licenses/heic-to-1.5.2-rebuild.2/build-authorization-v0.12.0.json", JSON.stringify({ build, rights }));
        await expect(assertPublicDistributionAdmitted(root)).resolves.toBe(target);
        await expect(assertCandidateOutputAdmitted(root)).rejects.toThrow("missing explicit owner authorization for the v0.12.0");
    }, 60_000);
});
