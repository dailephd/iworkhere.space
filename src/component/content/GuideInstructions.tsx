import type { GuidePracticalGuidance } from "@/module/content/toolFinder";

export function GuideInstructions({ guidance }: { guidance: GuidePracticalGuidance }) {
    return (
        <div className="space-y-2 text-sm text-text">
            {guidance.mode && <p><strong>Mode</strong> {guidance.mode}</p>}
            <ol className="list-decimal space-y-1 ps-5">
                {guidance.step.map(instruction => <li key={instruction}>{instruction}</li>)}
            </ol>
            <p><strong>Try it.</strong> {guidance.example}</p>
            <p><strong>Check the output.</strong> {guidance.check}</p>
            <p><strong>Limits.</strong> {guidance.limit}</p>
        </div>
    );
}
