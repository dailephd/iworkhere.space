import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import {
    animationCandidateRelease, animationReleaseSource, applicationArchiveForRelease, trackedDistributionInput,
} from "./candidateDistribution";

function git(root: string, args: string[], input?: string): string {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", input, maxBuffer: 8 * 1024 * 1024 });
}

function entries(output: string): string[] {
    return output.split("\0").filter(Boolean);
}

export function trackedSource(root: string, revision?: string): string[] {
    if (revision === undefined) return entries(git(root, ["ls-files", "--cached", "-z"]));
    const tree = git(root, ["rev-parse", "--verify", "--end-of-options", `${revision}^{tree}`]).trim();
    return entries(git(root, ["ls-tree", "--full-tree", "-r", "--name-only", "-z", tree]));
}

export function assertReleaseSourceComplete(expected: readonly string[], actual: Iterable<string>): void {
    const included = new Set(actual);
    const missing = expected.filter(filename => !included.has(filename));
    if (missing.length > 0) throw new Error(`Incomplete release source:\n${missing.join("\n")}`);
}

export async function verifyCandidateSource(repository: string, candidate: string): Promise<void> {
    const tracked = trackedSource(repository);
    const required = animationCheckoutPaths(candidate);
    assertReleaseSourceComplete(required, tracked);
    const expected = [...new Set([...trackedSource(repository, "HEAD"), ...tracked])];
    const included = await Promise.all(expected.map(async filename => {
        const file = path.join(candidate, filename);
        try {
            const entry = await lstat(file);
            return entry.isFile() && await realpath(file) === file ? filename : null;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            return null;
        }
    }));
    assertReleaseSourceComplete(expected, included.filter(filename => filename !== null));
}

function animationCheckoutPaths(root: string): readonly string[] {
    const { version }: { version?: string } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    return `v${version}` === animationCandidateRelease
        ? [...animationReleaseSource(), applicationArchiveForRelease(animationCandidateRelease)]
        : [];
}

export function distributionCheckoutPaths(root: string): string[] {
    const tracked = trackedSource(root);
    const required = [...trackedDistributionInput, ...animationCheckoutPaths(root)];
    assertReleaseSourceComplete(required, tracked);
    return [...new Set([...required, ...tracked.filter(file => file.startsWith("public/"))])].sort();
}

export function assertDistributionCheckoutAttributes(root: string): string[] {
    const files = distributionCheckoutPaths(root);
    const attributes = ["text", "filter", "ident", "working-tree-encoding", "eol"];
    const values = git(root, ["check-attr", "-z", "--stdin", ...attributes], `${files.join("\0")}\0`).split("\0");
    const invalid = new Set<string>();
    for (let index = 0; index < values.length - 1; index += 3) {
        const [file, attribute, value] = values.slice(index, index + 3);
        if (attribute === "text" ? value !== "unset" : value !== "unspecified" && value !== "unset") {
            invalid.add(file);
        }
    }
    if (values.length !== files.length * attributes.length * 3 + 1 || invalid.size > 0) {
        throw new Error(`Byte-sensitive paths lack checkout protection:\n${[...invalid].join("\n")}`);
    }
    return files;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/releaseSource.ts")) {
    const [baseline, candidate] = process.argv.slice(2);
    try {
        if (!baseline || !candidate || process.argv.length !== 4) {
            throw new Error("Supply the trusted source revision and the frozen candidate revision.");
        }
        const root = process.cwd();
        assertReleaseSourceComplete(trackedSource(root, baseline), trackedSource(root, candidate));
        process.stdout.write("Release source contains every tracked file from the trusted revision.\n");
    } catch (error) {
        process.stderr.write(`${String(error)}\n`);
        process.exitCode = 1;
    }
}
