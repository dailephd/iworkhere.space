import Link from "next/link";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
    title: "About",
    description: "Learn about iworkhere.space, its browser-based tools for files and data, local processing, and the company behind the site.",
    canonicalPath: "/about",
});

const linkStyle = "rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]";

export default function AboutPage() {
    return (
        <article className="max-w-3xl space-y-8 text-text [&_p]:leading-7">
            <header className="space-y-3">
                <h1 className="text-2xl font-semibold">About iworkhere.space</h1>
                <p>Use iworkhere.space to merge PDFs, resize photos, format JSON or convert measurements in your browser. There is nothing to install.</p>
            </header>

            <section aria-labelledby="about-tools" className="space-y-3">
                <h2 id="about-tools" className="text-xl font-semibold">Finding a tool</h2>
                <p>Search <Link className={linkStyle} href="/discover">All tools</Link> by task or file type. For example, search for PDF to find tools for combining files or extracting pages.</p>
            </section>

            <section aria-labelledby="about-browser" className="space-y-3">
                <h2 id="about-browser" className="text-xl font-semibold">Working in your browser</h2>
                <p>The tools process files on your device. Some tools download resources, and the calculator can include your expression in a shareable URL. Large files can take longer to process, especially on a phone. Check the tool’s limits before you start.</p>
                <p>The HEIC Converter uses third-party decoder software. See the <a className={linkStyle} href="/licenses/heic-to-1.5.2-rebuild.2/NOTICE.txt">HEIC decoder licenses</a>.</p>
                <p>See our <Link className={linkStyle} href="/privacy">Privacy Policy</Link> for details about browser storage, analytics and messages you send us.</p>
            </section>

            <section aria-labelledby="about-publisher" className="space-y-3">
                <h2 id="about-publisher" className="text-xl font-semibold">About the publisher</h2>
                <p>iworkhere.space is developed and maintained by dailephd LLC.</p>
                <p>To suggest a tool or tell us about a problem, <Link className={linkStyle} href="/contact">contact us</Link>.</p>
            </section>
        </article>
    );
}
