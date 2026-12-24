import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import type { BuildOptions, Metafile } from "esbuild";
import ts from "typescript";

const entry = "src/module/tool/image/backgroundRemoval.worker.ts";
const output = "public/vendor/background-removal-worker/0.11.0/worker.mjs";
const workerSources: readonly string[] = [
    entry,
    "src/module/tool/image/backgroundRemoval.ts",
    "src/module/tool/image/backgroundRemoval.workerType.ts",
    "src/module/tool/image/imageFile.ts",
];
const configuration = {
    entryPoints: [entry],
    outfile: output,
    tsconfig: "tsconfig.json",
    bundle: true,
    platform: "browser",
    format: "esm",
    target: ["chrome111", "edge111", "firefox111", "safari16.4"],
    splitting: false,
    write: false,
    metafile: true,
    logLevel: "silent",
} satisfies BuildOptions;

interface FileIdentity {
    path: string;
    bytes: number;
    sha256: string;
}

export interface BackgroundRemovalWorkerReceipt {
    entry: FileIdentity;
    inputs: (FileIdentity & { bytesInOutput: number })[];
    compiler: { tsxVersion: string; esbuildVersion: string; esbuildManifest: string };
    configuration: typeof configuration;
    tsconfig: FileIdentity;
    output: FileIdentity;
}

function identity(filename: string, bytes: Uint8Array): FileIdentity {
    return { path: filename, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function loadCompiler(root: string) {
    const projectRequire = createRequire(path.join(root, "package.json"));
    const tsxManifest = projectRequire.resolve("tsx/package.json");
    const tsxRequire = createRequire(tsxManifest);
    const esbuildManifest = tsxRequire.resolve("esbuild/package.json");
    const relativePackage = (filename: string) => path.relative(root, path.dirname(filename)).split(path.sep).join("/");
    const tsxPath = relativePackage(tsxManifest);
    const esbuildPath = relativePackage(esbuildManifest);
    const lock: { packages: Record<string, { version: string; dependencies?: Record<string, string> }> } =
        projectRequire("./package-lock.json");
    const tsxPackage = projectRequire(tsxManifest);
    const esbuildPackage = tsxRequire(esbuildManifest);
    if (!tsxPath.startsWith("node_modules/") || !esbuildPath.startsWith("node_modules/") ||
        tsxPackage.version !== "4.21.0" || esbuildPackage.version !== "0.27.2" ||
        lock.packages[tsxPath]?.version !== tsxPackage.version ||
        lock.packages[tsxPath]?.dependencies?.esbuild !== tsxPackage.dependencies?.esbuild ||
        tsxPackage.dependencies?.esbuild !== "~0.27.0" || lock.packages[esbuildPath]?.version !== esbuildPackage.version) {
        throw new Error("Background removal preparation requires the project-local locked tsx 4.21.0 / esbuild 0.27.2 dependency.");
    }
    const esbuild: typeof import("esbuild") = tsxRequire("esbuild");
    if (esbuild.version !== esbuildPackage.version) throw new Error("Background removal worker compiler version mismatch.");
    return { esbuild, compiler: { tsxVersion: tsxPackage.version, esbuildVersion: esbuild.version,
        esbuildManifest: `${esbuildPath}/package.json` } };
}

function validateClosure(metafile: Metafile) {
    const bundled = metafile.outputs[output];
    const inputs = Object.keys(metafile.inputs);
    if (Object.keys(metafile.outputs).length !== 1 || bundled?.entryPoint !== entry || bundled.imports.length !== 0 ||
        inputs.length !== workerSources.length || !workerSources.every(source => inputs.includes(source) && bundled.inputs[source]) ||
        inputs.some(source => metafile.inputs[source].imports.some(item => item.external || !workerSources.includes(item.path)))) {
        throw new Error("Unexpected background removal worker dependency closure.");
    }
    return bundled;
}

function validateModule(text: string) {
    const source = ts.createSourceFile(output, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    let imports = 0;
    let runtimeCalls = 0;
    let hasAdmittedRuntimeBase = false;
    function visit(node: ts.Node) {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "ORT_BASE") {
            hasAdmittedRuntimeBase = !!node.initializer && ts.isStringLiteral(node.initializer) &&
                node.initializer.text === "/vendor/npm/onnxruntime-web@1.31.1/dist/";
        }
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            const [argument] = node.arguments;
            const callback = node.parent.parent;
            if (node.arguments.length !== 1 || !ts.isIdentifier(argument) || argument.text !== "url" ||
                !ts.isArrowFunction(callback) || !ts.isPropertyAssignment(callback.parent) ||
                !ts.isIdentifier(callback.parent.name) || callback.parent.name.text !== "importOrt") {
                throw new Error("Unexpected dynamic import in background removal worker.");
            }
            imports++;
        }
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "importOrt") {
            const [address] = node.arguments;
            const filename = address && ts.isCallExpression(address) ? address.arguments[0] : undefined;
            if (!address || !ts.isCallExpression(address) || !ts.isIdentifier(address.expression) || address.expression.text !== "absolute" ||
                !filename || !ts.isBinaryExpression(filename) || filename.operatorToken.kind !== ts.SyntaxKind.PlusToken ||
                !ts.isIdentifier(filename.left) || filename.left.text !== "ORT_BASE" ||
                !ts.isStringLiteral(filename.right) || filename.right.text !== "ort.wasm.min.mjs") {
                throw new Error("Unexpected ONNX Runtime path in background removal worker.");
            }
            runtimeCalls++;
        }
        if (ts.isIdentifier(node) && ["importScripts", "eval", "Function", "Worker", "SharedWorker"].includes(node.text)) {
            throw new Error("Unexpected execution primitive in background removal worker.");
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
    if (imports !== 1 || runtimeCalls !== 1 || !hasAdmittedRuntimeBase || !ts.isExternalModule(source)) {
        throw new Error("Background removal worker must retain its admitted native ONNX import in an ES module.");
    }
}

async function placeWorker(root: string, bytes: Uint8Array) {
    let directory = root;
    for (const segment of path.posix.dirname(output).split("/")) {
        directory = path.join(directory, segment);
        await mkdir(directory, { recursive: true });
        if (await realpath(directory) !== directory) {
            throw new Error("Background removal worker output directory is redirected.");
        }
    }
    const temporaryDirectory = await mkdtemp(path.join(directory, ".prepare-"));
    const temporaryFile = path.join(temporaryDirectory, "worker.mjs");
    try {
        await writeFile(temporaryFile, bytes, { flag: "wx" });
        await rename(temporaryFile, path.join(root, output));
    } finally {
        await unlink(temporaryFile).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
        });
        await rmdir(temporaryDirectory);
    }
}

export async function prepareBackgroundRemovalWorker(projectRoot: string): Promise<BackgroundRemovalWorkerReceipt> {
    const root = await realpath(projectRoot);
    const { esbuild, compiler } = loadCompiler(root);
    const result = await esbuild.build({ absWorkingDir: root, ...configuration });
    const bundle = validateClosure(result.metafile);
    const [file] = result.outputFiles;
    if (result.outputFiles.length !== 1 || path.relative(root, file.path) !== path.normalize(output) ||
        bundle.bytes !== file.contents.byteLength) {
        throw new Error("Unexpected background removal worker compiler output.");
    }
    validateModule(file.text);
    const sourceIdentities = await Promise.all(workerSources.map(async filename =>
        identity(filename, await readFile(path.join(root, filename)))));
    const inputs = sourceIdentities.map(source => ({ ...source, bytesInOutput: bundle.inputs[source.path].bytesInOutput }));
    const tsconfig = identity(configuration.tsconfig, await readFile(path.join(root, configuration.tsconfig)));
    const artifact = identity(output, file.contents);
    await placeWorker(root, file.contents);
    return { entry: sourceIdentities[0], inputs, compiler, configuration, tsconfig, output: artifact };
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/script/prepareBackgroundRemovalWorker.ts")) {
    void prepareBackgroundRemovalWorker(process.cwd()).then(receipt => {
        process.stdout.write(`${JSON.stringify(receipt)}\n`);
    }).catch((error: Error) => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
}
