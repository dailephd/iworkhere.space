"use client";

import { Analytics } from "@vercel/analytics/next";
import { readActivityContext } from "@/module/analytics/activityContext.client";
import { sanitizeVercelPageView, vercelWebAnalyticsEnabled } from "@/module/analytics/vercelWebAnalytics.client";

export function VercelWebAnalytics() {
    if (!vercelWebAnalyticsEnabled()) return null;
    return <Analytics beforeSend={event => readActivityContext() === "ordinary" ? sanitizeVercelPageView(event) : null} />;
}
