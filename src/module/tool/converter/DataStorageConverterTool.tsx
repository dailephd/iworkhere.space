"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ConverterForm, type ConverterUnitOption } from "@/component/tool/ConverterForm";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import {
    convertDataStorage,
    DATA_STORAGE_UNIT_LIST,
    type DataStorageConversionError,
    type DataStorageField,
    type DataStorageUnit,
} from "./dataStorageConverter";

const slug = "data-storage-converter";
const ID_PREFIX = "data-storage";
const DEFAULT_FROM: DataStorageUnit = "GB";
const DEFAULT_TO: DataStorageUnit = "GiB";

const FIELD_ID: Record<Exclude<DataStorageField, "result">, string> = {
    value: `${ID_PREFIX}-value`,
    from: `${ID_PREFIX}-from`,
    to: `${ID_PREFIX}-to`,
};

const ERROR_MESSAGE: Record<DataStorageConversionError, string> = {
    "missing-value": "Enter a data storage amount.",
    "invalid-value": "Enter a plain decimal number, such as 2, 0.5 or 1250.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "invalid-unit": "Choose a unit from the list.",
    "negative-value": "A data storage amount cannot be negative. Enter zero or a positive amount.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
};

const DATA_STORAGE_NOTE = "1 byte (B) is 8 bits (bit). kB, MB, GB, TB and PB use powers of 1000; KiB, MiB, GiB, TiB and PiB use powers of 1024, so 1 GB is exactly 0.931322574615478515625 GiB.";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";

const UNIT_OPTION: readonly ConverterUnitOption[] = DATA_STORAGE_UNIT_LIST.map(definition => ({ value: definition.id, label: definition.label }));

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
}

interface FieldError {
    field: DataStorageField;
    message: string;
}

function unitSymbol(unit: DataStorageUnit): string {
    return DATA_STORAGE_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

export function DataStorageConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<DataStorageUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<DataStorageUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "DataStorageConverterTool.handleCopy",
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
        const conversion = convertDataStorage(value, from, to);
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

    const fieldError = (field: DataStorageField) => (error?.field === field ? error.message : null);
    const result = outcome ? { text: `${outcome.text} ${outcome.symbol}`, rounded: outcome.rounded } : null;

    return (
        <ConverterForm
            idPrefix={ID_PREFIX}
            workLabel="Data storage conversion"
            resultLabel="Data storage result"
            value={value}
            unitOption={UNIT_OPTION}
            from={from}
            to={to}
            valueError={fieldError("value")}
            fromError={fieldError("from")}
            toError={fieldError("to")}
            generalError={fieldError("result")}
            note={DATA_STORAGE_NOTE}
            emptyResultText="Enter a data storage amount, choose the units and select Convert."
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
                setFrom(unit as DataStorageUnit);
                clearResult();
            }}
            onToChange={unit => {
                measurement.interact();
                setTo(unit as DataStorageUnit);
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
