import { getCurrencyRates } from "@/module/tool/converter/currencyRates.server";
import type { CurrencyRatesResponse } from "@/module/tool/converter/currencyRates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const headers = { "Cache-Control": "no-store" };
const unavailable: CurrencyRatesResponse = { ok: false, code: "rates-unavailable" };

export async function GET(request: Request): Promise<Response> {
    // Next also invokes GET for its implicit HEAD handler.
    if (request.method !== "GET") {
        return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
    }
    if (new URL(request.url).searchParams.size > 0) {
        return Response.json({ ok: false, code: "invalid-request" }, { status: 400, headers });
    }

    try {
        const result = await getCurrencyRates();
        return Response.json(result, { status: result.ok ? 200 : 503, headers });
    } catch {
        return Response.json(unavailable, { status: 503, headers });
    }
}
