"use client";

import type React from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConverterForm } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { convertCurrency, getCurrencyRate, isCurrencyCode, type CurrencyErrorCode, type CurrencyField } from "./currencyConverter";
import { fetchCurrencyRates, type CurrencyRatesClientResult } from "./currencyRates.client";
import { CURRENCY_CODE, classifyRateFreshness, fingerprintRates, nextPublicationDueMs, type CurrencyCode, type RateSnapshot } from "./currencyRates";

const slug = "currency-converter";
const ID_PREFIX = "currency";
const DEFAULT_FROM = "USD";
const DEFAULT_TO = "EUR";
const OPTION = CURRENCY_CODE.map(code => ({ value: code, label: code }));
const DISCLOSURE = "Calculated from European Central Bank reference rates for information only. Do not use these results for transactions.";
const FIELD_ID: Record<Exclude<CurrencyField, "result">, string> = {
    value: ID_PREFIX + "-value",
    from: ID_PREFIX + "-from",
    to: ID_PREFIX + "-to",
};
const ERROR_MESSAGE: Record<CurrencyErrorCode, string> = {
    "missing-value": "Enter an amount.",
    "invalid-value": "Enter a plain decimal amount, such as 0.5 or 1250.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "negative-value": "Enter zero or a positive amount.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
    "currency-unavailable": "The selected currency rate is unavailable.",
    "rates-unavailable": "Rates are unavailable. Refresh rates and try again.",
};

interface Result {
    readonly text: string;
    readonly rounded: boolean;
}

interface FieldError {
    readonly field: CurrencyField;
    readonly code: CurrencyErrorCode;
}

interface AcceptedRate {
    readonly snapshot: RateSnapshot;
    readonly fingerprint: string;
}

const subscribeToHydration = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;

export function CurrencyConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const hydrated = useSyncExternalStore(subscribeToHydration, browserSnapshot, serverSnapshot);
    const form = useRef<HTMLFieldSetElement>(null);
    const active = useRef<AbortController | null>(null);
    const accepted = useRef<AcceptedRate | null>(null);
    const [rate, setRate] = useState<AcceptedRate | null>(null);
    const [clock, setClock] = useState(0);
    const [loading, setLoading] = useState(true);
    const [providerFailed, setProviderFailed] = useState(false);
    const [amount, setAmount] = useState("");
    const [from, setFrom] = useState<CurrencyCode>(DEFAULT_FROM);
    const [to, setTo] = useState<CurrencyCode>(DEFAULT_TO);
    const [result, setResult] = useState<Result | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focus, setFocus] = useState<{ field: Exclude<CurrencyField, "result"> } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId, slug, boundary: "CurrencyConverterTool.handleCopy",
    });

    const clearResult = useCallback(() => {
        setResult(null);
        setError(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const checkClock = useCallback((now: number) => {
        setClock(now);
        if (accepted.current && classifyRateFreshness(accepted.current.snapshot.rateDate, now).status === "unavailable") {
            clearResult();
        }
    }, [clearResult]);

    const settle = useCallback((controller: AbortController, response: CurrencyRatesClientResult) => {
        if (active.current !== controller) return;
        active.current = null;
        const now = Date.now();
        checkClock(now);
        setLoading(false);
        if (!response.ok) {
            setProviderFailed(response.code !== "cancelled");
            return;
        }
        if (classifyRateFreshness(response.snapshot.rateDate, now).status === "unavailable") {
            setProviderFailed(true);
            return;
        }
        const current = accepted.current;
        const next = response.snapshot;
        const fingerprint = fingerprintRates(next);
        if (!current || next.rateDate > current.snapshot.rateDate ||
            (next.rateDate === current.snapshot.rateDate && fingerprint !== current.fingerprint)) {
            const updated = { snapshot: next, fingerprint };
            accepted.current = updated;
            setRate(updated);
            clearResult();
        }
        setProviderFailed(false);
    }, [checkClock, clearResult]);

    const requestRates = useCallback((controller: AbortController) => {
        void fetchCurrencyRates(controller.signal).then(
            response => settle(controller, response),
            () => settle(controller, { ok: false, code: "request-failed" }),
        );
    }, [settle]);

    const stopRequest = useCallback(() => {
        const prior = active.current;
        active.current = null;
        prior?.abort();
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        active.current = controller;
        requestRates(controller);
        return stopRequest;
    }, [requestRates, stopRequest]);

    useEffect(() => {
        if (!rate) return;
        function recheck(): void {
            checkClock(Date.now());
        }
        const nextDue = nextPublicationDueMs(clock);
        const timer = nextDue === null ? undefined : setTimeout(recheck, Math.max(0, nextDue - Date.now()));
        window.addEventListener("focus", recheck);
        return () => {
            clearTimeout(timer);
            window.removeEventListener("focus", recheck);
        };
    }, [rate, clock, checkClock]);

    const freshness = rate ? classifyRateFreshness(rate.snapshot.rateDate, clock) : null;
    const usable = rate && freshness?.status !== "unavailable" ? rate.snapshot : null;
    const fromMissing = usable !== null && !getCurrencyRate(usable, from);
    const toMissing = usable !== null && !getCurrencyRate(usable, to);
    const eligible = usable !== null && !fromMissing && !toMissing;
    const visibleResult = eligible ? result : null;

    useLayoutEffect(() => {
        // The shared controlled form has a stable Convert id and no disabled prop.
        // Keep only that button disabled after hydration, leaving the live selectors usable.
        const button = form.current?.querySelector<HTMLButtonElement>("#currency-convert");
        if (button) button.disabled = !eligible;
    }, [eligible, hydrated]);

    useLayoutEffect(() => {
        if (focus) form.current?.querySelector<HTMLElement>("#" + FIELD_ID[focus.field])?.focus();
    }, [focus]);

    function startRefresh(): void {
        measurement.interact();
        stopRequest();
        const controller = new AbortController();
        active.current = controller;
        setLoading(true);
        checkClock(Date.now());
        requestRates(controller);
    }

    function cancelRefresh(): void {
        stopRequest();
        checkClock(Date.now());
        setLoading(false);
    }

    function submit(): void {
        measurement.interact();
        const now = Date.now();
        checkClock(now);
        clearResult();
        const current = accepted.current?.snapshot;
        if (!current || classifyRateFreshness(current.rateDate, now).status === "unavailable" ||
            (typeof BigInt === "function" && (!getCurrencyRate(current, from) || !getCurrencyRate(current, to)))) return;
        const conversion = convertCurrency(amount, from, to, current, now);
        if (!conversion.ok) {
            if (conversion.field === "result" && conversion.code !== "unsupported-arithmetic") {
                measurement.attempt();
                measurement.fail();
            }
            setError(conversion);
            if (conversion.field !== "result") setFocus({ field: conversion.field });
            return;
        }
        measurement.attempt();
        setResult({ text: conversion.text + " " + to, rounded: conversion.rounded });
        measurement.succeed();
    }

    function copyResult(): void {
        const now = Date.now();
        checkClock(now);
        const current = accepted.current?.snapshot;
        if (visibleResult && current && classifyRateFreshness(current.rateDate, now).status !== "unavailable") {
            void copy("result", visibleResult.text);
        }
    }

    function reset(): void {
        setAmount("");
        setFrom(DEFAULT_FROM);
        setTo(DEFAULT_TO);
        clearResult();
        checkClock(Date.now());
        setFocus({ field: "value" });
    }

    function swap(): void {
        measurement.interact();
        setFrom(to);
        setTo(from);
        clearResult();
        checkClock(Date.now());
    }

    const fieldError = (field: CurrencyField) => error?.field === field ? ERROR_MESSAGE[error.code] : null;
    return (
        <div className="space-y-4">
            <div aria-label="Reference rates" className="space-y-2 text-sm text-[var(--text-muted)]">
                <p>{DISCLOSURE}</p>
                {usable ? (
                    <dl>
                        <div><dt>Source</dt><dd>European Central Bank (ECB)</dd></div>
                        <div><dt>Reference date</dt><dd><time dateTime={usable.rateDate}>{usable.rateDate}</time></dd></div>
                        <div><dt>Acquired (UTC)</dt><dd><time dateTime={usable.retrievedAt}>{usable.retrievedAt}</time></dd></div>
                    </dl>
                ) : null}
                {usable && freshness?.status === "latest-expected" ? <p role="status">Latest expected reference rates.</p> : null}
                {usable && freshness?.status === "awaiting-update" ? <p role="status">Awaiting updated reference rates.</p> : null}
                {usable && freshness?.status === "stale" ? (
                    <p role="status" data-tone="warning" className="tool-feedback">Reference rates are stale.</p>
                ) : null}
                {hydrated && loading ? <p role="status">{usable ? "Refreshing rates…" : "Loading rates…"}</p> : null}
                {hydrated && !usable && (!loading || rate) ? (
                    <p role="alert" data-tone="error" className="tool-feedback">{ERROR_MESSAGE["rates-unavailable"]}</p>
                ) : null}
                {usable && providerFailed ? (
                    <p role="alert" data-tone="error" className="tool-feedback">Could not refresh rates. You can try again.</p>
                ) : null}
                <div className="flex flex-wrap gap-3">
                    <button type="button" className="tool-action-secondary" disabled={!hydrated} onClick={startRefresh}>Refresh rates</button>
                    {hydrated && loading ? <button type="button" className="tool-action-secondary" onClick={cancelRefresh}>Cancel refresh</button> : null}
                </div>
            </div>
            <fieldset ref={form} disabled={!hydrated} className="min-w-0">
                <ConverterForm
                    idPrefix={ID_PREFIX}
                    workLabel="Currency conversion"
                    resultLabel="Currency result"
                    value={amount}
                    unitOption={OPTION}
                    from={from}
                    to={to}
                    valueError={fieldError("value")}
                    fromError={fromMissing ? ERROR_MESSAGE["currency-unavailable"] : fieldError("from")}
                    toError={toMissing ? ERROR_MESSAGE["currency-unavailable"] : fieldError("to")}
                    generalError={fieldError("result")}
                    note="Enter a nonnegative plain decimal amount."
                    emptyResultText="Enter an amount and select Convert."
                    result={visibleResult}
                    roundedNotice="Rounded to 18 significant digits"
                    resultDisclaimer="Calculation precision does not establish the accuracy of reference rates."
                    copyState={visibleResult ? copyStatus.kind : "idle"}
                    onValueChange={value => { measurement.interact(); setAmount(value); clearResult(); }}
                    onFromChange={code => { measurement.interact(); if (isCurrencyCode(code)) { setFrom(code); clearResult(); } }}
                    onToChange={code => { measurement.interact(); if (isCurrencyCode(code)) { setTo(code); clearResult(); } }}
                    onSubmit={submit}
                    onSwap={swap}
                    onReset={reset}
                    onCopy={copyResult}
                />
            </fieldset>
        </div>
    );
}
