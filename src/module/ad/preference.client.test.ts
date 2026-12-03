import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADVERTISING_PREFERENCE_KEY as KEY, readAdvertisingPreference, subscribeAdvertisingPreference, writeAdvertisingPreference } from "./preference.client";

const store = new Map<string, string>();
let failWrite = false;
const listener = new Map<string, () => void>();

beforeEach(() => {
    store.clear();
    listener.clear();
    failWrite = false;
    vi.stubGlobal("window", {
        addEventListener: (type: string, handler: () => void) => listener.set(type, handler),
        removeEventListener: (type: string) => listener.delete(type),
    });
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { if (failWrite) throw new Error("quota"); store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
    });
});
afterEach(() => vi.unstubAllGlobals());

describe("advertising preference", () => {
    it("starts without a decision and persists only a version and a choice", () => {
        expect(readAdvertisingPreference()).toBe("unset");
        writeAdvertisingPreference("allow");
        expect(readAdvertisingPreference()).toBe("allow");
        expect(JSON.parse(store.get(KEY)!)).toEqual({ version: 1, choice: "allow" });
        writeAdvertisingPreference("decline");
        expect(readAdvertisingPreference()).toBe("decline");
    });

    it.each(["null", "true", '"allow"', "{", '{"choice":"allow"}', '{"version":0,"choice":"allow"}', '{"version":1,"choice":"yes"}'])(
        "treats the stored value %s as no decision",
        (value) => {
            store.set(KEY, value);
            expect(readAdvertisingPreference()).toBe("unset");
        },
    );

    it("never keeps an earlier allow when withdrawing cannot be written", () => {
        writeAdvertisingPreference("allow");
        failWrite = true;
        writeAdvertisingPreference("decline");
        expect(readAdvertisingPreference()).toBe("unset");
    });

    it("notifies this document, other tabs and history restores until unsubscribed", () => {
        const notify = vi.fn();
        const unsubscribe = subscribeAdvertisingPreference(notify);
        writeAdvertisingPreference("allow");
        expect(notify).toHaveBeenCalledOnce();
        expect([...listener.keys()]).toEqual(["storage", "pageshow"]);
        unsubscribe();
        writeAdvertisingPreference("decline");
        expect(notify).toHaveBeenCalledOnce();
        expect(listener.size).toBe(0);
    });

    it("is inert during server rendering", () => {
        vi.stubGlobal("window", undefined);
        expect(readAdvertisingPreference()).toBe("unset");
    });
});
