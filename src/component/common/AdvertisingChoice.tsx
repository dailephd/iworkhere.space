"use client";

import { useSyncExternalStore, type ReactElement } from "react";
import {
    readAdvertisingPreference,
    subscribeAdvertisingPreference,
    writeAdvertisingPreference,
    type AdvertisingChoice as Choice,
    type AdvertisingPreference,
} from "@/module/ad/preference.client";

const serverPreference = (): AdvertisingPreference => "unset";

export function useAdvertisingPreference(): AdvertisingPreference {
    return useSyncExternalStore(subscribeAdvertisingPreference, readAdvertisingPreference, serverPreference);
}

const buttonClass = "rounded-md border border-border bg-surface px-4 py-2 text-sm text-text aria-pressed:font-semibold aria-pressed:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]";

const option: { choice: Choice; label: string }[] = [
    { choice: "allow", label: "Allow advertising" },
    { choice: "decline", label: "Decline advertising" },
];

function ChoiceButtonList({ preference }: { preference: AdvertisingPreference }): ReactElement {
    return (
        <div className="flex flex-wrap justify-center gap-3">
            {option.map(({ choice, label }) => (
                <button key={choice} type="button" className={buttonClass} aria-pressed={preference === choice} onClick={() => writeAdvertisingPreference(choice)}>
                    {label}
                </button>
            ))}
        </div>
    );
}

/** In-flow question shown in the existing footer slot until the visitor decides. */
export function AdvertisingPrompt(): ReactElement {
    return (
        <div data-advertising-prompt role="region" aria-label="Advertising choice" className="space-y-2 text-center">
            <p className="text-sm text-text">
                May we show advertising from TinyAdz on catalog pages? If you allow it, TinyAdz receives the page address and information about your browser and activity on the page.{" "}
                <a className="underline underline-offset-4" href="/privacy#privacy-advertising">Details</a>
            </p>
            <ChoiceButtonList preference="unset" />
        </div>
    );
}

/** Persistent control on the privacy page for reviewing or changing the choice. */
export function AdvertisingPreferenceControl(): ReactElement {
    const preference = useAdvertisingPreference();
    const status = { allow: "allowed", decline: "declined", unset: "not chosen yet" }[preference];
    return (
        <div data-advertising-preference className="space-y-2 rounded-xl border border-card-border bg-card-bg p-4 text-center">
            <p role="status" className="text-sm text-text">TinyAdz advertising on this browser: {status}.</p>
            <ChoiceButtonList preference={preference} />
        </div>
    );
}
