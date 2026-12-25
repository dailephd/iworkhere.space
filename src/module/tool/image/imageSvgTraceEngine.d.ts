declare module "imagetracerjs" {
    interface TraceOptions {
        ltres: number; qtres: number; pathomit: number; rightangleenhance: boolean;
        colorsampling: number; numberofcolors: number; mincolorratio: number; colorquantcycles: number;
        layering: number; strokewidth: number; linefilter: boolean; scale: number; roundcoords: number;
        viewbox: boolean; desc: boolean; lcpr: number; qcpr: number; blurradius: number; blurdelta: number;
        corsenabled: boolean;
    }
    const tracer: { imagedataToSVG(image: ImageData, options: TraceOptions): string };
    export default tracer;
}
