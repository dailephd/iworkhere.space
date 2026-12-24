"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ConverterForm, type ConverterUnitOption } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import {
    convertFuelEconomy,
    FUEL_ECONOMY_UNIT_LIST,
    type FuelEconomyConversionError,
    type FuelEconomyField,
    type FuelEconomyUnit,
} from "./fuelEconomyConverter";

const slug = "fuel-economy-converter";
const ID_PREFIX = "fuel-economy";
const DEFAULT_FROM: FuelEconomyUnit = "mpg-us";
const DEFAULT_TO: FuelEconomyUnit = "l-100km";

const FIELD_ID: Record<Exclude<FuelEconomyField, "result">, string> = {
    value: `${ID_PREFIX}-value`,
    from: `${ID_PREFIX}-from`,
    to: `${ID_PREFIX}-to`,
};

const ERROR_MESSAGE: Record<FuelEconomyConversionError, string> = {
    "missing-value": "Enter a fuel economy value.",
    "invalid-value": "Enter a plain decimal number, such as 2, 0.5 or 1250.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "non-positive-value": "Enter a fuel economy value greater than zero.",
    "invalid-unit": "Choose a unit from the list.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
};

const FUEL_ECONOMY_NOTE = "Enter a value greater than zero. US and Imperial mpg use different gallons. Higher distance-per-volume efficiency means lower fuel consumption in litres per 100 kilometres.";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";

const UNIT_OPTION: readonly ConverterUnitOption[] = FUEL_ECONOMY_UNIT_LIST.map(definition => ({ value: definition.id, label: definition.label }));

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
}

interface FieldError {
    field: FuelEconomyField;
    message: string;
}

function unitSymbol(unit: FuelEconomyUnit): string {
    return FUEL_ECONOMY_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

export function FuelEconomyConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<FuelEconomyUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<FuelEconomyUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "FuelEconomyConverterTool.handleCopy",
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
        const conversion = convertFuelEconomy(value, from, to);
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

    const fieldError = (field: FuelEconomyField) => (error?.field === field ? error.message : null);
    // The mpg symbols always name the gallon, so the copied text is never an unqualified mpg.
    const result = outcome ? { text: `${outcome.text} ${outcome.symbol}`, rounded: outcome.rounded } : null;

    return (
        <ConverterForm
            idPrefix={ID_PREFIX}
            workLabel="Fuel economy conversion"
            resultLabel="Fuel economy result"
            value={value}
            unitOption={UNIT_OPTION}
            from={from}
            to={to}
            valueError={fieldError("value")}
            fromError={fieldError("from")}
            toError={fieldError("to")}
            generalError={fieldError("result")}
            note={FUEL_ECONOMY_NOTE}
            emptyResultText="Enter a fuel economy value and select Convert."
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
                setFrom(unit as FuelEconomyUnit);
                clearResult();
            }}
            onToChange={unit => {
                measurement.interact();
                setTo(unit as FuelEconomyUnit);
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
