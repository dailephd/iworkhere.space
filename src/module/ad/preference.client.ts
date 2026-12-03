import { storage } from "@/lib/storage";

export const ADVERTISING_PREFERENCE_KEY = "advertising-preference";
const VERSION = 1;

export type AdvertisingChoice = "allow" | "decline";
export type AdvertisingPreference = AdvertisingChoice | "unset";

interface StoredAdvertisingPreference {
    version: number;
    choice: AdvertisingChoice;
}

const listeners = new Set<() => void>();

/** Anything other than a current, well-formed record counts as no decision. */
export function readAdvertisingPreference(): AdvertisingPreference {
    const stored = storage.get<StoredAdvertisingPreference>(ADVERTISING_PREFERENCE_KEY);
    if (stored?.version !== VERSION) return "unset";
    return stored.choice === "allow" || stored.choice === "decline" ? stored.choice : "unset";
}

export function writeAdvertisingPreference(choice: AdvertisingChoice): void {
    storage.set(ADVERTISING_PREFERENCE_KEY, { version: VERSION, choice });
    // A failed write must never leave an earlier "allow" in force.
    if (readAdvertisingPreference() !== choice) storage.remove(ADVERTISING_PREFERENCE_KEY);
    listeners.forEach((notify) => notify());
}

/** "storage" covers other tabs; "pageshow" covers a document restored from history. */
export function subscribeAdvertisingPreference(notify: () => void): () => void {
    listeners.add(notify);
    window.addEventListener("storage", notify);
    window.addEventListener("pageshow", notify);
    return () => {
        listeners.delete(notify);
        window.removeEventListener("storage", notify);
        window.removeEventListener("pageshow", notify);
    };
}
