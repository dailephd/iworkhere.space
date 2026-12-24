import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { neon } from "@neondatabase/serverless";

export async function migrateObservability(): Promise<void> {
    const url = process.env.OBSERVABILITY_DATABASE_URL;
    if (!url) throw new Error("OBSERVABILITY_DATABASE_URL is required; migration was not run.");
    const directory = new URL("../database/observability/", import.meta.url);
    const migration = readdirSync(directory).filter(name => /^\d{3}-[a-z0-9-]+\.sql$/.test(name)).sort();
    if (migration.length === 0) throw new Error("No observability migrations found.");
    try {
        const statements = migration.flatMap((name, index) => {
            if (index > 0 && name.slice(0, 3) === migration[index - 1].slice(0, 3)) {
                throw new Error("Duplicate migration number");
            }
            const source = readFileSync(new URL(name, directory), "utf8");
            const batch = source.split("-- statement-break").filter(statement => statement.trim());
            if (source.includes("\u0000") || !batch.length) throw new Error("Invalid migration file");
            return batch;
        });
        const sql = neon(url, { fetchOptions: { signal: AbortSignal.timeout(30_000) } });
        await sql.transaction([
            sql.query("SELECT pg_advisory_xact_lock(731804221)", []),
            ...statements.map(statement => sql.query(statement, [])),
        ]);
    } catch {
        throw new Error("Observability migration failed: check database connectivity and schema-owner privileges. Database diagnostics are withheld.");
    }
    process.stdout.write("Observability schema migration completed.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    migrateObservability().catch(error => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
}
