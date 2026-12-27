import type { ToolCategory } from "./category";

/* ---- Core identifiers ---- */

export type ToolId = string;
export type ToolSlug = string;

export type { ToolCategory };

/* ---- Capabilities ---- */

export type ToolCapability =
    | "client-only"
    | "offline"
    | "requires-network";

/* ---- SEO ---- */

export interface ToolSeo {
    title: string;
    description: string;
    canonicalPath: string;
}

/* ---- Tool definition ---- */

export interface ToolStatePolicy {
    persist?: "none" | "localstorage";
    shareableQuery?: boolean;
    defaultQuery?: Record<string, string>;
}

interface PublicOperationBase {
    id: string;
    label: string;
    searchTerms: readonly string[];
}

export type PublicOperation = PublicOperationBase & (
    { availability: "supported"; condition?: never } |
    { availability: "conditional"; condition: string }
);

export interface ToolDefinition {
    id: ToolId;
    slug: ToolSlug;

    name: string;
    description: string;
    category: ToolCategory;

    seo: ToolSeo;
    publicOperations: readonly [PublicOperation, ...PublicOperation[]];
    capability: ToolCapability[];

    tag?: string[];
    popularity?: number;
    adsEligible?: boolean;

    statePolicy?: ToolStatePolicy;
}


/* ---- Tool runtime props ---- */

export interface ToolQueryOption {
    sameDocument?: boolean;
}

export interface ToolComponentProp {
    toolId: ToolId;
    query?: Record<string, string>;
    setQuery?: (next: Record<string, string>, option?: ToolQueryOption) => void;
}
