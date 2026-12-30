declare module "omggif" {
    interface GifFrameInfo {
        x: number;
        y: number;
        width: number;
        height: number;
        palette_size: number;
        transparent_index: number | null;
        interlaced: boolean;
    }

    export class GifReader {
        constructor(bytes: Uint8Array);
        readonly width: number;
        readonly height: number;
        numFrames(): number;
        loopCount(): number | null;
        frameInfo(ordinal: number): GifFrameInfo;
        decodeAndBlitFrameRGBA(ordinal: number, pixels: Uint8ClampedArray): void;
    }
}
