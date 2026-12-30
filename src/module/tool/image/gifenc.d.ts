declare module "gifenc" {
    interface GifStream {
        writeByte(value: number): void;
        writeBytes(value: ArrayLike<number>, offset?: number, length?: number): void;
        writeBytesView(value: Uint8Array, offset?: number, length?: number): void;
    }

    interface GifEncoder {
        stream: GifStream;
        buffer: ArrayBuffer;
        bytes(): Uint8Array<ArrayBuffer>;
        bytesView(): Uint8Array<ArrayBuffer>;
        finish(): void;
        writeFrame(index: Uint8Array, width: number, height: number, options: {
            palette: number[][]; delay: number; transparent: boolean; transparentIndex: number; dispose: number;
        }): void;
    }

    export function GIFEncoder(options: { auto: boolean; initialCapacity: number }): GifEncoder;
    export function quantize(rgba: Uint8Array, colors: number, options: { format: "rgb565" }): number[][];
    export function applyPalette(rgba: Uint8Array, palette: number[][], format: "rgb565"): Uint8Array;
}
