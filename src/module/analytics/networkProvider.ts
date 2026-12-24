import { toolMeasurementEventList, workflowMeasurementEventList } from "./type";
import type { AnalyticProvider } from "./type";
import { currentMeasurementContext, currentMetricContext, sendMetric } from "@/module/observability/transport.client";

export function createNetworkProvider(): AnalyticProvider {
    let enabled = true;
    return {
        track(event, prop) {
            if (!enabled) return;
            try {
                if ("workflowId" in prop) {
                    const name = workflowMeasurementEventList.find(candidate => event === candidate);
                    if (name) sendMetric({ type: "analytic-event", ...currentMeasurementContext(), event: name, prop: { workflowId: prop.workflowId } });
                    return;
                }
                const identity = { toolId: prop.toolId, slug: prop.slug };
                if (event === "tool_executed") {
                    sendMetric({ type: "analytic-event", ...currentMetricContext(), event, prop: identity });
                    return;
                }
                const name = toolMeasurementEventList.find(candidate => event === candidate);
                if (name) sendMetric({ type: "analytic-event", ...currentMeasurementContext(), event: name, prop: identity });
            } catch { /* Invalid runtime values must also fail silently. */ }
        },
        identify() { /* No identity transport. */ },
        enable() { enabled = true; },
        disable() { enabled = false; },
    };
}
