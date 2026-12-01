import type { ReactElement } from "react";

export function TinyAdzSlot({ placement }: { placement: "right" | "footer" }): ReactElement {
    return (
        <div data-tinyadz-placement={placement} role="region" aria-label="Advertisement" className="min-w-0 max-w-full overflow-hidden">
            <p className="mb-1 text-center text-xs text-text-muted">Advertisement</p>
            <div ta-ad-container="" className="max-w-full overflow-hidden" />
        </div>
    );
}
