import { describe, expect, it } from "vitest";
import { acquisitionCategory, classifyTraffic, deploymentEnvironment } from "./classification.server";
import { canonicalMetricPath, isMetricRequest } from "./metric";
import { getAllOperationalWorkflow } from "@/module/workflow/registry";

const base = { schemaVersion: 2, activityContext: "ordinary", pathname: "/", timestamp: "2026-10-01T00:00:00Z" } as const;

describe("versioned measurement", () => {
    it("accepts canonical tool and workflow identities and rejects version or identity drift", () => {
        const tool = { ...base, type: "analytic-event", event: "tool_execution_succeeded", prop: { toolId: "image-resizer", slug: "image-resizer" } };
        const workflowId = getAllOperationalWorkflow()[0].slug;
        const workflow = { ...base, type: "analytic-event", event: "workflow_execution_failed", prop: { workflowId } };
        expect(isMetricRequest(tool)).toBe(true);
        expect(isMetricRequest(workflow)).toBe(true);
        for (const body of [
            { ...tool, schemaVersion: 1 }, { ...tool, schemaVersion: 3 }, { ...tool, activityContext: undefined },
            { ...tool, event: "tool_executed" }, { ...tool, prop: { ...tool.prop, slug: "calculator" } },
            { ...workflow, prop: { workflowId: "unregistered" } },
            { ...workflow, prop: { ...workflow.prop, toolId: "image-resizer" } },
            { ...workflow, trafficClass: "owner" }, { ...workflow, deploymentEnvironment: "production" },
        ]) expect(isMetricRequest(body)).toBe(false);
        expect(canonicalMetricPath("/tool/calculator?secret=1#value")).toBe("/tool/calculator");
        expect(canonicalMetricPath("/private-segment")).toBe("/__unknown");
    });

    it("requires a supported and consistent environment declaration", () => {
        expect(deploymentEnvironment(undefined, "production")).toBe("unknown");
        expect(deploymentEnvironment(undefined, "development")).toBe("development");
        expect(deploymentEnvironment("staging", "production")).toBe("unknown");
        expect(deploymentEnvironment("production", "development")).toBe("unknown");
        expect(deploymentEnvironment("production", "production", "0")).toBe("unknown");
        expect(deploymentEnvironment(undefined, "development", "1")).toBe("unknown");
        expect(deploymentEnvironment("preview", "production")).toBe("preview");
        expect(deploymentEnvironment("production", "production")).toBe("production");
        expect(classifyTraffic("production", "owner")).toBe("owner");
        expect(classifyTraffic("production", "synthetic")).toBe("automated_test");
        expect(classifyTraffic("production", "test")).toBe("automated_test");
        expect(classifyTraffic("production", "ordinary")).toBe("external_candidate");
        expect(classifyTraffic("production", "unknown")).toBe("unknown");
        expect(classifyTraffic("unknown", "ordinary")).toBe("unknown");
        expect(classifyTraffic("preview", "unknown")).toBe("preview");
        expect(classifyTraffic("development", "owner")).toBe("development");
    });

    it("recognizes DNS label boundaries only for initial version 2 referrals", () => {
        const nav = { ...base, type: "navigation", navigationType: "initial" } as const;
        expect(acquisitionCategory({ ...nav, referrerHostname: "WWW.GOOGLE.COM" })).toBe("search_referral");
        expect(acquisitionCategory({ ...nav, referrerHostname: "notgoogle.com" })).toBe("external_referral");
        expect(acquisitionCategory({ ...nav, referrerHostname: "google.com.example" })).toBe("external_referral");
        expect(acquisitionCategory({ ...nav, referrerHostname: "iworkhere.space" })).toBe("internal_referral");
        expect(acquisitionCategory(nav)).toBe("no_referrer");
        expect(acquisitionCategory({ ...nav, navigationType: "replace" })).toBe("not_applicable");
        expect(acquisitionCategory({ ...nav, schemaVersion: undefined, activityContext: undefined })).toBe("unknown");
    });
});
