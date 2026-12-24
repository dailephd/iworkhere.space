export interface SitePublisher {
    legalName: string;
    productName: string;
}

export interface SiteContactInformation {
    purpose: string;
    reportDistinction: string;
}

export interface SiteInformationOption {
    /** True only when the footer Report Issues control is actually rendered (NEXT_PUBLIC_SUPPORT_ENABLED). */
    reportControlVisible?: boolean;
}

export interface SiteInformation {
    publisher: SitePublisher;
    contact: SiteContactInformation;
}

/*
 * Publisher identity and Contact copy. The publisher name is the footer identity and the contact statement
 * follows the released privacy policy. It deliberately holds no address, phone number, biography, staffing,
 * testimonial or response-time claim, and never the operator inbox. The /about page holds its own approved copy.
 */
export function getSiteInformation(option: SiteInformationOption = {}): SiteInformation {
    return {
        publisher: { legalName: "dailephd LLC", productName: "iworkhere.space" },
        contact: {
            purpose: "Send us a question, feedback or a suggestion.",
            reportDistinction: option.reportControlVisible
                ? "For a problem with a tool, select Report Issues in the footer. You can also email us here."
                : "If you need help with a tool, include its name and describe what happened.",
        },
    };
}
