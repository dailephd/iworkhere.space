import { spawnSync } from "node:child_process";

const APPLICATIONS = new Set(["public", "dashboard", "reporting"]);
const SHA = /^[a-f0-9]{40}$/;
const BRANCH = /^[A-Za-z0-9_][A-Za-z0-9._/-]{0,254}$/;
const BUILD = 1;

function isIrrelevant(application, file) {
    if (/[\x00-\x1f\x7f\\]/.test(file)) return false;

    // Public route, tool, workflow and metadata paths can change the shared
    // reporting identity. Allow only public presentation paths here.
    if (file.startsWith("src/component/") || file.startsWith("src/style/")) {
        return application !== "public";
    }

    // Reporting imports dashboard/src/lib directly. Keep that entire
    // subtree, including reportingIdentity.json, outside this UI-only rule.
    if (file.startsWith("dashboard/src/app/") || file.startsWith("dashboard/src/component/")) {
        return application !== "dashboard";
    }
    if (file.startsWith("reporting/src/")) {
        return application !== "reporting";
    }

    // Shared schema, build/config and policy files and unclassified paths
    // require a build. In particular, do not exclude docs or tests by suffix.
    return false;
}

function git(args) {
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
        if (key.toUpperCase().startsWith("GIT_")) delete env[key];
    }
    return spawnSync("git", ["--no-replace-objects", ...args], {
        env,
        timeout: 5_000,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
    });
}

function decide(application, env) {
    if (!APPLICATIONS.has(application) || env.VERCEL_ENV !== "preview") return BUILD;
    if (env.VERCEL_TARGET_ENV !== undefined && env.VERCEL_TARGET_ENV !== "preview") return BUILD;
    const { VERCEL_GIT_COMMIT_REF: ref, VERCEL_GIT_COMMIT_SHA: head, VERCEL_GIT_PREVIOUS_SHA: previous } = env;
    if (!ref || !BRANCH.test(ref) || ref.includes("..") || ref.endsWith("/")
        || ref === "master" || ref === "main" || ref === "preview/full" || ref.startsWith("preview/full/")) return BUILD;

    // Commit metadata can also be present on redeploys. Only an authenticated
    // trigger adapter may set this per invocation; never configure it globally.
    if (env.IWORKHERE_VERCEL_PREVIEW_INTENT !== "automatic-git-push") return BUILD;
    if (!SHA.test(head ?? "") || !SHA.test(previous ?? "") || head === previous) return BUILD;

    if (git(["check-ref-format", "refs/heads/" + ref]).status !== 0) return BUILD;
    const current = git(["rev-parse", "--verify", "HEAD^{commit}"]);
    if (current.status !== 0 || current.stdout.toString("ascii").trim() !== head) return BUILD;
    const base = git(["rev-parse", "--verify", previous + "^{commit}"]);
    if (base.status !== 0 || base.stdout.toString("ascii").trim() !== previous) return BUILD;
    if (git(["merge-base", "--is-ancestor", previous, head]).status !== 0) return BUILD;

    const changes = git(["diff", "--no-ext-diff", "--no-textconv", "--no-relative", "--no-renames", "--name-only", "-z", previous, head, "--"]);
    if (changes.status !== 0 || !changes.stdout.length || changes.stdout.at(-1) !== 0) return BUILD;
    const file = new TextDecoder("utf-8", { fatal: true }).decode(changes.stdout).slice(0, -1).split("\0");
    return file.every(path => path && isIrrelevant(application, path)) ? 0 : BUILD;
}

try {
    process.exitCode = decide(process.argv[2], process.env);
} catch {
    process.exitCode = BUILD;
}
