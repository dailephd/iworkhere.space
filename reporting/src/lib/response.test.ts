import { expect, it } from "vitest";
import { boundedBytes, boundedProtocolText, reportResult } from "./response";
import { reportingModel } from "../../../dashboard/src/lib/reportingModel";
import { reportingFixture, reportingNow } from "../../../dashboard/src/test/reportingFixture";
import identity from "../../../dashboard/src/lib/reportingIdentity.json";
import { maximumV2 } from "../test/reportingV2Fixture";
const report = () => reportingModel({ schemaVersion: 1, range: "24h" }, reportingFixture(), reportingNow);
it("uses B1 positive DTO validation at every nested level", () => {
    for (const key of ["health", "semantics", "limited"] as const) {
        const dto = report(); Object.assign(dto[key], { summary: ["private report text", { stack: "private" }] });
        expect(() => reportResult(dto)).toThrow();
    }
    expect(() => reportResult({ ...report(), email: "private@example.invalid" })).toThrow();
    const dto = report(); dto.vital[0].value = NaN; expect(() => reportResult(dto)).toThrow();
});
it("bounds actual wire bytes without truncation", async () => {
    expect((await boundedBytes(new Response("x".repeat(65536)), 65536)).byteLength).toBe(65536);
    await expect(boundedBytes(new Response("x".repeat(65537)), 65536)).rejects.toThrow("size_limit");
    expect(() => boundedProtocolText(JSON.stringify({ result: { text: "x".repeat(65536) } }), "application/json")).toThrow("size_limit");
});
it("removes reflected input and diagnostic text from SDK errors", () => {
    const text = boundedProtocolText(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "private SQL SELECT", data: { stack: "postgresql://secret" } } }), "application/json");
    expect(text).not.toMatch(/private|SELECT|postgresql|stack/); expect(JSON.parse(text).error.code).toBe(-32602);
    const error = boundedProtocolText(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: "private contact" }] } }), "application/json"); expect(error).not.toContain("private");
});

it("qualifies the full v2 ranking and independent-source envelope without trimming required sections", async () => {
    const dto = maximumV2(), result = reportResult(dto, 2);
    expect(dto.rankings.tools.entries).toHaveLength(10); expect(dto.rankings.workflows.entries).toHaveLength(4);
    expect(dto.rankings.navigationRoutes.entries).toHaveLength(10); expect(dto.rankings.initialEntryRoutes.entries).toHaveLength(10);
    expect(dto.rankings.tools.omitted).toBe(identity.tool.length + 1 - 10);
    expect(dto.rankings.tools.entries.map(item => item.identity)).toEqual(identity.tool.map(item => item.id).sort((a, b) => a.localeCompare(b)).slice(0, 10));
    expect(dto.health.monitoring).toBeDefined(); expect(dto.health.state).toBe("INGESTION_AND_ROLLUP_UNHEALTHY");
    expect(dto.independentAnalytics.vercel.optionalDetailOmission).toBe("aggregate_summary_only");
    const dtoBytes = Buffer.byteLength(JSON.stringify(dto));
    const text = JSON.stringify({ jsonrpc: "2.0", id: 1, result });
    const envelopeBytes = (await boundedBytes(new Response(boundedProtocolText(text, "application/json")), 65536)).length;
    expect(dtoBytes).toBeLessThanOrEqual(24576); expect(envelopeBytes).toBeLessThanOrEqual(65536);
    process.stdout.write(`B5-R1 maximum ranking DTO ${dtoBytes} bytes; MCP envelope ${envelopeBytes} bytes\n`);
});

it("rejects v2 unsafe numeric values, bounds and unknown nested fields and identities", () => {
    const dto = maximumV2();
    expect(() => reportResult({ ...dto, totals: { ...dto.totals, toolOpenCount: Number.MAX_SAFE_INTEGER + 1 } }, 2)).toThrow("invalid_result");
    expect(() => reportResult({ ...dto, trafficFilter: "owner" }, 2)).toThrow("invalid_result");
    expect(() => reportResult({ ...dto, rankings: { ...dto.rankings, tools: { ...dto.rankings.tools, entries: [...dto.rankings.tools.entries, dto.rankings.tools.entries[0]] } } }, 2)).toThrow("invalid_result");
    dto.rankings.tools.entries[0].identity = "historic-private-id";
    expect(() => reportResult(dto, 2)).toThrow("invalid_result");
    const external = maximumV2(); Object.assign(external.independentAnalytics.vercel, { visitorId: "private" });
    expect(() => reportResult(external, 2)).toThrow("invalid_result");
    expect(() => reportResult(maximumV2(), 1)).toThrow("invalid_result");
});
