import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import playwrightConfig from "../playwright.config";
import vitestConfig from "../vitest.config.mjs";
import ts from "typescript";
import { getAllTool } from "../src/module/tool/metadata";
import { OPERATION_JOURNEY, OTHER_LANE, REQUIRED_HOSTED_COMMAND, SKIP_OWNER, SPEC_OUTSIDE_ORDINARY, TOOL_JOURNEY } from "../test/acceptance/ownership";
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
    return getAllTool().flatMap(({ slug }) => {
        const owner = journey[slug];
        if (!owner) return [`${slug}: no browser journey owner`];
        const source = specSource.get(owner);
        if (!source) return [`${slug}: owner ${owner} does not exist`];
        if (SPEC_OUTSIDE_ORDINARY[owner]) return [`${slug}: owner ${owner} is outside the ordinary suite`];
        return source.includes(`"${slug}"`) || source.includes(`/tool/${slug}`) ? [] : [`${slug}: ${owner} never refers to it`];
    });
}

function hasBrowserCase(source: string, title: string): boolean {
    const file = ts.createSourceFile("journey.spec.ts", source, ts.ScriptTarget.Latest, true);
    function titleContains(node: ts.Expression): boolean {
        if (ts.isStringLiteralLike(node)) return node.text === title;
        if (ts.isTemplateExpression(node)) {
            return node.templateSpans.some(span => span.literal.text === title);
        }
        return ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
            && (titleContains(node.left) || titleContains(node.right));
    }
    function visit(node: ts.Node): boolean {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "test") {
            const [caseTitle, body] = node.arguments;
            if (caseTitle && body && (ts.isArrowFunction(body) || ts.isFunctionExpression(body)) && titleContains(caseTitle)) {
                return true;
            }
        }
        return ts.forEachChild(node, child => visit(child) || undefined) ?? false;
    }
    return visit(file);
}

function operationJourneyViolation(
    journey: typeof OPERATION_JOURNEY,
    sources: ReadonlyMap<string, string> = specSource,
): string[] {
    return getAllTool().flatMap(tool => {
        const owner = TOOL_JOURNEY[tool.slug];
        const source = owner && !SPEC_OUTSIDE_ORDINARY[owner] ? sources.get(owner) : undefined;
        return tool.publicOperations.flatMap(({ id }) => {
            const title = journey[tool.slug]?.[id];
            return source && title && hasBrowserCase(source, title) ? [] : [`${tool.slug}/${id}: no operation browser case`];
        });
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
    // The container command receives an explicit argument only on the private path.
    const containerCommand = 'npm run test:container "${candidate[@]}"';
    if (line.includes(containerCommand)) line.push("npm run test:container");
    return REQUIRED_HOSTED_COMMAND.filter(command => !line.includes(command));
}

function reporterName(reporter: unknown): string[] {
    return (reporter as ReadonlyArray<string | readonly [string, unknown?]>).map(value => typeof value === "string" ? value : value[0]);
}
const missingReporter = (reporter: unknown, required: readonly string[]) => required.filter(name => !reporterName(reporter).includes(name));

describe("observability database image acquisition", () => {
    const source = workflow.get("observability-db.yaml")!;
    const primary = /^          OBSERVABILITY_POSTGRES_IMAGE: (.+)$/m.exec(source)?.[1];
    const mirror = /^          ECR_POSTGRES_FALLBACK_IMAGE: (.+)$/m.exec(source)?.[1];
    const run = /name: Observability database validation[\s\S]*?\n        run: \|\n((?: {10}.*\n)+)/.exec(source)?.[1];
    const digest = "sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3";

    it("pins both registries to the admitted image digest", () => {
        expect(primary).toBe(`postgres:17@${digest}`);
        expect(mirror).toBe(`public.ecr.aws/docker/library/postgres@${digest}`);
        expect(run).toBeDefined();
    });

    it.each([
        ["primary", 0, ["pull primary", "inspect primary", "suite primary"]],
        ["missing-local", 0, ["pull primary", "inspect primary", "suite primary"]],
        ["throttled", 0, ["pull primary", "pull mirror", "inspect mirror", "suite mirror"]],
        ["mirror-failure", 42, ["pull primary", "pull mirror"]],
        ["primary-failure", 41, ["pull primary"]],
        ["inspect-failure", 43, ["pull primary", "inspect primary"]],
        ["database-failure", 44, ["pull primary", "inspect primary", "suite primary"]],
    ] as const)("executes the workflow shell for %s", (scenario, status, calls) => {
        expect(run).toBeDefined();
        const bash = process.platform === "win32"
            ? path.resolve(execFileSync("git", ["--exec-path"], { encoding: "utf8", windowsHide: true }).trim(), "../../../bin/bash.exe")
            : "bash";
        const fixtures = `
exec 3>&1
available=primary
if [[ "$CI_DB_SCENARIO" == missing-local ]]; then available=; fi
docker() {
    case "$1" in
        pull)
            printf 'pull %s\\n' "$2" >&3
            if [[ "$2" == primary ]]; then
                case "$CI_DB_SCENARIO" in
                    throttled|mirror-failure) echo '429 Too Many Requests' >&2; return 40 ;;
                    primary-failure) echo 'manifest unavailable' >&2; return 41 ;;
                esac
            elif [[ "$CI_DB_SCENARIO" == mirror-failure ]]; then
                return 42
            fi
            : > "$CI_DB_MARKER"
            ;;
        image)
            [[ "$2" == inspect ]] || return 91
            printf 'inspect %s\\n' "$3" >&3
            if [[ "$CI_DB_SCENARIO" == inspect-failure ]]; then return 43; fi
            [[ -f "$CI_DB_MARKER" || "$available" == "$3" ]]
            ;;
        *) return 92 ;;
    esac
}
npm() {
    [[ "$*" == 'run test:observability-db' ]] || return 93
    bash -c 'printf "suite %s\\n" "$OBSERVABILITY_POSTGRES_IMAGE"' >&3
    if [[ "$CI_DB_SCENARIO" == database-failure ]]; then
        echo 'synthetic SQL failure: 429 Too Many Requests' >&2
        return 44
    fi
}
`;
        const result = spawnSync(bash, ["--noprofile", "--norc"], {
            input: `CI_DB_MARKER=$(mktemp)\nrm "$CI_DB_MARKER"\ntrap 'rm -f "$CI_DB_MARKER"' EXIT\n${fixtures}\n${run}`,
            encoding: "utf8",
            env: { ...process.env, OBSERVABILITY_POSTGRES_IMAGE: "primary", ECR_POSTGRES_FALLBACK_IMAGE: "mirror", CI_DB_SCENARIO: scenario },
            timeout: 10_000,
            windowsHide: true,
        });
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(status);
        expect(result.stdout.split(/\r?\n/).filter(line => /^(pull|inspect|suite) /.test(line))).toEqual(calls);
    });
});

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

describe("operation browser ownership", () => {
    it("gives every public operation a browser case", () => {
        expect(operationJourneyViolation(OPERATION_JOURNEY)).toEqual([]);
    });

    it("rejects an omitted operation and a spec that only mentions the tool and case", () => {
        expect(operationJourneyViolation({ ...OPERATION_JOURNEY, "heic-converter": { single: OPERATION_JOURNEY["heic-converter"].single } }))
            .toContain("heic-converter/batch: no operation browser case");
        const sources = new Map(specSource);
        sources.set("heic-converter", 'const slug = "heic-converter"; // ' + OPERATION_JOURNEY["heic-converter"].batch);
        expect(operationJourneyViolation(OPERATION_JOURNEY, sources)).toContain("heic-converter/batch: no operation browser case");
    });
});

describe("hosted workflow contract", () => {
    it("pins every action, keeps permissions read-only and uploads uniquely named evidence even on failure", () => {
        expect([...workflow].flatMap(([name, source]) => workflowViolation(name, source))).toEqual([]);
    });

    it("runs every required verification command", () => {
        expect(missingCommand([...workflow.values()])).toEqual([]);
    });

    it("keeps candidate builds off the production build path and validation refs off Vercel", () => {
        const build = workflow.get("build.yaml")!;
        expect(build).toMatch(/github.ref != 'refs\/heads\/master'\n +run: npm run build:private-candidate -- \./);
        expect(build).toMatch(/github.ref == 'refs\/heads\/master'\n +run: npm run build\n/);
        for (const file of ["vercel.json", "dashboard/vercel.json", "reporting/vercel.json"]) {
            const config = JSON.parse(readFileSync(file, "utf8"));
            expect(config.git.deploymentEnabled["validation/**"]).toBe(false);
        }
    });

    it("qualifies the telemetry browser build with isolated transport flags", () => {
        const telemetry = readFileSync("playwright.telemetry.config.ts", "utf8");
        expect(telemetry).toContain('command: "npm run build:private-candidate -- . --browser-lane && npm run start -- --hostname 127.0.0.1 --port 3100"');
        expect(telemetry).toContain('NEXT_PUBLIC_OBSERVABILITY_ENABLED: "true"');
        expect(telemetry).toContain('NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED: "false"');
        expect(telemetry).toContain('NEXT_PUBLIC_ADSENSE_ENABLED: "false"');
        expect(telemetry).toContain('OBSERVABILITY_PERSISTENCE_ENABLED: "false"');
        expect(telemetry).toContain('OBSERVABILITY_DATABASE_URL: ""');
    });

    it("runs every publication lane", () => {
        const e2e = workflow.get("e2e.yaml")!;
        const matrix = /lane: \[([^\]]+)\]/.exec(e2e)![1].split(",").map(value => value.trim());
        expect([...matrix, "support-only"].sort()).toEqual(E2E_LANE.map(lane => lane.name).sort());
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
