import { prisma, logAudit } from "@duga/core/server";
import { normalizeSiteBlocks, SITE_BRANDS, SITE_DEFAULTS, SITE_SCHEMA, type SiteBlocks, type SiteBrand } from "@duga/core";
import type { Module } from ".";
import { can, str } from "../helpers";

const CONTENT_KEY = "siteContent";

// Website content is stored per school → page → section (see
// packages/core/src/site-blocks.ts). Anything saved by older versions of the
// editor under other keys is ignored — the website never read most of it.
export interface SiteContent {
  site: SiteBlocks;
}

export function normalizeContent(value: unknown): SiteContent {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { site: normalizeSiteBlocks(saved.site) };
}

async function loadContent(schoolId: string): Promise<SiteContent> {
  const row = await prisma.schoolSetting.findUnique({
    where: { schoolId_key: { schoolId, key: CONTENT_KEY } },
  });
  return normalizeContent(row?.value);
}

async function storeContent(schoolId: string, content: SiteContent) {
  return prisma.schoolSetting.upsert({
    where: { schoolId_key: { schoolId, key: CONTENT_KEY } },
    update: { value: content as never },
    create: { schoolId, key: CONTENT_KEY, value: content as never },
  });
}

function isBrand(v: unknown): v is SiteBrand {
  return typeof v === "string" && (SITE_BRANDS as string[]).includes(v);
}

export const contentModule: Module = {
  async list(ctx) {
    can(ctx, "content:manage");
    return loadContent(ctx.session.user.schoolId);
  },

  actions: {
    // Body: { site: { PRIMARY?: { [page]: { [section]: {hidden, values} } }, SECONDARY?: … } }
    // Pages sent replace the stored page; pages not sent are kept as they are.
    save: async (ctx) => {
      can(ctx, "content:manage");
      const schoolId = ctx.session.user.schoolId;
      const current = await loadContent(schoolId);
      const incoming = ctx.body.site && typeof ctx.body.site === "object" ? (ctx.body.site as Record<string, unknown>) : {};

      const merged: Record<string, Record<string, unknown>> = {};
      for (const brand of SITE_BRANDS) {
        const brandIn = incoming[brand] && typeof incoming[brand] === "object" ? (incoming[brand] as Record<string, unknown>) : {};
        merged[brand] = { ...current.site[brand] };
        for (const page of SITE_SCHEMA[brand]) {
          if (brandIn[page.slug] && typeof brandIn[page.slug] === "object") merged[brand][page.slug] = brandIn[page.slug];
        }
      }
      const next: SiteContent = { site: normalizeSiteBlocks(merged) };

      const row = await storeContent(schoolId, next);
      await logAudit({
        schoolId,
        userId: ctx.session.user.id,
        action: "content.updated",
        entityType: "SchoolSetting",
        entityId: row.id,
        meta: { pages: Object.fromEntries(SITE_BRANDS.map((b) => [b, Object.keys((incoming[b] as object) ?? {})])) },
      });
      return next;
    },

    // Body: {} resets everything; { brand } one school; { brand, page } one page.
    reset: async (ctx) => {
      can(ctx, "content:manage");
      const schoolId = ctx.session.user.schoolId;
      const brand = isBrand(ctx.body.brand) ? ctx.body.brand : null;
      const page = str(ctx.body.page) ?? null;

      if (!brand) {
        await prisma.schoolSetting.deleteMany({ where: { schoolId, key: CONTENT_KEY } });
        await logAudit({ schoolId, userId: ctx.session.user.id, action: "content.reset", entityType: "SchoolSetting", entityId: schoolId });
        return normalizeContent(null);
      }

      const current = await loadContent(schoolId);
      const site = { ...current.site, [brand]: { ...current.site[brand] } } as SiteBlocks;
      if (page && SITE_DEFAULTS[brand][page]) site[brand][page] = SITE_DEFAULTS[brand][page];
      else if (!page) site[brand] = SITE_DEFAULTS[brand];
      const next: SiteContent = { site: normalizeSiteBlocks(site) };
      const row = await storeContent(schoolId, next);
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "content.reset", entityType: "SchoolSetting", entityId: row.id, meta: { brand, page } });
      return next;
    },
  },
};
