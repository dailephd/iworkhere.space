import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

interface WireQuery { query: string; params: string[] }
export function sqlFixtureQueries(queries: WireQuery[], container: string): Record<string, unknown>[][] {
    assert.match(container, /^[a-f0-9]{64}$/);
    const commands = queries.map(({ query, params }, index) => {
        const values = params.map(value => `'${value.replaceAll("'", "''")}'`).join(",");
        const types = params.map(() => "text").join(",");
        return `PREPARE fixture_${index}${types ? `(${types})` : ""} AS SELECT coalesce(jsonb_agg(q),'[]'::jsonb) FROM (${query}) q;
            EXECUTE fixture_${index}${values ? `(${values})` : ""};`;
    });
    const input = ["BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;", ...commands, "ROLLBACK;"].join("\n");
    const raw = execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-U", "observability_reporting", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qtAX"],
        { input, encoding: "utf8", windowsHide: true, timeout: 12_000 });
    const rows = raw.trim().split(/\r?\n/).map(line => JSON.parse(line));
    assert.equal(rows.length, queries.length);
    return rows;
}

export function fixtureNeonResponse(rows: Record<string, unknown>[][]): Response {
    return Response.json({ results: rows.map(group => {
        const fields = Object.keys(group[0] ?? {});
        return { fields: fields.map(name => ({ name, dataTypeID: 3802 })),
            rows: group.map(row => fields.map(name => row[name] === null ? null : JSON.stringify(row[name]))), rowCount: group.length };
    }) });
}
