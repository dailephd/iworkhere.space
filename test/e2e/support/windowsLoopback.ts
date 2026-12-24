import { chromium } from "@playwright/test";

/*
 * v0.6.1 M6 (DEF-09): test-only Windows loopback mitigation for Chromium net::ERR_NO_BUFFER_SPACE
 * (WSAENOBUFS 10055 from TCP source-port randomization under loopback connection churn;
 * https://github.com/microsoft/playwright/issues/43545, fixed upstream in Playwright 1.65.0 by
 * https://github.com/microsoft/playwright/pull/43605, which adds the feature to its default list).
 *
 * Chromium honors only the last --disable-features switch, so appending one would silently replace every
 * feature Playwright disables itself. The global setup therefore reads the switch the installed Playwright
 * really passes and publishes one merged switch; nothing here copies Playwright's list.
 *
 * Applies only on Windows against a loopback application server. It changes no browser security setting,
 * no network boundary, no ordinary browser and no operating-system setting.
 * E2E_DISABLE_TCP_PORT_RANDOMIZATION_WIN=false runs the unmitigated browser for diagnosis.
 */

export const LOOPBACK_FEATURE = "TcpPortRandomizationWin";
export const MITIGATION_VARIABLE = "E2E_DISABLE_TCP_PORT_RANDOMIZATION_WIN";
/** The merged switch, published by the global setup to the workers' launch configuration. */
export const MERGED_SWITCH_VARIABLE = "E2E_CHROMIUM_DISABLE_FEATURES_SWITCH";
/** Chromium reports its own command line only with this switch; it is used for inspection browsers only. */
export const COMMAND_LINE_PROBE_SWITCH = "--enable-automation";

const SWITCH_PREFIX = "--disable-features=";
const LOOPBACK_HOST = ["127.0.0.1", "localhost", "[::1]"];

type VariableMap = Readonly<Record<string, string | undefined>>;

export function loopbackMitigationApplies(platform: NodeJS.Platform, baseURL: string, environment: VariableMap): boolean {
    const choice = environment[MITIGATION_VARIABLE];
    if (choice !== undefined && choice !== "" && choice !== "true" && choice !== "false") {
        throw new Error(`${MITIGATION_VARIABLE} must be "true", "false" or unset; received "${choice}".`);
    }
    return platform === "win32" && choice !== "false" && LOOPBACK_HOST.includes(new URL(baseURL).hostname);
}

/** The features Chromium actually disables for a command line: only the last switch counts. */
export function effectiveDisabledFeature(commandLine: readonly string[]): string[] {
    const last = commandLine.filter(value => value.startsWith(SWITCH_PREFIX)).at(-1);
    return last === undefined ? [] : last.slice(SWITCH_PREFIX.length).split(",").filter(Boolean);
}

/** One switch holding everything the command line already disables, plus the added feature. */
export function mergedDisableFeatureSwitch(commandLine: readonly string[], feature: string = LOOPBACK_FEATURE): string {
    const existing = effectiveDisabledFeature(commandLine);
    // Fail closed: without the existing list, adding a switch would replace it.
    if (existing.length === 0) throw new Error("The browser command line has no --disable-features switch to extend.");
    return `${SWITCH_PREFIX}${[...new Set([...existing, feature])].join(",")}`;
}

export async function readDefaultCommandLine(): Promise<string[]> {
    const browser = await chromium.launch({ headless: true, args: [COMMAND_LINE_PROBE_SWITCH] });
    try {
        const session = await browser.newBrowserCDPSession();
        const { arguments: commandLine } = await session.send("Browser.getBrowserCommandLine");
        return commandLine;
    } finally {
        await browser.close();
    }
}
