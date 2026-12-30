import Link from "next/link"
import { PageHeader } from "@/component/common/PageHeader"
import { buildPageMetadata } from "@/lib/seo"
import { getAllOperationalWorkflow } from "@/module/workflow/registry"

export const metadata = buildPageMetadata({
    title: "Workflows",
    description: "Prepare an image for upload, combine HEIC photos or documents into a PDF, or export PDF pages as images for slides.",
    canonicalPath: "/workflows",
})

/* Server composition only: workflow identity and status come from the workflow registry; nothing here processes files. */
export default function WorkflowsPage() {
    const operational = getAllOperationalWorkflow()

    return (
        <div className="space-y-8">
            <PageHeader title="Workflows" description="Workflows combine tools to complete a task, from choosing your files and settings to checking and downloading the result.">
                <p data-workflows-status className="text-sm text-text-muted">
                    {operational.length === 1 ? "One workflow is" : `${operational.length} workflows are`} available now. Your files stay in your browser throughout each step.
                </p>
            </PageHeader>

            <section aria-labelledby="workflows-available-title" className="ds-board">
                <div className="ds-section space-y-3">
                    <h2 id="workflows-available-title">Available now</h2>
                    <ul className="grid gap-3 sm:grid-cols-2">
                        {operational.map((workflow) => (
                            <li key={workflow.slug} data-available-workflow={workflow.slug} className="flex">
                                <Link href={workflow.canonicalPath} className="ds-card home-card group block w-full rounded-xl border p-4 focus-visible:outline-none">
                                    <h3 className="underline-offset-4 group-hover:underline">{workflow.title}</h3>
                                    <p>{workflow.description}</p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section aria-labelledby="workflows-alternative-title" className="space-y-2">
                <h2 id="workflows-alternative-title" className="text-xl font-semibold text-[var(--text)]">Other ways to find a tool</h2>
                <ul className="list-disc space-y-1 pl-5 text-[var(--text-muted)]">
                    <li><Link href="/discover" className="underline underline-offset-4 hover:no-underline">Browse all individual tools</Link>, each of which runs in your browser on its own.</li>
                    <li><Link href="/guide" className="underline underline-offset-4 hover:no-underline">Find the right tool or workflow</Link>, a short question-by-question finder that points to one tool or one of the available workflows.</li>
                </ul>
            </section>
        </div>
    )
}
