import Link from "next/link";
import { PageHeader } from "@/component/common/PageHeader";
import { GuideInstructions } from "@/component/content/GuideInstructions";
import { buildPageMetadata } from "@/lib/seo";
import { getAllGuideNode, GUIDE_TOPIC } from "@/module/content/toolFinder";
import { ToolFinderClient } from "@/module/content/ToolFinderClient";
import type { GuideResolvedTarget } from "@/module/content/ToolFinderClient";
import { getToolByIdList } from "@/module/tool/metadata";
import { getOperationalWorkflow } from "@/module/workflow/registry";

const HUB_TITLE = "Find the Right Tool or Workflow";
const HUB_DESCRIPTION = "Choose a task to find a tool or workflow for your files, text or calculations.";

export const metadata = buildPageMetadata({ title: HUB_TITLE, description: HUB_DESCRIPTION, canonicalPath: "/guide" });

/* Resolves every recommendation through the tool and workflow registries. A target the registries cannot supply is a contract violation, never silently omitted. */
function resolveTarget(): GuideResolvedTarget[] {
    return getAllGuideNode().flatMap((node): GuideResolvedTarget[] => {
        if (node.kind !== "recommendation") return [];
        if (node.target.kind === "tool") {
            const [tool] = getToolByIdList([node.target.toolId]);
            if (!tool) throw new Error(`Guide node ${node.id} names an unregistered tool: ${node.target.toolId}`);
            return [{ nodeId: node.id, kind: "tool", label: tool.name, href: tool.seo.canonicalPath, rationale: node.rationale, guidance: node.guidance }];
        }
        const workflow = getOperationalWorkflow(node.target.workflowSlug);
        if (!workflow) throw new Error(`Guide node ${node.id} names a workflow that is not operational: ${node.target.workflowSlug}`);
        return [{ nodeId: node.id, kind: "workflow", label: workflow.title, href: workflow.canonicalPath, rationale: node.rationale }];
    });
}

export default function GuideHubPage() {
    const resolvedTarget = resolveTarget();
    return (
        <div className="min-w-0 space-y-6">
            <PageHeader title={HUB_TITLE} description="Choose a category to narrow down the options.">
                <p className="text-sm text-text-muted">The guide works without opening a file. Learn about site analytics in our <Link href="/privacy" className="underline underline-offset-4 hover:no-underline">Privacy Policy</Link>.</p>
            </PageHeader>
            <ToolFinderClient node={getAllGuideNode()} resolvedTarget={resolvedTarget} />
            <p className="text-sm text-text-muted">
                Prefer to browse? See <Link href="/discover" className="underline underline-offset-4 hover:no-underline">all tools</Link> or <Link href="/workflows" className="underline underline-offset-4 hover:no-underline">workflows</Link>.
            </p>
            <section aria-labelledby="practical-guides-heading" className="tool-work min-w-0 space-y-4">
                <h2 id="practical-guides-heading" className="text-xl font-semibold text-text">Practical guides</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(GUIDE_TOPIC).map(([topic, title]) => (
                        <section key={topic} className="tool-preview min-w-0 space-y-2">
                            <h3 className="font-semibold text-text">{title}</h3>
                            {resolvedTarget.map(({ nodeId, guidance, label, href, rationale }) => guidance?.topic === topic && (
                                <details key={nodeId}>
                                    <summary className="min-h-11 cursor-pointer rounded-sm py-3 text-sm font-medium text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">{guidance.title}</summary>
                                    <div className="space-y-2 pb-3">
                                        <p className="text-sm text-text-muted">{rationale}</p>
                                        <GuideInstructions guidance={guidance} />
                                        <Link href={href} prefetch={false} className="tool-action-secondary">Open {label}</Link>
                                    </div>
                                </details>
                            ))}
                        </section>
                    ))}
                </div>
            </section>
        </div>
    );
}
