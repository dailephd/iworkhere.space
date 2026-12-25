import { defineConfig } from "vitest/config"
import path from "path"
import crypto from "crypto"

const runId = process.env.VITEST_RUN_ID ?? `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(4).toString("hex")}`
const reportDir = path.resolve(__dirname, "test-report", runId)

// DEF-27: an inherited NODE_ENV=production would load React's production build, which cannot run component tests.
// This changes this Vitest process only.
Object.assign(process.env, { NODE_ENV: "test" })

export default defineConfig({
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "src"),
            "server-only": path.resolve(__dirname, "node_modules/next/dist/compiled/server-only/empty.js"),
        },
    },
    test: {
        environment: "node",
        // Application configuration never comes from the parent shell.
        setupFiles: [path.resolve(__dirname, "test/setup/hermeticEnvironment.ts")],
        include: ["src/**/*.test.{ts,tsx}", "script/**/*.test.ts"],
        reporters: ["default", "json", "junit"],
        outputFile: {
            json: path.join(reportDir, "results.json"),
            junit: path.join(reportDir, "results.xml"),
        },
    },
})
