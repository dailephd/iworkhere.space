/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { BackgroundMaskEditor } from "./BackgroundMaskEditor";

it("moves the keyboard brush in source pixels and commits one dab via Enter", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onStroke = vi.fn();
    const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const preview = { width: 20, height: 20, data: new Uint8ClampedArray(1600) } as ImageData;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
        await act(async () => {
            root.render(<BackgroundMaskEditor preview={preview} width={20} height={20} radius={2} zoom={1}
                disabled={false} onStroke={onStroke} mapPoint={() => null} />);
        });
        const editor = host.querySelector('[role="group"]')!;
        await act(async () => { editor.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
        await act(async () => { editor.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true })); });
        await act(async () => { editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
        expect(onStroke).toHaveBeenCalledExactlyOnceWith([{ x: 1.5, y: 10.5 }]);
    } finally {
        await act(async () => root.unmount());
        context.mockRestore();
        vi.unstubAllGlobals();
        host.remove();
    }
});
