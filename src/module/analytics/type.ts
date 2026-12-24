export const activityContextList = ["ordinary", "owner", "test", "synthetic", "unknown"] as const;
export type ActivityContext = typeof activityContextList[number];

export const legacyAnalyticEventList = ["tool_opened", "tool_executed", "tool_result_copied", "tool_mode_changed"] as const;
export const toolMeasurementEventList = [
    "tool_opened", "tool_interacted", "tool_execution_attempted", "tool_execution_succeeded",
    "tool_execution_failed", "tool_calculation_ready", "tool_result_copied",
    "tool_result_download_requested", "tool_mode_changed",
] as const;
export const workflowMeasurementEventList = [
    "workflow_opened", "workflow_interacted", "workflow_execution_attempted",
    "workflow_execution_succeeded", "workflow_execution_failed", "workflow_result_copied",
    "workflow_result_download_requested",
] as const;

export type LegacyAnalyticEventName = typeof legacyAnalyticEventList[number];
export type ToolMeasurementEventName = typeof toolMeasurementEventList[number];
export type WorkflowMeasurementEventName = typeof workflowMeasurementEventList[number];

export interface ToolMeasurementIdentity { toolId: string; slug: string }
export interface WorkflowMeasurementIdentity { workflowId: string }

export type AnalyticEventProp =
    & Record<Exclude<ToolMeasurementEventName, "tool_mode_changed"> | "tool_executed", ToolMeasurementIdentity>
    & Record<WorkflowMeasurementEventName, WorkflowMeasurementIdentity>
    & { tool_mode_changed: ToolMeasurementIdentity & { mode: string } };

export type AnalyticEventName = keyof AnalyticEventProp;

export interface AnalyticProvider {
    track<E extends AnalyticEventName>(event: E, prop: AnalyticEventProp[E]): void
    identify(id: string): void
    enable(): void
    disable(): void
}
