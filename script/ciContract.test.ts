import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import playwrightConfig from "../playwright.config";
import vitestConfig from "../vitest.config.mjs";
import { TOOL_SLUG } from "../test/acceptance/inventory";
import { OTHER_LANE, REQUIRED_HOSTED_COMMAND, SKIP_OWNER, SPEC_OUTSIDE_ORDINARY, TOOL_JOURNEY } from "../test/acceptance/ownership";
import { E2E_LANE } from "./e2eLane";

// v0.6.1 M6 (DEF-10, DEF-16, DEF-20): source-level contract for coverage ownership and hosted evidence.
// It proves what the workflows are written to run, not that a hosted run passed.

const SPEC_DIRECTORY = "test/e2e";
const WORKFLOW_DIRECTORY = ".github/workflows";
const LANE_NAME = [...OTHER_LANE, ...E2E_LANE.map(lane => lane.name)] as string[];

const specName = readdirSync(SPEC_DIRECTORY).filter(name => name.endsWith(".spec.ts")).map(name => name.replace(".spec.ts", ""));
const specSource = new Map(specName.map(name => [name, readFileSync(path.join(SPEC_DIRECTORY, `${name}.spec.ts`), "utf8")]));
const workflow = new Map(readdirSync(WORKFLOW_DIRECTORY).map(name => [name, readFileSync(path.join(WORKFLOW_DIRECTORY, name), "utf8").replace(/\r/g, "")]));

/** Focus markers and skips whose scenario no lane is declared to execute. */
function skipViolation(name: string, source: string): string[] {
    const violation: string[] = [];
    if (/\.(?:only|fixme|todo)\(/.test(source)) violation.push(`${name}: focused or unimplemented test`);
    for (const line of source.split("\n")) {
        // Any object: specifications also skip through aliases such as rawTest.
        const call = /\.skip\((.*)\)/.exec(line);
        if (!call) continue;
        if (call[1].includes('project.name !== "desktop-chromium"')) continue;
        // The reason is the last string literal, or a string constant declared in the same specification.
        const constant = /,\s*([A-Z][A-Z_]+)\s*$/.exec(call[1])?.[1];
        const reason = constant
            ? new RegExp(`const ${constant} = "([^"]*)";`).exec(source)?.[1]
            : [...call[1].matchAll(/"([^"]*)"/g)].at(-1)?.[1];
        const owner = reason === undefined ? undefined : SKIP_OWNER[reason];
        if (!owner) {
            violation.push(`${name}: unsupported skip ${reason ?? call[1]}`);
            continue;
        }
        for (const lane of owner) {
            const configured = E2E_LANE.find(value => value.name === lane);
            if (configured && !configured.spec.includes(name) && owner.every(other => !E2E_LANE.find(value => value.name === other)?.spec.includes(name))) {
                violation.push(`${name}: lane ${lane} owns a skip but does not run the specification`);
            }
        }
    }
    return violation;
}

/** Specifications that no lane would execute. */
function ownershipViolation(spec: readonly string[], outside: Readonly<Record<string, string>>): string[] {
    return [
        ...Object.keys(outside).filter(name => !spec.includes(name)).map(name => `${name}: listed specification does not exist`),
        ...Object.entries(outside).filter(([, lane]) => !LANE_NAME.includes(lane)).map(([name, lane]) => `${name}: unknown lane ${lane}`),
    ];
}

function journeyViolation(journey: Readonly<Record<string, string>>): string[] {
    return TOOL_SLUG.flatMap(slug => {
        const owner = journey[slug];
        if (!owner) return [`${slug}: no browser journey owner`];
        const source = specSource.get(owner);
        if (!source) return [`${slug}: owner ${owner} does not exist`];
        if (SPEC_OUTSIDE_ORDINARY[owner]) return [`${slug}: owner ${owner} is outside the ordinary suite`];
        return source.includes(`"${slug}"`) || source.includes(`/tool/${slug}`) ? [] : [`${slug}: ${owner} never refers to it`];
    });
}

/** Mutable action references, missing or ambiguous evidence uploads and widened permissions. */
function workflowViolation(name: string, source: string): string[] {
    const violation: string[] = [];
    if (source.includes("pull_request_target")) violation.push(`${name}: pull_request_target`);
    if (!/^permissions:\n {2}contents: read$/m.test(source) || /:\s*write\b/.test(source)) violation.push(`${name}: permissions are not read-only`);
    for (const [, reference] of source.matchAll(/\buses:\s*(.+)$/gm)) {
        if (!/^actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(reference.trim())) violation.push(`${name}: mutable or unversioned action ${reference.trim()}`);
    }
    for (const step of source.split(/\n(?= {6}- )/)) {
        if (!step.includes("actions/upload-artifact@")) continue;
        if (!step.includes("if: always()")) violation.push(`${name}: artifact upload is skipped when a test fails`);
        const artifact = /\n\s+name: (\S.*)\n\s+path:/.exec(step)?.[1] ?? "";
        if (!artifact.includes("${{ github.run_id }}-${{ github.run_attempt }}")) violation.push(`${name}: artifact identity is not unique per run (${artifact})`);
    }
    return violation;
}

function missingCommand(source: readonly string[]): string[] {
    const line = source.flatMap(value => value.split("\n")).map(value => value.trim().replace(/^- /, "").replace(/^run: /, ""));
    // A command may be wrapped by the registry-throttling fallback, which assigns an image variable first.
    return REQUIRED_HOSTED_COMMAND.filter(command => !line.includes(command));
}

function reporterName(reporter: unknown): string[] {
    return (reporter as ReadonlyArray<string | readonly [string, unknown?]>).map(value => typeof value === "string" ? value : value[0]);
}
const missingReporter = (reporter: unknown, required: readonly string[]) => required.filter(name => !reporterName(reporter).includes(name));

describe("browser coverage ownership", () => {
    it("gives every specification outside the ordinary suite a lane that exists", () => {
        expect(ownershipViolation(specName, SPEC_OUTSIDE_ORDINARY)).toEqual([]);
        expect(readFileSync("script/supportE2e.ts", "utf8")).toContain("support-report.spec.ts");
        expect(readFileSync("script/e2eTransition.ts", "utf8")).toContain("service-worker-transition.spec.ts");
        for (const lane of E2E_LANE) for (const name of lane.spec) expect(specName, `${lane.name} runs ${name}`).toContain(name);
    });

    it("keeps the ordinary suite's exclusions equal to the declared ones", () => {
        expect([playwrightConfig.testIgnore].flat()).toEqual(["**/support-report.spec.ts", "**/service-worker-transition.spec.ts"]);
    });

    it("has no focused test and no skip without an owning lane", () => {
        expect(specName.flatMap(name => skipViolation(name, specSource.get(name)!))).toEqual([]);
        const declared = specName.map(name => specSource.get(name)!).join("\n");
        expect(Object.keys(SKIP_OWNER).filter(reason => !declared.includes(reason)), "stale skip owners").toEqual([]);
    });

    it("gives every utility a browser journey", () => {
        expect(journeyViolation(TOOL_JOURNEY)).toEqual([]);
    });
});

describe("hosted workflow contract", () => {
    it("pins every action, keeps permissions read-only and uploads uniquely named evidence even on failure", () => {
        expect([...workflow].flatMap(([name, source]) => workflowViolation(name, source))).toEqual([]);
    });

    it("runs every required verification command", () => {
        expect(missingCommand([...workflow.values()])).toEqual([]);
    });

    it("runs every publication lane and keeps TinyAdz Demo independently executable", () => {
        const e2e = workflow.get("e2e.yaml")!;
        const matrix = /lane: \[([^\]]+)\]/.exec(e2e)![1].split(",").map(value => value.trim());
        expect(matrix).not.toContain("tinyadz-demo");
        expect([...matrix, "support-only", "tinyadz-demo"].sort()).toEqual(E2E_LANE.map(lane => lane.name).sort());
    });

    it("keeps the canonical reporters", () => {
        expect(missingReporter(playwrightConfig.reporter, ["list", "json", "junit", "html"])).toEqual([]);
        expect(missingReporter(vitestConfig.test!.reporters, ["default", "json", "junit"])).toEqual([]);
    });
});

describe("contract negative controls", () => {
    it("rejects a required specification excluded from all lanes and a lost browser journey", () => {
        expect(ownershipViolation(specName, { "pdf-page-copy": "nowhere" })).toEqual(["pdf-page-copy: unknown lane nowhere"]);
        const rest = Object.fromEntries(Object.entries(TOOL_JOURNEY).filter(([slug]) => slug !== "merge-pdf"));
        expect(journeyViolation(rest)).toEqual(["merge-pdf: no browser journey owner"]);
        expect(journeyViolation({ ...TOOL_JOURNEY, "merge-pdf": "json-formatter" })).toEqual(["merge-pdf: json-formatter never refers to it"]);
    });

    it("rejects focused tests and unsupported skips", () => {
        // Built from parts so this file's own text never looks focused or skipped.
        const focused = ["test", "only(\"x\", () => {});"].join(".");
        const skipped = ["test", "skip(true, \"later\");"].join(".");
        expect(skipViolation("a", focused)).toEqual(["a: focused or unimplemented test"]);
        expect(skipViolation("a", skipped)).toEqual(["a: unsupported skip later"]);
        expect(skipViolation("a", `raw${skipped.replace("test", "Test")}`)).toEqual(["a: unsupported skip later"]);
    });

    it("rejects a mutable action, a conditional upload, a reused artifact name and write permission", () => {
        const source = workflow.get("test.yaml")!;
        expect(workflowViolation("t", source.replace(/checkout@[0-9a-f]{40} # v[\d.]+/, "checkout@v4"))).toEqual(["t: mutable or unversioned action actions/checkout@v4"]);
        expect(workflowViolation("t", source.replace("if: always()", "if: success()"))).toEqual(["t: artifact upload is skipped when a test fails"]);
        expect(workflowViolation("t", source.replace("name: test-report-${{ github.run_id }}-${{ github.run_attempt }}", "name: test-report"))).toEqual(["t: artifact identity is not unique per run (test-report)"]);
        expect(workflowViolation("t", source.replace("contents: read", "contents: write"))).toEqual(["t: permissions are not read-only"]);
    });

    it("rejects a removed lane command and a missing reporter", () => {
        const without = [...workflow.values()].map(value => value.replace("npm run test:e2e:transition", "echo skipped"));
        expect(missingCommand(without)).toEqual(["npm run test:e2e:transition"]);
        expect(missingReporter([["list"], ["html", {}]], ["list", "junit"])).toEqual(["junit"]);
    });
});
