import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { verifyAdvancedUtilityAssets, verifyRuntimeAsset } from "./advancedUtilityAssets";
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
    if (packageJson.dependencies?.["heic-to"] !== localPackage ||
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

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/verifyAdvancedUtilityDistribution.ts")) {
    void assertPublicDistributionAdmitted(process.cwd()).catch((error: unknown) => {
        process.stderr.write(`${String(error)}\n`);
        process.exitCode = 1;
    });
}
