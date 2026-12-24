"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ConverterForm, type ConverterUnitOption } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import {
    ANGLE_UNIT_LIST,
    convertAngle,
    type AngleConversionError,
    type AngleField,
    type AngleUnit,
} from "./angleConverter";

const slug = "angle-converter";
const ID_PREFIX = "angle";
const DEFAULT_FROM: AngleUnit = "deg";
const DEFAULT_TO: AngleUnit = "rad";

const FIELD_ID: Record<Exclude<AngleField, "result">, string> = {
    value: `${ID_PREFIX}-value`,
    from: `${ID_PREFIX}-from`,
    to: `${ID_PREFIX}-to`,
};

const ERROR_MESSAGE: Record<AngleConversionError, string> = {
    "missing-value": "Enter an angle.",
    "invalid-value": "Enter a plain decimal number, such as -90, 0.5 or 360.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "invalid-unit": "Choose a unit from the list.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
    "precision-unresolved": "The angle result could not be determined at the supported precision.",
};

const ANGLE_NOTE = "Enter a positive or negative angle, or zero. Angles are not normalized to one revolution. Conversions involving radians may require approximation because pi is irrational.";
const RESULT_DISCLAIMER = "Conversions involving radians may be approximate. Mathematical precision does not establish measurement accuracy.";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";
const APPROXIMATE_NOTICE = "Approximate result, rounded to 18 significant digits.";

const UNIT_OPTION: readonly ConverterUnitOption[] = ANGLE_UNIT_LIST.map(definition => ({ value: definition.id, label: definition.label }));

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
    /** The unit pair this result was converted with, so its notice never follows later unit edits. */
    from: AngleUnit;
    to: AngleUnit;
}

interface FieldError {
    field: AngleField;
    message: string;
}

function unitSymbol(unit: AngleUnit): string {
    return ANGLE_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

/** A rounded result between radians and another unit depends on π; any other rounded result is ordinary rational rounding. */
function roundedNoticeFor(outcome: Outcome | null): string {
    const involvesOneRadian = outcome !== null && (outcome.from === "rad") !== (outcome.to === "rad");
    return outcome !== null && outcome.rounded && involvesOneRadian ? APPROXIMATE_NOTICE : ROUNDED_NOTICE;
}

export function AngleConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<AngleUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<AngleUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "AngleConverterTool.handleCopy",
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
        const conversion = convertAngle(value, from, to);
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
        setOutcome({ text: conversion.text, symbol: unitSymbol(to), rounded: conversion.rounded, from, to });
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

    const fieldError = (field: AngleField) => (error?.field === field ? error.message : null);
    // The copied text is the displayed number, one space and the destination symbol; never the marker or a notice.
    const result = outcome ? { text: `${outcome.text} ${outcome.symbol}`, rounded: outcome.rounded } : null;

    return (
        <ConverterForm
            idPrefix={ID_PREFIX}
            workLabel="Angle conversion"
            resultLabel="Angle result"
            value={value}
            unitOption={UNIT_OPTION}
            from={from}
            to={to}
            valueError={fieldError("value")}
            fromError={fieldError("from")}
            toError={fieldError("to")}
            generalError={fieldError("result")}
            note={ANGLE_NOTE}
            emptyResultText="Enter an angle and select Convert."
            result={result}
            roundedNotice={roundedNoticeFor(outcome)}
            resultDisclaimer={RESULT_DISCLAIMER}
            copyState={copyStatus.kind}
            onValueChange={next => {
                measurement.interact();
                setValue(next);
                clearResult();
            }}
            onFromChange={unit => {
                measurement.interact();
                // The domain module rejects any id outside the unit list, so no unchecked value is converted.
                setFrom(unit as AngleUnit);
                clearResult();
            }}
            onToChange={unit => {
                measurement.interact();
                setTo(unit as AngleUnit);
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
