import { storage } from "@/lib/storage";

import type { ActivityContext } from "./type";

const ownerActivityKey = "iworkhere:analytics:owner-activity";
let failedWrite = false;

export function readActivityContext(): ActivityContext {
    const owner = storage.read(ownerActivityKey);
    if (failedWrite || (owner !== true && owner !== false && owner !== null)) return "unknown";
    const controlled = process.env.NEXT_PUBLIC_OBSERVABILITY_ACTIVITY_CONTEXT;
    if (controlled !== undefined) {
        return !owner && (controlled === "test" || controlled === "synthetic") ? controlled : "unknown";
    }
    return owner ? "owner" : "ordinary";
}

export function setOwnerActivity(enabled: boolean): boolean {
    failedWrite = !storage.set(ownerActivityKey, enabled);
    return !failedWrite;
}
