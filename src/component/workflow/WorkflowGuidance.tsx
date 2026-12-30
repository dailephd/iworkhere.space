import Link from "next/link";
import type { OperationalWorkflowGuidance } from "@/module/content/taskGuide";

interface WorkflowGuidanceProp {
    guidance: OperationalWorkflowGuidance;
    relatedTool: readonly { label: string; href: string }[];
}

export function WorkflowGuidance({ guidance, relatedTool }: WorkflowGuidanceProp) {
    return (
        <section aria-labelledby="workflow-guidance-title" className="ds-board">
            <div className="ds-section min-w-0 space-y-4">
                <h2 id="workflow-guidance-title">How to use this workflow</h2>
                <ol className="list-decimal space-y-2 pl-5">
                    {guidance.step.map(text => <li key={text}>{text}</li>)}
                </ol>
                <h3>Worked example</h3>
                <p>{guidance.example}</p>
                <h3>How to verify the output</h3>
                <ul className="list-disc space-y-2 pl-5">
                    {guidance.verification.map(text => <li key={text}>{text}</li>)}
                </ul>
                <h3>Limits to keep in mind</h3>
                <ul className="list-disc space-y-2 pl-5">
                    {guidance.limitation.map(text => <li key={text}>{text}</li>)}
                </ul>
                <h3>Related tools</h3>
                <ul className="flex flex-wrap gap-3">
                    {relatedTool.map(tool => (
                        <li key={tool.href}><Link href={tool.href} className="tool-action-secondary">{tool.label}</Link></li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
