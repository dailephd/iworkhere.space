import { removeAmbientConfiguration } from "./ambientConfiguration";

// Vitest setup file: runs before each test file, in that file's worker.
removeAmbientConfiguration(process.env);
