import { readImageFileFormat } from "./imageFile.client";
import { type ImageFileFormat } from "./imageFile";
import {
    BACKGROUND_REMOVAL_DECODE_OPTIONS, BACKGROUND_REMOVAL_ENVELOPE,
    readBackgroundRemovalHeader, sameBackgroundRemovalDimension, validateBackgroundRemovalSource, verifyBackgroundRemovalPng,
    type BackgroundRemovalDimension, type BackgroundRemovalEnvelope,
} from "./backgroundRemoval";
import {
    ADVANCED_BACKGROUND_REMOVAL_PHASES, BACKGROUND_REMOVAL_PHASES, readBackgroundRemovalEditableReply,
    readBackgroundRemovalPacketId, readBackgroundRemovalWorkerReply, validBackgroundRemovalSourceId,
    type AdvancedBackgroundRemovalPhase, type BackgroundRemovalEditablePayload, type BackgroundRemovalEditableRequest,
    type BackgroundRemovalErrorCode, type BackgroundRemovalPhase, type BackgroundRemovalWorkerRequest,
} from "./backgroundRemoval.workerType";

export interface BackgroundRemovalSelection {
    readonly file: File;
    readonly format: ImageFileFormat;
    readonly dimension: BackgroundRemovalDimension;
}
export type BackgroundRemovalSelectionResult = { kind: "selected"; source: BackgroundRemovalSelection }
    | { kind: "failure"; code: BackgroundRemovalErrorCode } | { kind: "cancelled" };
export type BackgroundRemovalResult = { kind: "png"; png: Blob; dimension: BackgroundRemovalDimension }
    | { kind: "no-object" } | { kind: "failure"; code: BackgroundRemovalErrorCode } | { kind: "cancelled" };
type BackgroundRemovalReleased = "available" | "reload-required";
export interface BackgroundRemovalOperation {
    readonly result: Promise<BackgroundRemovalResult>;
    readonly capacity: Promise<BackgroundRemovalReleased>;
    cancel(): void;
    dispose(): void;
}
export type BackgroundRemovalEditableResult = Omit<BackgroundRemovalEditablePayload, "width" | "height"> & {
    kind: "editable"; dimension: BackgroundRemovalDimension;
} | Exclude<BackgroundRemovalResult, { kind: "png" }>;
export interface BackgroundRemovalEditableOperation extends Omit<BackgroundRemovalOperation, "result"> {
    readonly result: Promise<BackgroundRemovalEditableResult>;
}
export type BackgroundRemovalCapacity = BackgroundRemovalReleased | "active" | "draining";

const CANCELLATION_GRACE_MS = 10_000;
const ENVELOPE = BACKGROUND_REMOVAL_ENVELOPE;
const CANCELLED = { kind: "cancelled" } as const;

export async function inspectBackgroundRemovalSource(file: File, envelope: BackgroundRemovalEnvelope,
    signal: AbortSignal): Promise<BackgroundRemovalSelectionResult> {
    if (signal.aborted) return CANCELLED;
    const header = await readBackgroundRemovalHeader(file, envelope, signal, readImageFileFormat);
    if (signal.aborted) return CANCELLED;
    if (header.kind === "failure") return header;
    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await createImageBitmap(file, BACKGROUND_REMOVAL_DECODE_OPTIONS);
        if (signal.aborted) return CANCELLED;
        const dimension = { width: bitmap.width, height: bitmap.height };
        if (!sameBackgroundRemovalDimension(header.dimension, dimension)
            || validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") {
            return { kind: "failure", code: "dimension" };
        }
        return { kind: "selected", source: { file, format: header.format, dimension } };
    } catch {
        return signal.aborted ? CANCELLED : { kind: "failure", code: "decode" };
    } finally {
        bitmap?.close();
    }
}

let slot: symbol | undefined;
let capacityState: BackgroundRemovalCapacity = "available";
let nextId = 0;
const listeners = new Set<() => void>();

function publishCapacity(state: BackgroundRemovalCapacity) {
    if (state === capacityState) return;
    capacityState = state;
    for (const listener of listeners) listener();
}
export function getBackgroundRemovalCapacity(): BackgroundRemovalCapacity { return capacityState }
export function getBackgroundRemovalServerCapacity(): BackgroundRemovalCapacity { return "available" }
export function subscribeBackgroundRemovalCapacity(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener) };
}

function unavailable(code: BackgroundRemovalErrorCode, capacity: BackgroundRemovalReleased): BackgroundRemovalOperation & BackgroundRemovalEditableOperation {
    return { result: Promise.resolve({ kind: "failure", code }), capacity: Promise.resolve(capacity), cancel() {}, dispose() {} };
}

export function startBackgroundRemoval(selection: BackgroundRemovalSelection,
    onPhase: (phase: BackgroundRemovalPhase) => void): BackgroundRemovalOperation {
    return start(selection, { type: "run", onPhase });
}

export function startBackgroundRemovalEditable(selection: BackgroundRemovalSelection, sourceId: string,
    onPhase: (phase: AdvancedBackgroundRemovalPhase) => void): BackgroundRemovalEditableOperation {
    if (!validBackgroundRemovalSourceId(sourceId)) return unavailable("protocol", "available");
    return start(selection, { type: "run-editable", sourceId, onPhase });
}

type BasicRun = { type: "run"; onPhase: (phase: BackgroundRemovalPhase) => void };
type EditableRun = { type: "run-editable"; sourceId: string; onPhase: (phase: AdvancedBackgroundRemovalPhase) => void };
type OperationResult = BackgroundRemovalResult | BackgroundRemovalEditableResult;

function start(selection: BackgroundRemovalSelection, run: BasicRun): BackgroundRemovalOperation;
function start(selection: BackgroundRemovalSelection, run: EditableRun): BackgroundRemovalEditableOperation;
function start(selection: BackgroundRemovalSelection, run: BasicRun | EditableRun): Omit<BackgroundRemovalOperation, "result"> & {
    result: Promise<OperationResult>;
} {
    if (slot || capacityState === "reload-required") {
        return unavailable("busy", capacityState === "reload-required" ? "reload-required" : "available");
    }
    const { file, format } = selection;
    const dimension = { width: selection.dimension.width, height: selection.dimension.height };
    if (!(file instanceof File) || !["jpeg", "png", "webp"].includes(format)) return unavailable("format", "available");
    if (file.size < 1) return unavailable("empty", "available");
    if (file.size > ENVELOPE.maxSourceBytes) return unavailable("source-limit", "available");
    if (validateBackgroundRemovalSource(dimension, null, ENVELOPE).kind === "failure") return unavailable("dimension", "available");

    const owner = Symbol();
    slot = owner;
    const id = ++nextId;
    const deadline = performance.now() + ENVELOPE.deadlineMs;
    const verification = new AbortController();
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let graceEnd: number | undefined;
    let state: "starting" | "running" | "draining" | "verifying" | "complete" = "starting";
    let phaseIndex = -1;
    let settled = false;
    let resolveResult!: (result: OperationResult) => void;
    let resolveCapacity!: (capacity: BackgroundRemovalReleased) => void;
    const result = new Promise<OperationResult>(resolve => { resolveResult = resolve });
    const capacity = new Promise<BackgroundRemovalReleased>(resolve => { resolveCapacity = resolve });

    function settle(outcome: OperationResult) {
        if (!settled) {
            settled = true;
            resolveResult(outcome);
        }
    }

    function disposeWorker(): boolean {
        if (!worker) return true;
        const previous = worker;
        worker = undefined;
        previous.onmessage = previous.onerror = previous.onmessageerror = null;
        try {
            previous.terminate();
            return true;
        } catch {
            return false;
        }
    }

    function complete(outcome: OperationResult, released: BackgroundRemovalReleased) {
        if (slot !== owner || state === "complete") return;
        state = "complete";
        clearTimeout(timer);
        verification.abort();
        const terminal = disposeWorker() ? released : "reload-required";
        slot = undefined;
        settle(outcome.kind === "editable" && terminal !== "available" ? { kind: "failure", code: "cleanup" } : outcome);
        resolveCapacity(terminal);
        publishCapacity(terminal);
    }

    function expire() {
        const expired = state === "verifying" ? "verification-deadline" : "deadline";
        const released = state === "verifying" || state === "starting" ? "available" : "reload-required";
        complete({ kind: "failure", code: expired }, released);
    }

    function scheduleStop() {
        clearTimeout(timer);
        const remaining = Math.min(deadline, graceEnd ?? deadline) - performance.now();
        timer = setTimeout(() => {
            if (Math.min(deadline, graceEnd ?? deadline) > performance.now()) scheduleStop();
            else expire();
        }, Math.max(0, Math.ceil(remaining)));
    }

    function cancel() {
        if (slot !== owner || state === "complete" || state === "draining") return;
        if (performance.now() >= deadline) {
            expire();
            return;
        }
        if (state === "starting" || state === "verifying") {
            complete(CANCELLED, "available");
            return;
        }
        state = "draining";
        graceEnd = Math.min(deadline, performance.now() + CANCELLATION_GRACE_MS);
        settle(CANCELLED);
        publishCapacity("draining");
        scheduleStop();
        try {
            worker?.postMessage({ id, type: "cancel" } satisfies BackgroundRemovalWorkerRequest);
        } catch {
            complete(CANCELLED, "reload-required");
        }
    }

    function dispose() {
        if (slot !== owner || state === "complete") return;
        complete(CANCELLED, state === "starting" || state === "verifying" ? "available" : "reload-required");
    }

    async function acceptPng(png: Blob) {
        try {
            const checked = await verifyBackgroundRemovalPng(png, dimension, ENVELOPE, verification.signal);
            if (slot !== owner || state !== "verifying") return;
            if (performance.now() >= deadline) { expire(); return }
            complete(checked.kind === "png" ? { kind: "png", png: checked.blob, dimension } : checked, "available");
        } catch {
            complete({ kind: "failure", code: "output-invalid" }, "available");
        }
    }

    function receive({ data }: MessageEvent<unknown>) {
        if (slot !== owner || (state !== "running" && state !== "draining")) return;
        if (performance.now() >= Math.min(deadline, graceEnd ?? deadline)) { expire(); return }
        if (readBackgroundRemovalPacketId(data) !== id) return;
        const reply = run.type === "run-editable"
            ? readBackgroundRemovalEditableReply(data, run.sourceId, ENVELOPE) : readBackgroundRemovalWorkerReply(data, ENVELOPE);
        if (!reply) {
            complete({ kind: "failure", code: "protocol" }, "reload-required");
            return;
        }
        if (reply.type === "phase") {
            if (state === "draining") return;
            const phases: readonly string[] = run.type === "run-editable" ? ADVANCED_BACKGROUND_REMOVAL_PHASES : BACKGROUND_REMOVAL_PHASES;
            const index = phases.indexOf(reply.phase);
            if (index <= phaseIndex && run.type === "run") return;
            if (index !== phaseIndex + 1) { complete({ kind: "failure", code: "protocol" }, "reload-required"); return }
            phaseIndex = index;
            if (run.type === "run-editable" && reply.phase !== "encode") run.onPhase(reply.phase);
            else if (run.type === "run" && reply.phase !== "mask") run.onPhase(reply.phase);
            return;
        }
        if (!reply.cleanupAttested) {
            complete({ kind: "failure", code: "cleanup" }, "reload-required");
            return;
        }
        if (state === "draining") {
            complete(CANCELLED, "available");
            return;
        }
        if (reply.type === "failed") {
            complete({ kind: "failure", code: reply.code }, "available");
            return;
        }
        if (reply.type === "no-object" && phaseIndex === 2) {
            complete({ kind: "no-object" }, "available");
            return;
        }
        if ((reply.type !== "result" && reply.type !== "editable-result") || phaseIndex !== 3) {
            complete({ kind: "failure", code: "protocol" }, "reload-required");
            return;
        }
        if (!sameBackgroundRemovalDimension(dimension, reply)) {
            complete({ kind: "failure", code: "output-invalid" }, "available");
            return;
        }
        if (reply.type === "editable-result") {
            complete({ kind: "editable", sourceId: reply.sourceId, dimension, sourceRgba: reply.sourceRgba, baseMask: reply.baseMask }, "available");
            return;
        }
        state = "verifying";
        if (!disposeWorker()) {
            complete({ kind: "failure", code: "cleanup" }, "reload-required");
            return;
        }
        void acceptPng(reply.png);
    }

    function startup() {
        if (slot !== owner || state !== "starting") return;
        if (performance.now() >= deadline) { expire(); return }
        try {
            worker = new Worker("/vendor/background-removal-worker/0.11.0/worker.mjs", { type: "module" });
        } catch {
            complete({ kind: "failure", code: "worker-startup" }, "available");
            return;
        }
        state = "running";
        worker.onmessage = receive;
        worker.onerror = event => {
            event.preventDefault();
            complete({ kind: "failure", code: "worker-runtime" }, "reload-required");
        };
        worker.onmessageerror = () => complete({ kind: "failure", code: "worker-runtime" }, "reload-required");
        try {
            const request: BackgroundRemovalWorkerRequest | BackgroundRemovalEditableRequest = run.type === "run-editable"
                ? { id, type: run.type, source: file, sourceId: run.sourceId } : { id, type: run.type, source: file };
            worker.postMessage(request);
        } catch {
            complete({ kind: "failure", code: "worker-runtime" }, "reload-required");
        }
    }

    publishCapacity("active");
    scheduleStop();
    queueMicrotask(startup);
    return { result, capacity, cancel, dispose };
}
