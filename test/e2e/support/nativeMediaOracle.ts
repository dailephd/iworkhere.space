import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

// Source revision of the publisher's n8.1.4-41-gffe6cbcbb3-20261216 binary.
const revision = "ffe6cbcbb34c2e352d18ca16b998e4887354a418";
const version = "n8.1.4-41-gffe6cbcbb3";
const archiveLength = 16_986_036;
const archiveSha256 = "e7e48a9eca97a6d4fc084e81a2e924716eae6d7f40117383bc11c3d0ca62d99b";
const runFile = promisify(execFile);
type OracleTool = "ffprobe" | "ffmpeg";

const publisherDigest = {
    linux: {
        ffmpeg: "a6324daa0850ecd5ca00e30d3e849bd8d73b4dc3d73364b922185e3c7ecb33b6",
        ffprobe: "53fdb721139fa9629e84ced136142ac39994032b558287d15a2ba84f243ff9a9",
    },
    win32: {
        ffmpeg: "6660022ad63bc392b90d31791e699669709bdff350300a9b10e8f74b8052d8de",
        ffprobe: "e0d72a75f411fca3da0cded0fca357227ebb5f02d353c6afe438d562196b5233",
    },
} as const;

const buildOptions = [
    "--disable-autodetect", "--disable-doc", "--disable-debug", "--disable-network", "--disable-x86asm", "--disable-everything",
    "--enable-ffmpeg", "--enable-ffprobe", "--enable-protocol=file,pipe", "--enable-demuxer=mov,mp3",
    "--enable-muxer=pcm_s16le", "--enable-decoder=aac,mp3float,h264", "--enable-encoder=pcm_s16le",
    "--enable-parser=aac,mpegaudio,h264", "--enable-filter=aresample,aformat,anull", "--enable-swresample", "--enable-avfilter",
    "--extra-version=iworkhere-oracle",
] as const;
const verified = new Map<OracleTool, Promise<string>>();
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

async function verifyOracle(tool: OracleTool, executable: string, reproduced: boolean): Promise<string> {
    let stdout: string;
    try {
        ({ stdout } = await runFile(executable, ["-version"], { timeout: 15_000, windowsHide: true }));
    } catch (error) {
        throw new Error(`Could not run the pinned ${tool} test oracle at ${executable}.`, { cause: error });
    }
    const identity = stdout.split(/\r?\n/, 1)[0].split(" ", 4);
    const expected = reproduced ? `${version}-iworkhere-oracle` : `${version}-20261216`;
    if (identity[0] !== tool || identity[1] !== "version" || identity[2] !== expected) {
        throw new Error(`Wrong ${tool} test oracle version at ${executable}. Expected ${expected}; received ${identity[2] ?? "unknown"}.`);
    }
    return executable;
}

async function prepareHostedOracle(): Promise<string> {
    if (process.platform !== "linux" || process.arch !== "x64") throw new Error("Oracle reproduction requires Linux x64.");
    const toolRoot = path.resolve(process.env.IWORKHERE_TEST_SCRATCH_ROOT ?? path.join(".my-dev-kit-workflow", "tmp"));
    await mkdir(toolRoot, { recursive: true });
    const directory = await mkdtemp(path.join(toolRoot, "v090-native-oracle-"));
    const archive = path.join(directory, "oracle-source.tar.gz");
    const response = await fetch(`https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/${revision}`, {
        signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok || !response.body) throw new Error(`FFmpeg test oracle source download returned HTTP ${response.status}.`);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > archiveLength) throw new Error("FFmpeg test oracle download exceeded its pinned length.");
            chunks.push(value);
        }
    } finally {
        await reader.cancel();
    }
    const bytes = Buffer.concat(chunks, length);
    if (length !== archiveLength || sha256(bytes) !== archiveSha256) {
        throw new Error("FFmpeg test oracle archive identity mismatch.");
    }
    await writeFile(archive, bytes);
    await runFile("tar", ["-xzf", archive, "-C", directory]);
    const source = path.join(directory, `FFmpeg-${revision}`);
    // FFmpeg's release build reads VERSION before attempting to infer it from the enclosing checkout.
    await writeFile(path.join(source, "VERSION"), version + "\n", { flag: "wx" });
    const output = path.join(directory, "build");
    await mkdir(output);
    const env = { ...process.env, TMPDIR: directory };
    await runFile(path.join(source, "configure"), [...buildOptions], { cwd: output, env });
    await runFile("make", ["-j2", "ffmpeg", "ffprobe"], { cwd: output, env, maxBuffer: 4 * 1024 * 1024 });
    const digests: Partial<Record<OracleTool, string>> = {};
    for (const tool of ["ffmpeg", "ffprobe"] as const) {
        const executable = await verifyOracle(tool, path.join(output, tool), true);
        digests[tool] = sha256(await readFile(executable));
    }
    await writeFile(path.join(output, "oracle-identity.json"), JSON.stringify({ revision, digests }) + "\n", { flag: "wx" });
    return output;
}

async function resolveOracle(tool: OracleTool): Promise<string> {
    const directory = process.env.B3_D_ORACLE_DIRECTORY;
    const configured = tool === "ffprobe" ? process.env.B3_D_FFPROBE : process.env.B3_D_FFMPEG;
    const executable = directory ? path.join(directory, tool) : configured;
    if (!executable || !path.isAbsolute(executable)) {
        throw new Error(`Supply the prepared oracle directory or an absolute path to the pinned ${tool} publisher executable.`);
    }
    let expected: string | undefined;
    if (directory) {
        const identity: { revision?: string; digests?: Partial<Record<OracleTool, string>> } =
            JSON.parse(await readFile(path.join(directory, "oracle-identity.json"), "utf8"));
        if (identity.revision === revision) expected = identity.digests?.[tool];
    } else if (process.arch === "x64" && (process.platform === "linux" || process.platform === "win32")) {
        expected = publisherDigest[process.platform][tool];
    }
    if (!expected || sha256(await readFile(executable)) !== expected) {
        throw new Error(`Pinned ${tool} test oracle executable identity mismatch at ${executable}.`);
    }
    return verifyOracle(tool, executable, Boolean(directory));
}

export function nativeMediaOracle(tool: OracleTool): Promise<string> {
    const previous = verified.get(tool);
    if (previous) return previous;
    const checked = resolveOracle(tool);
    verified.set(tool, checked);
    return checked;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/nativeMediaOracle.ts") && process.argv[2] === "--prepare") {
    void prepareHostedOracle().then(async directory => {
        if (process.env.GITHUB_ENV) await appendFile(process.env.GITHUB_ENV, `B3_D_ORACLE_DIRECTORY=${directory}\n`);
        process.stdout.write(`Verified FFmpeg ${version} test oracle from source ${revision} at ${directory}\n`);
    }).catch((error: unknown) => {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exitCode = 1;
    });
}
