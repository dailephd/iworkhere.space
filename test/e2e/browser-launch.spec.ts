import { chromium } from "@playwright/test";
import { test, expect } from "./support/fixture";
import {
    COMMAND_LINE_PROBE_SWITCH, LOOPBACK_FEATURE, effectiveDisabledFeature, loopbackMitigationApplies, readDefaultCommandLine,
} from "./support/windowsLoopback";

/*
 * v0.6.1 M6 (DEF-09): what the configured Chromium really disables. Runs in every lane and on every
 * platform: the Windows loopback mitigation adds exactly one feature, and elsewhere nothing changes.
 */
test("the configured launch keeps every Playwright default disabled feature", async ({ baseURL }, testInfo) => {
    const defaults = effectiveDisabledFeature(await readDefaultCommandLine());
    expect(defaults.length).toBeGreaterThan(0);
    const configured = testInfo.project.use.launchOptions?.args ?? [];
    // chromium.launch inside a test still receives the configured launch options (including the deny proxy).
    const browser = await chromium.launch({ args: [...configured, COMMAND_LINE_PROBE_SWITCH] });
    try {
        const session = await browser.newBrowserCDPSession();
        const { arguments: commandLine } = await session.send("Browser.getBrowserCommandLine");
        const effective = effectiveDisabledFeature(commandLine);
        expect(defaults.filter(feature => !effective.includes(feature)), "no default disabled feature is replaced").toEqual([]);
        const added = effective.filter(feature => !defaults.includes(feature));
        const mitigated = loopbackMitigationApplies(process.platform, baseURL!, process.env);
        expect(added).toEqual(mitigated && !defaults.includes(LOOPBACK_FEATURE) ? [LOOPBACK_FEATURE] : []);
    } finally {
        await browser.close();
    }
});
