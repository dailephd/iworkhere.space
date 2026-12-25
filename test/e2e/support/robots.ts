/*
 * Exact robots-directive evaluation (v0.6.1 M1, DEF-01; shared in M6, DEF-16). Substring matching accepts
 * "index" inside "noindex" and cannot see an affirmative tag beside a negative one.
 */

const affirmativeRobotsToken = new Set(["index", "follow", "all"]);

// Normalized exact directive tokens: "NoIndex , nofollow" -> ["noindex", "nofollow"].
// Exact tokens keep "index" distinct from "noindex" and "follow" distinct from "nofollow".
export function robotsToken(content: string): string[] {
    return content.split(",").map(token => token.trim().toLowerCase()).filter(token => token.length > 0);
}

/** Every robots and googlebot meta content in served HTML, in order. */
export function robotsMetaContent(html: string): string[] {
    return [...html.matchAll(/<meta name="(?:robots|googlebot)" content="([^"]*)"/g)].map(match => match[1]);
}

// Every reason a missing resource's robots directives (all meta elements plus any X-Robots-Tag header)
// are not unambiguously negative. An empty result is the only acceptable outcome.
export function missingResourceRobotsViolation(directiveList: string[]): string[] {
    const token = directiveList.flatMap(robotsToken);
    const violation: string[] = [];
    if (token.length === 0) violation.push("no robots directive");
    if (!token.includes("noindex") && !token.includes("none")) violation.push("noindex missing");
    if (!token.includes("nofollow") && !token.includes("none")) violation.push("nofollow missing");
    for (const value of token) {
        if (affirmativeRobotsToken.has(value)) violation.push(`affirmative directive "${value}"`);
    }
    return violation;
}
