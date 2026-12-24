/**
 * Percent-encoding and decoding of text with the platform URI functions.
 *
 * Pure text transformation: no URL parsing, no URLSearchParams ("+" stays literal),
 * no normalization, no repair of malformed escapes and no repeated decoding.
 * Limits are measured in UTF-16 code units.
 */

export type UrlCodecMode = "component" | "uri";
export type UrlCodecAction = "encode" | "decode";

export type UrlCodecErrorCode =
    | "input-too-large"
    | "invalid-unicode"
    | "invalid-percent-escape"
    | "output-too-large";

export type UrlCodecResult =
    | { ok: true; value: string }
    | { ok: false; code: UrlCodecErrorCode };

export const URL_MAX_INPUT_UNITS = 1_048_576;
export const URL_MAX_OUTPUT_UNITS = 3_145_728;

function fail(code: UrlCodecErrorCode): UrlCodecResult {
    return { ok: false, code };
}

export function transformUrlText(
    input: string,
    action: UrlCodecAction,
    mode: UrlCodecMode
): UrlCodecResult {
    if (input.length > URL_MAX_INPUT_UNITS) {
        return fail("input-too-large");
    }

    let value: string;
    try {
        if (action === "encode") {
            value = mode === "component" ? encodeURIComponent(input) : encodeURI(input);
        } else {
            value = mode === "component" ? decodeURIComponent(input) : decodeURI(input);
        }
    } catch {
        // The platform throws URIError only for unpaired surrogates (encode)
        // and malformed escapes or invalid percent-encoded UTF-8 (decode).
        return fail(action === "encode" ? "invalid-unicode" : "invalid-percent-escape");
    }

    if (value.length > URL_MAX_OUTPUT_UNITS) {
        return fail("output-too-large");
    }
    return { ok: true, value };
}
