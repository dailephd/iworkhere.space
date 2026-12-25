import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
    title: "Privacy Policy",
    description: "How iworkhere.space handles tool inputs, local storage, site measurements, diagnostics, analytics and advertising choices.",
    canonicalPath: "/privacy",
});

const linkStyle = "rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]";

/* scroll-mt clears the fixed header; tabIndex -1 lets an in-page link move keyboard focus to the section heading. */
const headingClass = "scroll-mt-24 text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]";

const sectionList = [
    { id: "privacy-tool-inputs", title: "Tool inputs and local processing" },
    { id: "privacy-browser-storage", title: "Browser storage and offline use" },
    { id: "privacy-measurements", title: "Site measurements and diagnostics" },
    { id: "privacy-reports", title: "Problem reports and suggestions" },
    { id: "privacy-contact", title: "Contact Us messages" },
    { id: "privacy-providers", title: "Vercel Web Analytics and service providers" },
    { id: "privacy-advertising", title: "Google advertising and your choices" },
    { id: "privacy-choices", title: "Your browser choices and policy updates" },
];

export default function PrivacyPage() {
    return (
        <article className="max-w-3xl space-y-8 text-text [&_p]:leading-7">
            <header className="space-y-2">
                <h1 className="text-2xl font-semibold">Privacy Policy</h1>
                <p>dailephd LLC operates iworkhere.space. We collect information about how the site works and receive any messages you send us.</p>
            </header>

            <nav aria-label="On this page" className="space-y-2 rounded-xl border border-card-border bg-card-bg p-4">
                <p className="text-sm font-semibold text-text">On this page</p>
                <ol className="list-decimal space-y-1 pl-5">
                    {sectionList.map((section) => (
                        <li key={section.id}><a className={linkStyle} href={`#${section.id}`}>{section.title}</a></li>
                    ))}
                </ol>
            </nav>

            <section className="space-y-3">
                <h2 id="privacy-tool-inputs" tabIndex={-1} className={headingClass}>Tool inputs and local processing</h2>
                <p>Your files, text and calculations stay in your browser while you use the tools. Our analytics and diagnostics exclude inputs, filenames and results. Some tools download resources. Currency Converter, for example, requests European Central Bank rates without sending your amount.</p>
                <p>Check the address bar before sharing a link. Some tools include values in the URL, such as a calculator expression. Your browser may save the address in its history or send it to the server when opening the page. Keep sensitive information out of shareable links.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-browser-storage" tabIndex={-1} className={headingClass}>Browser storage and offline use</h2>
                <p>Your browser can remember your theme, up to ten recently used tool names and a preference that marks activity as internal. For offline use, it saves some pages and resources on your device. The offline cache excludes requests that include query strings, such as links with calculator expressions.</p>
                <p>Clear site data in your browser to remove these preferences and offline copies. Blocking local storage may prevent the site from remembering your choices.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-measurements" tabIndex={-1} className={headingClass}>Site measurements and diagnostics</h2>
                <p>We measure which pages and tools people use, when they perform actions such as calculations or downloads, and how quickly pages respond. We may record the time, page path, referring website, navigation type and a screen size category. We distinguish likely public visits from internal use, tests, known automation and activity we cannot classify.</p>
                <p>To investigate failures, we collect shortened error messages and stack traces showing where a problem occurred. Reports may include the time, page, tool, browser version, window size, display scale, connection status, page visibility and software version. We redact potentially sensitive details.</p>
                <p>Vercel hosts the site and Neon stores measurements and diagnostics. Our own reports exclude IP addresses, cookies, sign-in details, URL query strings and fragments. We use no tracking cookies for these measurements. Hosting and network providers process connection details, including IP addresses, to deliver and protect the site.</p>
                <p>We remove individual measurements older than 90 days once we have included them in daily totals. We keep unprocessed records until then and daily totals indefinitely. We remove detailed database diagnostics after 30 days. Hosting logs and Vercel Web Analytics follow separate retention rules.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-reports" tabIndex={-1} className={headingClass}>Problem reports and suggestions</h2>
                <p>If the Report Issues form is available, you can send a description, category, affected tool and optional examples or expected results. We include the page path without query strings or fragments. We save your email only if you provide it and agree to follow-up. Leave out passwords, private records, files and tool inputs.</p>
                <p>We store reports separately in Neon. Cloudflare Turnstile checks for automated submissions. We verify its token without saving it with your report. A private GitHub issue and a Resend email alert contain only a reference, category, tool or page and a link for review. Neither includes your description or email address. With your permission, Resend sends you a receipt.</p>
                <p>We aim to delete report text after 180 days and contact addresses within 90 days of our last correspondence. These deletion schedules are not yet in effect. Records may remain longer. See <a className={linkStyle} href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s Privacy Policy</a>, <a className={linkStyle} href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub’s Privacy Statement</a> and <a className={linkStyle} href="https://resend.com/legal/privacy-policy">Resend’s Privacy Policy</a>.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-contact" tabIndex={-1} className={headingClass}>Contact Us messages</h2>
                <p>For privacy questions or feedback, <a className={linkStyle} href="/contact">contact us</a>. The form requires an email address, a title and your message. Leave out passwords and private documents.</p>
                <p>Vercel receives the form and Resend delivers your message to our inbox. We use your email as the reply address. Your message stays out of analytics, diagnostic logs, GitHub and the problem-report database.</p>
                <p>We have no deletion schedule for contact emails. Messages may remain in our inbox and delivery records according to the policies and settings of our email providers. The report deadlines above do not apply. See <a className={linkStyle} href="https://resend.com/legal/privacy-policy">Resend’s Privacy Policy</a>.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-providers" tabIndex={-1} className={headingClass}>Vercel Web Analytics and service providers</h2>
                <p>Vercel Web Analytics measures page views and navigation. We strip query strings and fragments from page addresses and exclude tool actions. Vercel may process the referring page, time, approximate location, operating system, browser and device type. It uses a temporary identifier derived from the request and discards visitor sessions after 24 hours.</p>
                <p>Read <a className={linkStyle} href="https://vercel.com/docs/analytics/privacy-policy">Vercel’s Web Analytics privacy documentation</a>, <a className={linkStyle} href="https://vercel.com/legal/privacy-policy">Vercel’s Privacy Policy</a> and <a className={linkStyle} href="https://neon.com/privacy-policy">Neon’s Privacy Policy</a> for details. External sites have their own privacy policies.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-advertising" tabIndex={-1} className={headingClass}>Google advertising and your choices</h2>
                <p>Google AdSense is currently disabled. If we enable ads, the following practices and choices will apply.</p>
                <p>Third-party vendors, including Google, may use advertising cookies based on prior visits to this site or other websites. These cookies allow Google and its partners to personalize ads. Other advertising networks may also use cookies.</p>
                <p>Manage or turn off personalized ads in <a className={linkStyle} href="https://adssettings.google.com/">Google Ad Settings</a>. Visit <a className={linkStyle} href="https://www.aboutads.info/">aboutads.info</a> to opt out with participating vendors. You may still see ads and receive cookies. See <a className={linkStyle} href="https://policies.google.com/technologies/ads">Google’s advertising information</a>.</p>
                <p>Ad providers may also use web beacons, IP addresses and other identifiers. Learn <a className={linkStyle} href="https://policies.google.com/technologies/partner-sites">how Google uses data from partner sites</a>.</p>
                <p>This page does not collect consent. Before serving personalized ads in the European Economic Area, the United Kingdom or Switzerland, we would use a Google-certified consent management platform.</p>
            </section>

            <section className="space-y-3">
                <h2 id="privacy-choices" tabIndex={-1} className={headingClass}>Your browser choices and policy updates</h2>
                <p>You can control cookies, cached pages and local storage in your browser. Privacy settings and content blockers may limit analytics requests. Clearing browser data does not erase information that we or our providers have already received.</p>
                <p>We will revise this page and the date above when our practices change.</p>
            </section>
        </article>
    );
}
