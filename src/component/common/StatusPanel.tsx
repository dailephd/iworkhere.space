"use client";

import type { FunctionComponent } from "react";

export interface StatusPanelProps {
    toolCount: number;
    categoryCount: number;
}

export function readTheme(): string {
    const root = document.documentElement;
    const v = root.getAttribute("data-theme");
    if (v === "light" || v === "dark") return v;
    return "system";
}

const StatusPanel: FunctionComponent<StatusPanelProps> = function StatusPanel() {
    return <section aria-hidden="true" className="hidden" />;
};

export default StatusPanel;
