import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const release = "autobuild-2026-12-16-12-43";
const build = "ffmpeg-n8.1.4-41-gffe6cbcbb3-linux64-gpl-8.1";
const archiveLength = 62_410_948;
const archiveSha256 = "cf32b67a10069a2dd5f69a99248d871beb282b13c9d51c18244b0c06b88cb584";
const runFile = promisify(execFile);

let hostedDirectory: Promise<string> | undefined;

async function prepareHostedOracle(): Promise<string> {
    const toolRoot = path.resolve(".my-dev-kit-workflow", "tmp");
    await mkdir(toolRoot, { recursive: true });
    const directory = await mkdtemp(path.join(toolRoot, "v090-native-oracle-"));
    const archive = path.join(directory, "oracle.tar.xz");
    const response = await fetch(`https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/${release}/${build}.tar.xz`, {
        signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok || !response.body) throw new Error(`FFmpeg test oracle download returned HTTP ${response.status}.`);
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
    if (length !== archiveLength || createHash("sha256").update(bytes).digest("hex") !== archiveSha256) {
        throw new Error("FFmpeg test oracle archive identity mismatch.");
    }
    await writeFile(archive, bytes);
    await runFile("tar", [
        "-xJf", archive, "-C", directory, "--strip-components=2",
        `${build}/bin/ffmpeg`, `${build}/bin/ffprobe`,
    ], { timeout: 30_000 });
    return directory;
}

export async function nativeMediaOracle(tool: "ffprobe" | "ffmpeg"): Promise<string> {
    const configured = tool === "ffprobe" ? process.env.B3_D_FFPROBE : process.env.B3_D_FFMPEG;
    if (configured) return configured;
    if (process.env.GITHUB_ACTIONS !== "true" || process.platform !== "linux" || process.arch !== "x64") return tool;
    hostedDirectory ??= prepareHostedOracle();
    return path.join(await hostedDirectory, tool);
}
