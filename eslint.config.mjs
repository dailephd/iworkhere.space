import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    "dashboard/**",
    "reporting/**",
    // Disposable local tools/proofs are not application source.
    ".my-dev-kit/**",
    ".my-dev-kit-workflow/**",
    ".switchyard-dev/**",
    // Playwright HTML/trace reports contain generated third-party JavaScript.
    "test-report/e2e/**",
    // Unmodified pinned upstream runtimes are verified by checksums, not linted.
    "public/vendor/pdfjs/6.4.299/pdf.worker.mjs",
    "public/vendor/qpdf/12.4.2/qpdf.js",
    "public/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js",
    "public/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js",
    "public/vendor/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs",
    "public/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.mjs",
    "public/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.js",
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
