"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ConverterForm, type ConverterUnitOption } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import {
    convertArea,
    AREA_UNIT_LIST,
    type AreaConversionError,
    type AreaField,
    type AreaUnit,
} from "./areaConverter";

const slug = "area-converter";
const ID_PREFIX = "area";
const DEFAULT_FROM: AreaUnit = "m2";
const DEFAULT_TO: AreaUnit = "ft2";

const FIELD_ID: Record<Exclude<AreaField, "result">, string> = {
    value: `${ID_PREFIX}-value`,
    from: `${ID_PREFIX}-from`,
    to: `${ID_PREFIX}-to`,
};

const ERROR_MESSAGE: Record<AreaConversionError, string> = {
    "missing-value": "Enter an area.",
    "invalid-value": "Enter a plain decimal number, such as 2, 0.5 or 1250.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "invalid-unit": "Choose a unit from the list.",
    "negative-value": "An area cannot be negative. Enter zero or a positive amount.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
};

const AREA_NOTE = "Areas cannot be negative. Acres are international acres: 1 acre is 43,560 square feet, or 4,046.8564224 m².";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";

const UNIT_OPTION: readonly ConverterUnitOption[] = AREA_UNIT_LIST.map(definition => ({ value: definition.id, label: definition.label }));

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
}

interface FieldError {
    field: AreaField;
    message: string;
}

function unitSymbol(unit: AreaUnit): string {
    return AREA_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

export function AreaConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<AreaUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<AreaUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "AreaConverterTool.handleCopy",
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
        const conversion = convertArea(value, from, to);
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

    const fieldError = (field: AreaField) => (error?.field === field ? error.message : null);
    const result = outcome ? { text: `${outcome.text} ${outcome.symbol}`, rounded: outcome.rounded } : null;

    return (
        <ConverterForm
            idPrefix={ID_PREFIX}
            workLabel="Area conversion"
            resultLabel="Area result"
            value={value}
            unitOption={UNIT_OPTION}
            from={from}
            to={to}
            valueError={fieldError("value")}
            fromError={fieldError("from")}
            toError={fieldError("to")}
            generalError={fieldError("result")}
            note={AREA_NOTE}
            emptyResultText="Enter an area, choose the units and select Convert."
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
                setFrom(unit as AreaUnit);
                clearResult();
            }}
            onToChange={unit => {
                measurement.interact();
                setTo(unit as AreaUnit);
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
