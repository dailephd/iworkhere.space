import { heicQuality, type HeicConverterTarget, type HeicPhotoOptions, type HeicPhotoTarget } from "./heicConverter";
import { HeicProcessingError, requireHeicBlob } from "./heicConverter.workerType";

// Worker-local output composition; also used for the presentation-only PNG preview.
export async function encodeHeicBitmap(bitmap: ImageBitmap, width: number, height: number, target: HeicConverterTarget, quality?: number): Promise<Blob> {
    return encode(bitmap, width, height, target, heicQuality(target, quality));
}

export async function encodeHeicPhotoBitmap(bitmap: ImageBitmap, width: number, height: number, options: HeicPhotoOptions): Promise<Blob> {
    return encode(bitmap, width, height, options.target, options.target === "png" ? undefined : options.quality / 100, true);
}

async function encode(bitmap: ImageBitmap, width: number, height: number, target: HeicPhotoTarget, fraction?: number, release = false): Promise<Blob> {
    if (typeof OffscreenCanvas === "undefined") throw new HeicProcessingError("canvas-unavailable");
    let canvas: OffscreenCanvas | undefined;
    try {
        let context: OffscreenCanvasRenderingContext2D | null;
        try {
            canvas = new OffscreenCanvas(width, height);
            context = canvas.getContext("2d");
        } catch { throw new HeicProcessingError("canvas-unavailable"); }
        if (!context || (release && (canvas.width !== width || canvas.height !== height))) throw new HeicProcessingError("canvas-unavailable");
        if (target === "jpeg") {
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, width, height);
        }
        context.drawImage(bitmap, 0, 0, width, height);
        const mime = `image/${target}`;
        try {
            const blob = await canvas.convertToBlob(fraction === undefined ? { type: mime } : { type: mime, quality: fraction });
            requireHeicBlob(blob, mime);
            return blob;
        } catch { throw new HeicProcessingError("encode-failed"); }
    } finally {
        if (release && canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }
    }
}
