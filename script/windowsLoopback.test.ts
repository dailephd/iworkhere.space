import { describe, expect, it } from "vitest";
import {
    LOOPBACK_FEATURE, MITIGATION_VARIABLE, effectiveDisabledFeature, loopbackMitigationApplies, mergedDisableFeatureSwitch,
} from "../test/e2e/support/windowsLoopback";

// Shaped like the installed browser's command line; the real list is read at run time, never copied.
const commandLine = ["--headless", "--disable-features=FirstDefault,SecondDefault", "--enable-features=Other"];
const loopback = "http://127.0.0.1:3100";

describe("Windows loopback mitigation (DEF-09)", () => {
    it("applies by default only on Windows against a loopback server", () => {
        expect(loopbackMitigationApplies("win32", loopback, {})).toBe(true);
        expect(loopbackMitigationApplies("win32", "http://localhost:3100", { [MITIGATION_VARIABLE]: "true" })).toBe(true);
        expect(loopbackMitigationApplies("win32", "http://[::1]:3100", {})).toBe(true);
        expect(loopbackMitigationApplies("linux", loopback, {})).toBe(false);
        expect(loopbackMitigationApplies("darwin", loopback, {})).toBe(false);
        expect(loopbackMitigationApplies("win32", "https://iworkhere.space", {})).toBe(false);
    });

    it("keeps an explicit diagnostic override and rejects an unclear one", () => {
        expect(loopbackMitigationApplies("win32", loopback, { [MITIGATION_VARIABLE]: "false" })).toBe(false);
        expect(() => loopbackMitigationApplies("win32", loopback, { [MITIGATION_VARIABLE]: "0" })).toThrow(MITIGATION_VARIABLE);
    });

    it("adds one feature to the existing list instead of replacing it", () => {
        const merged = mergedDisableFeatureSwitch(commandLine);
        expect(effectiveDisabledFeature([...commandLine, merged])).toEqual(["FirstDefault", "SecondDefault", LOOPBACK_FEATURE]);
        expect(mergedDisableFeatureSwitch([...commandLine, merged])).toBe(merged);
    });

    it("detects that appending the feature alone drops every default (negative control)", () => {
        const appended = [...commandLine, `--disable-features=${LOOPBACK_FEATURE}`];
        const effective = effectiveDisabledFeature(appended);
        expect(effective).toEqual([LOOPBACK_FEATURE]);
        expect(effectiveDisabledFeature(commandLine).filter(feature => !effective.includes(feature))).toEqual(["FirstDefault", "SecondDefault"]);
    });

    it("refuses to write a switch when there is no existing list to preserve", () => {
        expect(() => mergedDisableFeatureSwitch(["--headless"])).toThrow(/no --disable-features/);
    });
});
