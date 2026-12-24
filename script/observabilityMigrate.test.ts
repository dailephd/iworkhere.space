import { afterEach, expect, it, vi } from "vitest";
import { migrateObservability } from "./observabilityMigrate";

const { neonMock, query, transaction } = vi.hoisted(() => {
    const query = vi.fn((statement: string, parameter: unknown[]) => ({ statement, parameter }));
    const transaction = vi.fn().mockResolvedValue([]);
    return { query, transaction, neonMock: vi.fn(() => ({ query, transaction })) };
});
vi.mock("@neondatabase/serverless", () => ({ neon: neonMock }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("requires explicit configuration without connecting", async () => {
    vi.stubEnv("OBSERVABILITY_DATABASE_URL", undefined);
    await expect(migrateObservability()).rejects.toThrow("OBSERVABILITY_DATABASE_URL is required");
    expect(neonMock).not.toHaveBeenCalled();
});
it("applies all migrations in order under the maintenance lock in one transaction", async () => {
    vi.stubEnv("OBSERVABILITY_DATABASE_URL", "postgresql://fixture:fixture@example.invalid/db");
    await migrateObservability();
    expect(transaction).toHaveBeenCalledTimes(1);
    const batch: Array<{ statement: string; parameter: unknown[] }> = transaction.mock.calls[0][0];
    expect(batch[0].statement).toBe("SELECT pg_advisory_xact_lock(731804221)");
    expect(batch[1].statement).toContain("CREATE SCHEMA");
    const diagnostic = batch.findIndex(command => command.statement.includes("CREATE TABLE IF NOT EXISTS observability.error_diagnostic"));
    const health = batch.findIndex(command => command.statement.includes("CREATE TABLE IF NOT EXISTS observability.health_epoch"));
    const traffic = batch.findIndex(command => command.statement.includes("ADD COLUMN IF NOT EXISTS measurement_version"));
    expect(diagnostic).toBeGreaterThan(1);
    expect(health).toBeGreaterThan(diagnostic);
    expect(traffic).toBeGreaterThan(health);
    for (const command of batch) {
        // Neon HTTP rejects multiple top-level commands in one prepared query.
        expect(command.statement).not.toMatch(/;\s*\n(?:CREATE|INSERT|REVOKE|DO)\b/);
        expect((command.statement.match(/^REVOKE /gm) ?? []).length).toBeLessThanOrEqual(1);
    }
    expect(query.mock.calls.length).toBeGreaterThan(10);
    expect(query.mock.calls.every(call => call[1].length === 0)).toBe(true);
    expect(query.mock.calls.some(call => call[0].includes("CREATE OR REPLACE FUNCTION observability.maintain()") && call[0].includes("RETURN NEXT;"))).toBe(true);
    expect(query.mock.calls.map(call => call[0]).join("\n")).not.toMatch(/CREATE ROLE|GRANT CONNECT|CREATE TABLE public/);
});
it("withholds constructor/URL errors, including any secret carried by driver diagnostics", async () => {
    vi.stubEnv("OBSERVABILITY_DATABASE_URL", "fixture-secret-invalid-url");
    neonMock.mockImplementationOnce(() => { throw new Error("Invalid connection fixture-secret-invalid-url"); });
    const error = await migrateObservability().catch(error => error);
    expect(error.message).toContain("Observability migration failed");
    expect(error.message).not.toContain("fixture-secret-invalid-url");
});
it("withholds connection and schema errors", async () => {
    vi.stubEnv("OBSERVABILITY_DATABASE_URL", "postgresql://fixture:fixture@example.invalid/db");
    transaction.mockRejectedValueOnce(new Error("SQL raw connection diagnostics"));
    await expect(migrateObservability()).rejects.toThrow("Database diagnostics are withheld");
});
