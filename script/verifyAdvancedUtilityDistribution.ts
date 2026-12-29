import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { verifyAdvancedUtilityAssets, verifyRuntimeAsset } from "./advancedUtilityAssets";
import { animationCandidateRelease, animationReleaseSource, applicationArchiveForRelease, applicationIntegrationSource, buildFingerprintInput, candidateInventoryBytes, candidateInventoryFile, historicalCandidateRelease, resolveCandidateWorkspace, resolveDistributionRelease, vercelInventoryBytes, vercelInventoryFile, verifyCandidateInputs, type CandidateRelease } from "./candidateDistribution";
import candidateDecision from "./candidateDistributionDecision.json";
import candidateBuildAuthorization from "../public/licenses/heic-to-1.5.2-rebuild.2/build-authorization.json";
import successorBuildEvidence from "../public/licenses/heic-to-1.5.2-rebuild.2/build-authorization-v0.11.1.json";
import decision from "./distributionDecision.json";
import material from "./distributionMaterials.json";

interface DistributionDecision {
    ownerAuthorization: {
        project: string;
        release: string;
        scope: string;
        materialsSha256: string;
    } | null;
    unsatisfiedCondition: readonly string[];
}

interface DistributionMaterial {
    path: string;
    kind: string;
    bytes: number;
    sha256: string;
}

interface RightsDisposition {
    disposition: string;
    evidence: string;
}

interface BuildAuthorization {
    project: string;
    release: string;
    owner: string;
    scope: string;
    rightsSha256: string;
    materialsSha256: string;
    correspondenceSha256?: string;
}

interface CandidateReleaseEvidence {
    build: BuildAuthorization | null;
    publication: CandidateDecision;
}

interface AnimationBuildEvidence {
    build: BuildAuthorization;
    rights: CandidateDecision["rights"];
}

interface CandidateDecision {
    ownerAuthorization: {
        project: string;
        release: string;
        owner: string;
        scope: string;
        inventorySha256: string;
        rightsSha256: string;
    } | null;
    rights: {
        aomNecessaryClaims: RightsDisposition | null;
        aomDefensiveTermination: RightsDisposition | null;
        hevcApplicabilityAndCoverage: RightsDisposition | null;
        productionCorrespondenceAndDelivery: RightsDisposition | null;
        animationDependencyNoticesAndSource?: RightsDisposition | null;
        avcApplicabilityAndCoverage?: RightsDisposition | null;
    };
}

const historicalCorrespondenceSha256 = "4724eab09ff32ea7748dcc229ce41a1f609fb5c2c64c85e67753d0f4d62abbf6";
const decoder = "heic-to-1.5.2-rebuild.1.tgz";
const decoderPath = `vendor/heic-to/${decoder}`;

export async function verifyDistributionMaterial(root: string, entry: DistributionMaterial): Promise<void> {
    try {
        await verifyRuntimeAsset(root, entry);
    } catch (error) {
        throw new Error(`Required ${entry.kind} failed verification: ${entry.path}`, { cause: error });
    }
}

const releaseEvidence: Partial<Record<CandidateRelease, CandidateReleaseEvidence>> = {
    [historicalCandidateRelease]: { build: candidateBuildAuthorization, publication: candidateDecision },
    "v0.11.1": { build: successorBuildEvidence.build, publication: { ownerAuthorization: null, rights: successorBuildEvidence.rights } },
};

export async function assertPublicDistributionAdmitted(projectRoot: string): Promise<CandidateRelease> {
    return assertCandidateBuildAdmitted(projectRoot);
}

export async function assertLegacyPublicDistributionAdmitted(
    projectRoot: string,
    releaseDecision: DistributionDecision = decision,
): Promise<void> {
    const authorization = releaseDecision.ownerAuthorization;
    const digest = createHash("sha256").update(JSON.stringify(material)).digest("hex");
    if (authorization?.project !== "iworkhere.space" || authorization.release !== "v0.9.0" ||
        !authorization.scope.trim() || authorization.materialsSha256 !== digest) {
        throw new Error("PUBLIC RELEASE BLOCKED: missing owner release authorization for these distribution materials.");
    }
    if (releaseDecision.unsatisfiedCondition.length > 0) {
        throw new Error(`PUBLIC RELEASE BLOCKED: ${releaseDecision.unsatisfiedCondition.join("; ")}`);
    }

    const root = await realpath(projectRoot);
    for (const entry of material) await verifyDistributionMaterial(root, entry);
    await verifyAdvancedUtilityAssets(root);

    const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    const lock = JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8"));
    const pinnedDecoder = lock.packages?.["node_modules/heic-to"];
    const localPackage = `file:${decoderPath}`;
    if (packageJson.version !== "0.9.0" || packageJson.dependencies?.["heic-to"] !== localPackage ||
        lock.packages?.[""]?.dependencies?.["heic-to"] !== localPackage ||
        pinnedDecoder?.resolved !== localPackage || pinnedDecoder.version !== "1.5.2-rebuild.1") {
        throw new Error("PUBLIC RELEASE BLOCKED: the HEIC dependency does not resolve to the admitted replacement.");
    }

    await verifyRuntimeAsset(root, {
        path: "node_modules/heic-to/dist/csp/heic-to.js",
        bytes: 3053676,
        sha256: "f4f61e493a33921b67dac373d707b323f5b91df26ea5d6b71681a30d55c493f4",
    });
}

export async function assertCandidateDistributionAdmitted(
    projectRoot: string,
    candidate: string,
    releaseDecision?: CandidateDecision,
): Promise<void> {
    const root = await resolveCandidateWorkspace(projectRoot, candidate);
    await assertCandidateOutputAdmitted(root, releaseDecision, candidateInventoryFile);
}

export async function assertCandidateOutputAdmitted(
    root: string,
    releaseDecision?: CandidateDecision,
    inventoryFile = `.next/${candidateInventoryFile}`,
    buildAuthorization?: BuildAuthorization | null,
): Promise<void> {
    const release = await resolveDistributionRelease(root);
    const publication = releaseDecision ?? releaseEvidence[release]?.publication;
    const authorization = publication?.ownerAuthorization;
    if (!publication || authorization?.project !== "iworkhere.space" || authorization.release !== release ||
        !authorization.owner?.trim() || !authorization.scope?.trim()) {
        throw new Error(`PUBLIC RELEASE BLOCKED: missing explicit owner authorization for the ${release} candidate.`);
    }
    assertCandidateRights(release, publication.rights, authorization.rightsSha256);
    if (release !== historicalCandidateRelease) {
        await assertCandidateBuildAdmitted(root, buildAuthorization, publication);
    }

    const recorded = await readFile(path.join(root, inventoryFile));
    if (createHash("sha256").update(recorded).digest("hex") !== authorization.inventorySha256) {
        throw new Error("PUBLIC RELEASE BLOCKED: owner authorization does not match the candidate inventory.");
    }
    const actual = inventoryFile === vercelInventoryFile ? await vercelInventoryBytes(root) :
        await candidateInventoryBytes(root, release === historicalCandidateRelease);
    if (!recorded.equals(actual)) {
        throw new Error("PUBLIC RELEASE BLOCKED: candidate artifacts do not match the authorized inventory.");
    }
}

async function recordVercelInventory(root: string): Promise<void> {
    if (process.platform !== "linux" || process.arch !== "x64") {
        throw new Error("Record the Vercel distribution inventory on Linux x64.");
    }
    const inventory = await vercelInventoryBytes(root);
    await writeFile(path.join(root, vercelInventoryFile), inventory, { flag: "wx" });
    process.stdout.write(`Vercel inventory SHA256 ${createHash("sha256").update(inventory).digest("hex")}\n`);
}

async function admitVercelOutput(root: string, decisionFile?: string): Promise<void> {
    const publication: CandidateDecision | undefined = decisionFile ?
        JSON.parse(await readFile(decisionFile, "utf8")) : undefined;
    await assertCandidateOutputAdmitted(root, publication, vercelInventoryFile);
}

function assertCandidateRights(release: CandidateRelease, rights: CandidateDecision["rights"] | undefined, expectedSha256: string): void {
    const { aomNecessaryClaims, aomDefensiveTermination, hevcApplicabilityAndCoverage,
        productionCorrespondenceAndDelivery } = rights ?? {};
    const required = { aomNecessaryClaims, aomDefensiveTermination, hevcApplicabilityAndCoverage,
        productionCorrespondenceAndDelivery,
        ...(release === animationCandidateRelease && {
            animationDependencyNoticesAndSource: rights?.animationDependencyNoticesAndSource,
            avcApplicabilityAndCoverage: rights?.avcApplicabilityAndCoverage,
        }),
    };
    for (const [condition, record] of Object.entries(required)) {
        if (record?.disposition !== "satisfied" || !record.evidence?.trim()) {
            throw new Error(`PUBLIC RELEASE BLOCKED: missing rights disposition or evidence for ${condition}.`);
        }
    }
    const rightsSha256 = createHash("sha256").update(JSON.stringify(required)).digest("hex");
    if (rightsSha256 !== expectedSha256) {
        throw new Error("PUBLIC RELEASE BLOCKED: owner authorization does not match the rights dispositions.");
    }
}

async function assertProductionCorrespondence(root: string, release: CandidateRelease): Promise<void> {
    const applicationArchive = applicationArchiveForRelease(release);
    const readMember = (file: string) => {
        try {
            return execFileSync("tar", ["-xOzf", path.join(root, applicationArchive), file], {
                maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
            });
        } catch (error) {
            throw new Error(`PUBLIC RELEASE BLOCKED: missing production application correspondence for ${file}.`, { cause: error });
        }
    };
    const expected = `iworkhere.space ${release} production application correspondence`;
    if (readMember("PRODUCTION-APPLICATION.txt").toString("utf8").split(/\r?\n/u, 1)[0] !== expected) {
        throw new Error("PUBLIC RELEASE BLOCKED: production application correspondence identifies a different release.");
    }
    const integrationSource = release === animationCandidateRelease
        ? [...applicationIntegrationSource, ...animationReleaseSource()]
        : applicationIntegrationSource;
    for (const file of ["package.json", "package-lock.json", ...integrationSource]) {
        if (!readMember(file).equals(await readFile(path.join(root, file)))) {
            throw new Error(`PUBLIC RELEASE BLOCKED: production application correspondence differs at ${file}.`);
        }
    }
}

export async function assertCandidateBuildAdmitted(
    projectRoot: string,
    buildAuthorization?: BuildAuthorization | null,
    releaseDecision?: CandidateDecision,
): Promise<CandidateRelease> {
    const root = await realpath(projectRoot);
    const release = await resolveDistributionRelease(root);
    let evidence = releaseEvidence[release];
    if (release === animationCandidateRelease && buildAuthorization === undefined) {
        const filename = "public/licenses/heic-to-1.5.2-rebuild.2/build-authorization-v0.12.0.json";
        const body = await readFile(path.join(root, filename), "utf8").catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return null;
            throw error;
        });
        if (body !== null) {
            const { build, rights }: AnimationBuildEvidence = JSON.parse(body);
            evidence = { build, publication: { ownerAuthorization: null, rights } };
        }
    }
    const authorization = buildAuthorization === undefined ? evidence?.build : buildAuthorization;
    if (authorization?.project !== "iworkhere.space" || authorization.release !== release ||
        !authorization.owner.trim() || !authorization.scope.trim()) {
        throw new Error(`PUBLIC RELEASE BLOCKED: missing owner authorization for the ${release} build inputs.`);
    }
    assertCandidateRights(release, (releaseDecision ?? evidence?.publication)?.rights, authorization.rightsSha256);
    await verifyCandidateInputs(root, release === historicalCandidateRelease);
    const fingerprints = [];
    for (const file of buildFingerprintInput(release)) {
        const digest = createHash("sha256");
        for await (const block of createReadStream(path.join(root, file))) digest.update(block);
        const sha256 = digest.digest("hex");
        if (file === applicationArchiveForRelease(release) && release !== historicalCandidateRelease &&
            (!/^[a-f0-9]{64}$/u.test(authorization.correspondenceSha256 ?? "") ||
                sha256 !== authorization.correspondenceSha256 || sha256 === historicalCorrespondenceSha256)) {
            throw new Error("PUBLIC RELEASE BLOCKED: production application correspondence does not match its authorization.");
        }
        fingerprints.push(sha256);
    }
    if (release !== historicalCandidateRelease) await assertProductionCorrespondence(root, release);
    const materialsSha256 = createHash("sha256").update(JSON.stringify(fingerprints)).digest("hex");
    if (materialsSha256 !== authorization.materialsSha256) {
        throw new Error(`PUBLIC RELEASE BLOCKED: owner authorization does not match the ${release} build inputs.`);
    }
    return release;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/verifyAdvancedUtilityDistribution.ts")) {
    const args = process.argv.slice(2);
    const root = process.cwd();
    const check = args.length === 0 ? assertPublicDistributionAdmitted(root) :
        args.length === 1 && args[0] === "--local" ? verifyCandidateInputs(root) :
        args.length === 1 && args[0] === "--output" ? assertCandidateOutputAdmitted(root) :
        args.length === 1 && args[0] === "--record-vercel" ? recordVercelInventory(root) :
        (args.length === 2 || args.length === 3) && args[0] === "--output" && args[1] === "--vercel" ?
            admitVercelOutput(root, args[2]) :
        args.length === 2 && args[0] === "--candidate" ?
            assertCandidateDistributionAdmitted(root, args[1]) :
            Promise.reject(new Error("Use verify:distribution with no arguments, --local, --output, --record-vercel, --output --vercel [decision-file], or --candidate <directory>."));
    void check.catch((error: unknown) => {
        process.stderr.write(`${String(error)}\n`);
        process.exitCode = 1;
    });
}
