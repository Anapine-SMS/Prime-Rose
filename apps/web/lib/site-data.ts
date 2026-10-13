import { portalUrl } from "@/lib/content";
import { normalizeSiteBlocks, type SiteBlocks, WEB_PAGE_SLUGS, WEB_FEATURE_IDS } from "@duga/core";

// The website's editable content — both schools, every page and section (see
// packages/core/src/site-blocks.ts). Missing or unreadable content falls back
// to the built-in defaults, so the site always renders.
export interface SiteContentData {
  site: SiteBlocks;
}
export interface SiteSchoolInfo {
  id: string;
  name: string;
  shortName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  logoUrl: string | null;
  sectionLogos?: { PRIMARY?: string | null; SECONDARY?: string | null };
}

export interface SiteWebsiteConfig {
  enabled: boolean;
  notice: string;
  pages: string[];
  features: string[];
}

export type ApplicationFieldType = "text" | "email" | "tel" | "textarea" | "select" | "date";

export interface ApplicationFieldDef {
  id: string;
  key: string;
  label: string;
  type: ApplicationFieldType;
  required: boolean;
  options?: string[];
  builtin: boolean;
  enabled: boolean;
}

export const DEFAULT_APPLICATION_FORM: ApplicationFieldDef[] = [
  { id: "f-applicantName", key: "applicantName", label: "Applicant full name", type: "text", required: true, builtin: true, enabled: true },
  { id: "f-email", key: "email", label: "Email", type: "email", required: true, builtin: true, enabled: true },
  { id: "f-phone", key: "phone", label: "Phone", type: "tel", required: true, builtin: true, enabled: true },
  { id: "f-section", key: "section", label: "Section applying for", type: "select", required: true, options: ["PRIMARY", "SECONDARY"], builtin: true, enabled: true },
  { id: "f-levelApplied", key: "levelApplied", label: "Class / level", type: "select", required: true, builtin: true, enabled: true },
  { id: "f-gender", key: "gender", label: "Gender", type: "select", required: false, options: ["MALE", "FEMALE"], builtin: true, enabled: true },
  { id: "f-dateOfBirth", key: "dateOfBirth", label: "Date of birth", type: "date", required: false, builtin: true, enabled: true },
  { id: "f-previousSchool", key: "previousSchool", label: "Previous school (if any)", type: "text", required: false, builtin: true, enabled: true },
  { id: "f-guardianName", key: "guardianName", label: "Guardian / parent name", type: "text", required: true, builtin: true, enabled: true },
  { id: "f-guardianPhone", key: "guardianPhone", label: "Guardian / parent phone", type: "tel", required: true, builtin: true, enabled: true },
  { id: "f-message", key: "message", label: "Additional notes", type: "textarea", required: false, builtin: true, enabled: true },
];

export function mergeContent(data: Partial<SiteContentData> | null | undefined): SiteContentData {
  return { site: normalizeSiteBlocks(data?.site) };
}

export async function getSiteData(): Promise<{ school: SiteSchoolInfo | null; content: SiteContentData | null; website: SiteWebsiteConfig }> {
  try {
    const res = await fetch(`${portalUrl}/api/public/site`, { cache: "no-store" });
    const json = await res.json();
    if (json?.ok && json.data) {
      return {
        school: json.data.school ?? null,
        content: json.data.content ?? null,
        website: {
          enabled: json.data.website?.enabled !== false,
          notice: json.data.website?.notice ?? "",
          pages: Array.isArray(json.data.website?.pages) ? json.data.website.pages : WEB_PAGE_SLUGS,
          features: Array.isArray(json.data.website?.features) ? json.data.website.features : WEB_FEATURE_IDS,
        },
      };
    }
  } catch {
    /* portal offline — caller falls back to defaults */
  }
  return { school: null, content: null, website: { enabled: true, notice: "", pages: WEB_PAGE_SLUGS, features: WEB_FEATURE_IDS } };
}

/** Website on/off state, used by the root layout to gate the whole site. */
export async function getWebsiteStatus(): Promise<SiteWebsiteConfig> {
  const { website } = await getSiteData();
  return website;
}
