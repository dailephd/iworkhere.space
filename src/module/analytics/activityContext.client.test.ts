import { afterEach, describe, expect, it, vi } from "vitest";
import { readActivityContext, setOwnerActivity } from "./activityContext.client";

const key = "iworkhere:analytics:owner-activity";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("owner activity preference", () => {
    it("stores only the boolean and reads it for later measurement", () => {
        let stored: string | null = null;
        vi.stubGlobal("window", {});
        vi.stubGlobal("localStorage", {
            getItem: vi.fn(() => stored),
            setItem: vi.fn((_key: string, value: string) => { stored = value; }),
        });
        expect(readActivityContext()).toBe("ordinary");
        expect(setOwnerActivity(true)).toBe(true);
        expect(localStorage.setItem).toHaveBeenCalledWith(key, "true");
        expect(readActivityContext()).toBe("owner");
        vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_ACTIVITY_CONTEXT", "test");
        expect(readActivityContext()).toBe("unknown");
        expect(setOwnerActivity(false)).toBe(true);
        expect(readActivityContext()).toBe("test");
        vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_ACTIVITY_CONTEXT", undefined);
        expect(readActivityContext()).toBe("ordinary");
    });

    it("handles corrupt, blocked and unwritable storage", () => {
        vi.stubGlobal("window", {});
        const getItem = vi.fn().mockReturnValueOnce("null").mockReturnValueOnce("{");
        getItem.mockImplementation(() => { throw new Error("blocked"); });
        vi.stubGlobal("localStorage", { getItem, setItem: () => { throw new Error("full"); } });
        expect(readActivityContext()).toBe("unknown");
        expect(readActivityContext()).toBe("unknown");
        expect(readActivityContext()).toBe("unknown");
        expect(setOwnerActivity(true)).toBe(false);
        expect(readActivityContext()).toBe("unknown");
        vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
        expect(setOwnerActivity(false)).toBe(true);
    });
});
