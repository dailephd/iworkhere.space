export const DIFF_MAX_SIDE_BYTES = 131_072;
export const DIFF_MAX_LINES_PER_SIDE = 600;
export const DIFF_MAX_MATRIX_CELLS = 361_201;

export type DiffKind = "equal" | "delete" | "insert";

export interface DiffRow {
    kind: DiffKind;
    text: string;
    beforeLine: number | null;
    afterLine: number | null;
}

export type DiffResult =
    | { ok: true; value: readonly DiffRow[] }
    | { ok: false; code: "input-too-large" | "too-many-lines" | "complexity-limit" };

export function compareTextLines(before: string, after: string): DiffResult {
    const encoder = new TextEncoder();
    if (encoder.encode(before).length > DIFF_MAX_SIDE_BYTES ||
        encoder.encode(after).length > DIFF_MAX_SIDE_BYTES) {
        return { ok: false, code: "input-too-large" };
    }

    const beforeLines = before.replace(/\r\n?/g, "\n").split("\n");
    const afterLines = after.replace(/\r\n?/g, "\n").split("\n");
    const beforeCount = beforeLines.length;
    const afterCount = afterLines.length;
    if (beforeCount > DIFF_MAX_LINES_PER_SIDE || afterCount > DIFF_MAX_LINES_PER_SIDE) {
        return { ok: false, code: "too-many-lines" };
    }

    const stride = afterCount + 1;
    const cells = (beforeCount + 1) * stride;
    // The line limits already imply at most 601 × 601 cells.
    if (cells > DIFF_MAX_MATRIX_CELLS) {
        return { ok: false, code: "complexity-limit" };
    }

    const score = new Uint16Array(cells);
    for (let i = beforeCount - 1; i >= 0; i--) {
        for (let j = afterCount - 1; j >= 0; j--) {
            const cell = i * stride + j;
            score[cell] = beforeLines[i] === afterLines[j]
                ? 1 + score[cell + stride + 1]
                : Math.max(score[cell + stride], score[cell + 1]);
        }
    }

    const rows: DiffRow[] = [];
    let i = 0;
    let j = 0;
    while (i < beforeCount && j < afterCount) {
        const cell = i * stride + j;
        if (beforeLines[i] === afterLines[j]) {
            rows.push({ kind: "equal", text: beforeLines[i], beforeLine: i + 1, afterLine: j + 1 });
            i++;
            j++;
        } else if (score[cell + stride] >= score[cell + 1]) {
            rows.push({ kind: "delete", text: beforeLines[i], beforeLine: i + 1, afterLine: null });
            i++;
        } else {
            rows.push({ kind: "insert", text: afterLines[j], beforeLine: null, afterLine: j + 1 });
            j++;
        }
    }
    for (; i < beforeCount; i++) {
        rows.push({ kind: "delete", text: beforeLines[i], beforeLine: i + 1, afterLine: null });
    }
    for (; j < afterCount; j++) {
        rows.push({ kind: "insert", text: afterLines[j], beforeLine: null, afterLine: j + 1 });
    }
    return { ok: true, value: rows };
}
