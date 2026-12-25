import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { verifyAdvancedUtilityAssets, verifyRuntimeAsset } from "./advancedUtilityAssets";
import { applicationArchive, candidateInventoryBytes, candidateInventoryFile, candidateRelease, resolveCandidateWorkspace, verifyCandidateInputs } from "./candidateDistribution";
import candidateDecision from "./candidateDistributionDecision.json";
import candidateBuildAuthorization from "../public/licenses/heic-to-1.5.2-rebuild.2/build-authorization.json";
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
    };
}

const decoder = "heic-to-1.5.2-rebuild.1.tgz";
const decoderPath = `vendor/heic-to/${decoder}`;

export async function verifyDistributionMaterial(root: string, entry: DistributionMaterial): Promise<void> {
    try {
        await verifyRuntimeAsset(root, entry);
    } catch (error) {
        throw new Error(`Required ${entry.kind} failed verification: ${entry.path}`, { cause: error });
    }
}

export async function assertPublicDistributionAdmitted(
    projectRoot: string,
): Promise<typeof candidateRelease | void> {
    const packageJson = JSON.parse(await readFile(path.join(projectRoot, "package.json"), "utf8"));
    if (`v${packageJson.version}` === candidateRelease) {
        await assertCandidateBuildAdmitted(projectRoot);
        return candidateRelease;
    }
    await assertLegacyPublicDistributionAdmitted(projectRoot);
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
    if (packageJson.version === "0.11.0" || packageJson.dependencies?.["heic-to"] !== localPackage ||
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
    releaseDecision: CandidateDecision = candidateDecision,
): Promise<void> {
    const root = await resolveCandidateWorkspace(projectRoot, candidate);
    await assertCandidateOutputAdmitted(root, releaseDecision, candidateInventoryFile);
}

export async function assertCandidateOutputAdmitted(
    root: string,
    releaseDecision: CandidateDecision = candidateDecision,
    inventoryFile = `.next/${candidateInventoryFile}`,
): Promise<void> {
    const authorization = releaseDecision.ownerAuthorization;
    if (authorization?.project !== "iworkhere.space" || authorization.release !== candidateRelease ||
        !authorization.owner?.trim() || !authorization.scope?.trim()) {
        throw new Error("PUBLIC RELEASE BLOCKED: missing explicit owner authorization for the v0.11.0 candidate.");
    }
    assertCandidateRights(releaseDecision.rights, authorization.rightsSha256);

    const recorded = await readFile(path.join(root, inventoryFile));
    if (createHash("sha256").update(recorded).digest("hex") !== authorization.inventorySha256) {
        throw new Error("PUBLIC RELEASE BLOCKED: owner authorization does not match the candidate inventory.");
    }
    if (!recorded.equals(await candidateInventoryBytes(root))) {
        throw new Error("PUBLIC RELEASE BLOCKED: candidate artifacts do not match the authorized inventory.");
    }
}

function assertCandidateRights(rights: CandidateDecision["rights"], expectedSha256: string): void {
    const { aomNecessaryClaims, aomDefensiveTermination, hevcApplicabilityAndCoverage,
        productionCorrespondenceAndDelivery } = rights;
    const required = { aomNecessaryClaims, aomDefensiveTermination, hevcApplicabilityAndCoverage,
        productionCorrespondenceAndDelivery };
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

export async function assertCandidateBuildAdmitted(
    projectRoot: string,
    authorization: typeof candidateBuildAuthorization | null = candidateBuildAuthorization,
): Promise<void> {
    if (authorization?.project !== "iworkhere.space" || authorization.release !== candidateRelease ||
        !authorization.owner.trim() || !authorization.scope.trim()) {
        throw new Error("PUBLIC RELEASE BLOCKED: missing owner authorization for the v0.11.0 build inputs.");
    }
    assertCandidateRights(candidateDecision.rights, authorization.rightsSha256);
    const root = await realpath(projectRoot);
    await verifyCandidateInputs(root);
    const files = ["package.json", "package-lock.json", "THIRD_PARTY_NOTICES.md",
        "script/distributionMaterials.json", "script/candidateDistributionMaterials.json", applicationArchive];
    const fingerprints = [];
    for (const file of files) {
        const digest = createHash("sha256");
        for await (const block of createReadStream(path.join(root, file))) digest.update(block);
        fingerprints.push(digest.digest("hex"));
    }
    const materialsSha256 = createHash("sha256").update(JSON.stringify(fingerprints)).digest("hex");
    if (materialsSha256 !== authorization.materialsSha256) {
        throw new Error("PUBLIC RELEASE BLOCKED: owner authorization does not match the v0.11.0 build inputs.");
    }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/verifyAdvancedUtilityDistribution.ts")) {
    const args = process.argv.slice(2);
    const check = args.length === 0 ? assertPublicDistributionAdmitted(process.cwd()) :
        args.length === 2 && args[0] === "--candidate" ?
            assertCandidateDistributionAdmitted(process.cwd(), args[1]) :
            Promise.reject(new Error("Use verify:distribution or verify:distribution -- --candidate <directory>."));
    void check.catch((error: unknown) => {
        process.stderr.write(`${String(error)}\n`);
        process.exitCode = 1;
    });
}
