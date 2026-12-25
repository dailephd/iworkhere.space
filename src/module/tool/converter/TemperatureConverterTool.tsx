"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ConverterForm, type ConverterUnitOption } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import {
    convertTemperature,
    TEMPERATURE_UNIT_LIST,
    type TemperatureConversionError,
    type TemperatureField,
    type TemperatureUnit,
} from "./temperatureConverter";

const slug = "temperature-converter";
const ID_PREFIX = "temperature";
const DEFAULT_FROM: TemperatureUnit = "c";
const DEFAULT_TO: TemperatureUnit = "f";

const FIELD_ID: Record<Exclude<TemperatureField, "result">, string> = {
    value: `${ID_PREFIX}-value`,
    from: `${ID_PREFIX}-from`,
    to: `${ID_PREFIX}-to`,
};

const ERROR_MESSAGE: Record<TemperatureConversionError, string> = {
    "missing-value": "Enter a temperature.",
    "invalid-value": "Enter a plain decimal number, such as 25, -40 or 98.6.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "invalid-unit": "Choose a unit from the list.",
    "below-absolute-zero": "That is below absolute zero. Enter a higher temperature.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
};

const ABSOLUTE_ZERO_NOTE = "Absolute temperatures cannot be below 0 K, -273.15 °C or -459.67 °F.";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";

const UNIT_OPTION: readonly ConverterUnitOption[] = TEMPERATURE_UNIT_LIST.map(definition => ({ value: definition.id, label: definition.label }));

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
}

interface FieldError {
    field: TemperatureField;
    message: string;
}

function unitSymbol(unit: TemperatureUnit): string {
    return TEMPERATURE_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

export function TemperatureConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<TemperatureUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<TemperatureUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "TemperatureConverterTool.handleCopy",
    });

    useEffect(() => {
        if (focusRequest) {
            document.getElementById(focusRequest.id)?.focus();
        }
    }, [focusRequest]);

    const requestFocus = useCallback((id: string) => {
        setFocusRequest(current => ({ id, sequence: (current?.sequence ?? 0) + 1 }));
    }, []);

    const clearResult = useCallback(() => {
        setOutcome(null);
        setError(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleSubmit = () => {
        measurement.interact();
        clearResult();
        const conversion = convertTemperature(value, from, to);
        if (!conversion.ok) {
            if (conversion.field === "result" && conversion.code !== "unsupported-arithmetic") {
                measurement.attempt();
                measurement.fail();
            }
            setError({ field: conversion.field, message: ERROR_MESSAGE[conversion.code] });
            if (conversion.field !== "result") requestFocus(FIELD_ID[conversion.field]);
            return;
        }
        measurement.attempt();
        setOutcome({ text: conversion.text, symbol: unitSymbol(to), rounded: conversion.rounded });
        measurement.succeed();
    };

    const handleSwap = () => {
        measurement.interact();
        setFrom(to);
        setTo(from);
        clearResult();
    };

    const handleReset = () => {
        setValue("");
        setFrom(DEFAULT_FROM);
        setTo(DEFAULT_TO);
        clearResult();
        requestFocus(FIELD_ID.value);
    };

    const fieldError = (field: TemperatureField) => (error?.field === field ? error.message : null);
    const result = outcome ? { text: `${outcome.text} ${outcome.symbol}`, rounded: outcome.rounded } : null;

    return (
        <ConverterForm
            idPrefix={ID_PREFIX}
            workLabel="Temperature conversion"
            resultLabel="Temperature result"
            value={value}
            unitOption={UNIT_OPTION}
            from={from}
            to={to}
            valueError={fieldError("value")}
            fromError={fieldError("from")}
            toError={fieldError("to")}
            generalError={fieldError("result")}
            note={ABSOLUTE_ZERO_NOTE}
            emptyResultText="Enter a temperature, choose the units and select Convert."
            result={result}
            roundedNotice={ROUNDED_NOTICE}
            copyState={copyStatus.kind}
            onValueChange={next => {
                measurement.interact();
                setValue(next);
                clearResult();
            }}
            onFromChange={unit => {
                measurement.interact();
                // The domain module rejects any id outside the unit list, so no unchecked value is converted.
                setFrom(unit as TemperatureUnit);
                clearResult();
            }}
            onToChange={unit => {
                measurement.interact();
                setTo(unit as TemperatureUnit);
                clearResult();
            }}
            onSubmit={handleSubmit}
            onSwap={handleSwap}
            onReset={handleReset}
            onCopy={() => {
                if (result !== null) void copy("result", result.text);
            }}
        />
    );
}
