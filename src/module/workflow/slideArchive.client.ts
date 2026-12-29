import type { allocateArchiveNames as allocateNames } from "@/module/tool/image/imageArchive.client";

interface SlideArchiveImage {
    readonly name: string;
    readonly blob: Blob;
}

const MAX_ARCHIVE_MEMBERS = 20;
const MAX_ARCHIVE_BYTES = 25 * 1024 * 1024;
export const SLIDE_ARCHIVE_FILENAME = "pdf-pages-for-slides.zip";

export type SlideArchiveResult =
    | { status: "ready"; blob: Blob }
    | { status: "unavailable" | "cancelled" | "failed" };

export function slideArchiveLimit(output: readonly SlideArchiveImage[]): string | null {
    if (output.length > MAX_ARCHIVE_MEMBERS) return "ZIP supports up to 20 slide images.";
    if (output.reduce((bytes, artifact) => bytes + artifact.blob.size, 0) > MAX_ARCHIVE_BYTES) {
        return "ZIP supports up to 25 MiB of slide images.";
    }
    return null;
}

function entriesInOutputOrder(output: readonly SlideArchiveImage[], allocateArchiveNames: typeof allocateNames) {
    const names = output.map(artifact => artifact.name.normalize("NFC"));
    const originals = new Set(names.map(name => name.toLowerCase()));
    const assigned = new Set<string>();
    return output.map((artifact, index) => {
        let name = names[index];
        if (assigned.has(name.toLowerCase()) || !allocateArchiveNames([name]).ok) {
            const dot = name.lastIndexOf(".");
            const stem = name.slice(0, dot);
            const extension = name.slice(dot);
            let positionalStem = `${stem}-${index + 1}`;
            // Allow room for the disambiguator even when the original name is near the ZIP name limit.
            if (!allocateArchiveNames([`${positionalStem}-${MAX_ARCHIVE_MEMBERS}${extension}`]).ok) {
                positionalStem = `slide-${index + 1}`;
            }
            name = positionalStem + extension;
            for (let conflict = 2; originals.has(name.toLowerCase()) || assigned.has(name.toLowerCase()); conflict += 1) {
                name = `${positionalStem}-${conflict}${extension}`;
            }
        }
        assigned.add(name.toLowerCase());
        return { name, blob: artifact.blob };
    });
}

export async function prepareSlideArchive(
    output: readonly SlideArchiveImage[],
    signal: AbortSignal,
): Promise<SlideArchiveResult> {
    if (signal.aborted) return { status: "cancelled" };
    if (slideArchiveLimit(output)) return { status: "unavailable" };

    if (output.some(({ name }) => /[\\/]/.test(name))) return { status: "failed" };
    const [{ allocateArchiveNames, packageImageArchive }, { readImageArchiveOutput }, { verifyImageOutput }] = await Promise.all([
        import("@/module/tool/image/imageArchive.client"),
        import("@/module/tool/image/imageArchiveReadback.client"),
        import("@/module/tool/image/imageOutputVerification.client"),
    ]);
    if (signal.aborted) return { status: "cancelled" };
    const entries = entriesInOutputOrder(output, allocateArchiveNames);
    const archive = await packageImageArchive(entries, signal);
    if (signal.aborted) return { status: "cancelled" };
    if (!archive.ok) return { status: archive.code === "resource-limit" ? "unavailable" : "failed" };
    if (archive.value.blob.size > MAX_ARCHIVE_BYTES) return { status: "unavailable" };
    const facts = archive.value.entries;
    if (facts.length !== entries.length || !entries.every(({ name, blob }, index) =>
        facts[index].name === name && facts[index].byteLength === blob.size)) return { status: "failed" };

    const verified = await verifyImageOutput({
        artifactId: "slide-zip",
        sourceId: "verified-slides",
        filename: SLIDE_ARCHIVE_FILENAME,
        blob: archive.value.blob,
        signal,
        losses: [],
        expected: { kind: "archive", format: "zip", entries: facts },
    }, readImageArchiveOutput);
    if (signal.aborted) return { status: "cancelled" };
    return verified.ok ? { status: "ready", blob: verified.value.blob } : { status: "failed" };
}
