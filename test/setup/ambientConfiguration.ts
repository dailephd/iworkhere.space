/*
 * v0.6.1 M6 (DEF-27): the unit suite states its own configuration. Whatever a shell, a previous provider
 * lane or a hosting platform left in the parent environment, every test file starts without application
 * configuration; a test that needs a value sets it with vi.stubEnv.
 *
 * script/ambientConfiguration.test.ts fails when production source reads a variable these rules miss.
 * NODE_ENV is not listed: vitest.config.mts sets it to "test".
 */

export const AMBIENT_PREFIX: readonly string[] = [
    "CONTACT_", "E2E_", "IWORKHERE_", "NEXT_PUBLIC_", "OBSERVABILITY_", "RESEND_", "SUPPORT_", "VERCEL",
];

export const AMBIENT_NAME: readonly string[] = ["CRON_SECRET", "NEXT_RUNTIME"];

export function isAmbientConfiguration(name: string): boolean {
    if (name === "IWORKHERE_TEST_SCRATCH_ROOT") return false;
    return AMBIENT_NAME.includes(name) || AMBIENT_PREFIX.some(prefix => name.startsWith(prefix));
}

/** Removes application configuration from this process only; the operating system and the parent shell keep theirs. */
export function removeAmbientConfiguration(environment: Record<string, string | undefined>): void {
    for (const name of Object.keys(environment)) {
        if (isAmbientConfiguration(name)) delete environment[name];
    }
}
