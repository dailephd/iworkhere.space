import {
    divideRational, formatConverterResult, multiplyRational, parseConverterDecimal,
    type ConverterErrorCode, type Rational,
} from "./converterArithmetic";
import { CURRENCY_CODE, classifyRateFreshness, parseRate, type CurrencyCode, type RateSnapshot } from "./currencyRates";

export type CurrencyErrorCode =
    | Exclude<ConverterErrorCode, "invalid-unit" | "below-absolute-zero">
    | "currency-unavailable" | "rates-unavailable";
export type CurrencyField = "value" | "from" | "to" | "result";
export type CurrencyConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: CurrencyErrorCode; readonly field: CurrencyField };

export function isCurrencyCode(code: string): code is CurrencyCode {
    return CURRENCY_CODE.some(known => known === code);
}

export function getCurrencyRate(snapshot: RateSnapshot, code: string): Rational | null {
    return isCurrencyCode(code) && Object.hasOwn(snapshot.rates, code) ? parseRate(snapshot.rates[code]) : null;
}

function mapArithmeticError(code: ConverterErrorCode): CurrencyErrorCode {
    return code === "invalid-unit" || code === "below-absolute-zero" ? "invalid-value" : code;
}

export function convertCurrency(amountRaw: string, from: string, to: string, snapshot: RateSnapshot, nowMs: number): CurrencyConversionResult {
    if (classifyRateFreshness(snapshot.rateDate, nowMs).status === "unavailable") {
        return { ok: false, code: "rates-unavailable", field: "result" };
    }
    const amount = parseConverterDecimal(amountRaw);
    if (!amount.ok) return { ok: false, code: mapArithmeticError(amount.code), field: "value" };
    if (amount.value.numerator < BigInt(0)) return { ok: false, code: "negative-value", field: "value" };
    const source = getCurrencyRate(snapshot, from);
    if (!source) return { ok: false, code: "currency-unavailable", field: "from" };
    const target = getCurrencyRate(snapshot, to);
    if (!target) return { ok: false, code: "currency-unavailable", field: "to" };
    try {
        const value = from === to ? amount.value : divideRational(multiplyRational(amount.value, target), source);
        const formatted = formatConverterResult(value);
        return formatted.ok ? formatted : { ok: false, code: mapArithmeticError(formatted.code), field: "result" };
    } catch {
        return { ok: false, code: "result-out-of-range", field: "result" };
    }
}
