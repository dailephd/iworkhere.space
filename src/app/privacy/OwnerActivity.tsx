"use client";

import { useSyncExternalStore } from "react";
import { readActivityContext, setOwnerActivity } from "@/module/analytics/activityContext.client";

const eventName = "iworkhere-owner-activity";
function subscribe(refresh: () => void) {
    window.addEventListener(eventName, refresh);
    window.addEventListener("storage", refresh);
    return () => {
        window.removeEventListener(eventName, refresh);
        window.removeEventListener("storage", refresh);
    };
}

export function OwnerActivity() {
    const context = useSyncExternalStore(subscribe, readActivityContext, () => null);
    return (
        <div className="space-y-2">
            <label className="flex items-center gap-2">
                <input
                    type="checkbox"
                    checked={context === "owner"}
                    disabled={context === null}
                    aria-describedby="owner-activity-description"
                    onChange={event => {
                        setOwnerActivity(event.currentTarget.checked);
                        window.dispatchEvent(new Event(eventName));
                    }}
                />
                Owner activity
            </label>
            <p id="owner-activity-description">
                Enable this setting to mark this browser?s supported application analytics as internal activity instead of ordinary traffic.
                The setting stays in this browser and grants no account access or privileges.
                Older tool measurements may still have unknown activity.
            </p>
            {context === "unknown" && <p role="status">The activity setting could not be verified.</p>}
        </div>
    );
}
