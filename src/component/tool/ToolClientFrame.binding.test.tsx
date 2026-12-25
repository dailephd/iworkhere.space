/** @vitest-environment jsdom */
import React, { Suspense, act, lazy } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ToolComponentProp } from "@/module/tool/type";
import { ToolClientFrame } from "./ToolClientFrame";
import { ToolErrorBoundary } from "./ToolErrorBoundary";
import { captureError, trackEvent } from "@/module/observability";
import { reportClientErrorMetric } from "@/module/observability/errorMetric.client";

const binding = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock("next/navigation", () => ({
    useRouter: () => ({ replace: vi.fn() }),
    usePathname: () => "/tool/example",
    useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/module/observability", () => ({ captureError: vi.fn(), logEvent: vi.fn(), trackEvent: vi.fn() }));
vi.mock("@/module/observability/errorMetric.client", () => ({ reportClientErrorMetric: vi.fn() }));
vi.mock("@/module/tool/componentRegistry.client", () => ({ resolveToolComponent: binding.resolve }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function Loaded({ toolId }: ToolComponentProp) {
    return <output>{`loaded:${toolId}`}</output>;
}

function renderInBoundary(toolId: string) {
    return act(async () => {
        root.render(
            <ToolErrorBoundary toolId={toolId}>
                <Suspense fallback={<span>loading</span>}>
                    <ToolClientFrame toolId={toolId} />
                </Suspense>
            </ToolErrorBoundary>,
        );
    });
}

it("renders the implementation bound to the tool id and opens the tool once", async () => {
    binding.resolve.mockReturnValue(Loaded);
    await renderInBoundary("bound-tool");
    expect(host.textContent).toBe("loaded:bound-tool");
    expect(binding.resolve).toHaveBeenCalledWith("bound-tool");
    expect(vi.mocked(trackEvent).mock.calls.filter(call => call[0] === "tool_opened")).toHaveLength(1);
});

it("shows the controlled error state and renders no fallback tool for an unbound id", async () => {
    binding.resolve.mockReturnValue(undefined);
    await renderInBoundary("unbound-tool");
    expect(host.textContent).toContain("Something went wrong");
    expect(host.textContent).not.toContain("loaded:");
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ toolId: "unbound-tool", boundary: "ToolErrorBoundary", failureCategory: "tool-render-error" }));
    expect(reportClientErrorMetric).toHaveBeenCalledWith(expect.any(Error), { failureCategory: "tool-render-error", toolId: "unbound-tool" });
});

it("routes a rejected implementation load to the same controlled error state", async () => {
    const failing = lazy<React.ComponentType<ToolComponentProp>>(() => Promise.reject(new Error("chunk failed")));
    binding.resolve.mockReturnValue(failing);
    await renderInBoundary("failing-tool");
    await act(async () => { await Promise.resolve(); });
    expect(host.textContent).toContain("Something went wrong");
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: "chunk failed" }), expect.objectContaining({ toolId: "failing-tool", boundary: "ToolErrorBoundary" }));
});

it("keeps the injected component seam ahead of the resolver", async () => {
    binding.resolve.mockReturnValue(undefined);
    await act(async () => {
        root.render(<ToolClientFrame toolId="seam-tool" ToolComponent={Loaded} />);
    });
    expect(host.textContent).toBe("loaded:seam-tool");
    expect(binding.resolve).not.toHaveBeenCalled();
});
