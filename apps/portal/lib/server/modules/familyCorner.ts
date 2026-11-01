import { prisma, logAudit, dispatchToMany } from "@duga/core/server";
import type { Module } from ".";
import { can, str, bool } from "../helpers";
import { sanitizeLessonHtml } from "../sanitizeHtml";

const CATEGORY_KEY = "familyCornerCategories";
const DEFAULT_CATEGORIES = [
  { key: "RECIPES", label: "Recipes" },
  { key: "PARENTING_TIPS", label: "Parenting Tips" },
  { key: "CHILD_HEALTH", label: "Child Health & Wellness" },
  { key: "STUDY_SUPPORT", label: "Study Support" },
  { key: "FUN_ACTIVITIES", label: "Fun & Activities" },
];

async function categoriesFor(schoolId: string) {
  const row = await prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: CATEGORY_KEY } } });
  if (!Array.isArray(row?.value)) return DEFAULT_CATEGORIES;
  const saved = row.value.filter((item): item is { key: string; label: string } =>
    !!item && typeof item === "object" && typeof (item as { key?: unknown }).key === "string" && typeof (item as { label?: unknown }).label === "string",
  );
  return saved;
}

async function saveCategories(schoolId: string, categories: Array<{ key: string; label: string }>) {
  await prisma.schoolSetting.upsert({
    where: { schoolId_key: { schoolId, key: CATEGORY_KEY } },
    update: { value: categories as never },
    create: { schoolId, key: CATEGORY_KEY, value: categories as never },
  });
}

async function notifyParentsOfPublishedPost(schoolId: string, title: string) {
  try {
    const parents = await prisma.parent.findMany({
      where: { schoolId, user: { status: "ACTIVE" } },
      select: { userId: true },
    });
    await dispatchToMany([...new Set(parents.map((parent) => parent.userId))], {
      schoolId,
      type: "familyCorner",
      title: "New Family Corner post",
      body: title,
      link: "/portal/family-corner",
    });
  } catch (error) {
    console.error("Family Corner notification failed:", error);
  }
}

export const familyCornerModule: Module = {
  async list(ctx) {
    can(ctx, "familyCorner:view");
    const schoolId = ctx.session.user.schoolId;
    const isManager = ctx.session.user.role === "OWNER" || ctx.session.user.role === "ADMIN";
    const category = str(ctx.query.get("category"));
    const [items, categories] = await Promise.all([
      prisma.familyContent.findMany({
        where: { schoolId, ...(isManager ? {} : { isPublished: true }), ...(category ? { category } : {}) },
        orderBy: { createdAt: "desc" }, take: 300,
      }),
      categoriesFor(schoolId),
    ]);
    return { role: ctx.session.user.role, items, categories };
  },

  async create(ctx) {
    can(ctx, "familyCorner:manage");
    const schoolId = ctx.session.user.schoolId;
    const category = str(ctx.body.category);
    const title = str(ctx.body.title);
    const body = sanitizeLessonHtml(str(ctx.body.body));
    const categories = await categoriesFor(schoolId);
    if (!category || !categories.some((item) => item.key === category)) throw new Error("Choose a valid category");
    if (!title || !body) throw new Error("title and body are required");
    const item = await prisma.familyContent.create({
      data: { schoolId, category, title, body, imageUrl: str(ctx.body.imageUrl), attachmentUrl: str(ctx.body.attachmentUrl), attachmentName: str(ctx.body.attachmentName), isPublished: bool(ctx.body.isPublished) ?? true, publishedByUserId: ctx.session.user.id },
    });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "familyCorner.created", entityType: "FamilyContent", entityId: item.id, meta: { title, category } });
    if (item.isPublished) await notifyParentsOfPublishedPost(schoolId, item.title);
    return item;
  },

  async update(ctx) {
    can(ctx, "familyCorner:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.familyContent.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Not found");
    const data: Record<string, unknown> = {};
    if (typeof ctx.body.title === "string") data.title = ctx.body.title.trim();
    if (typeof ctx.body.body === "string") data.body = sanitizeLessonHtml(ctx.body.body) ?? "";
    if (ctx.body.imageUrl !== undefined) data.imageUrl = str(ctx.body.imageUrl) ?? null;
    if (ctx.body.attachmentUrl !== undefined) data.attachmentUrl = str(ctx.body.attachmentUrl) ?? null;
    if (ctx.body.attachmentName !== undefined) data.attachmentName = str(ctx.body.attachmentName) ?? null;
    if (ctx.body.category !== undefined) {
      const category = str(ctx.body.category);
      if (!category || !(await categoriesFor(schoolId)).some((item) => item.key === category)) throw new Error("Choose a valid category");
      data.category = category;
    }
    if (typeof ctx.body.isPublished === "boolean") data.isPublished = ctx.body.isPublished;
    const item = await prisma.familyContent.update({ where: { id: ctx.id }, data });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "familyCorner.updated", entityType: "FamilyContent", entityId: ctx.id });
    if (!existing.isPublished && item.isPublished) await notifyParentsOfPublishedPost(schoolId, item.title);
    return item;
  },

  async remove(ctx) {
    can(ctx, "familyCorner:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.familyContent.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Not found");
    await prisma.familyContent.delete({ where: { id: ctx.id } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "familyCorner.deleted", entityType: "FamilyContent", entityId: ctx.id });
    return { ok: true };
  },

  actions: {
    categories: async (ctx) => {
      can(ctx, "familyCorner:view");
      return categoriesFor(ctx.session.user.schoolId);
    },
    addCategory: async (ctx) => {
      can(ctx, "familyCorner:manage");
      const label = str(ctx.body.label)?.trim();
      if (!label || label.length > 60) throw new Error("Enter a category name up to 60 characters");
      const categories = await categoriesFor(ctx.session.user.schoolId);
      const key = label.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
      if (!key || categories.some((item) => item.key === key || item.label.toLowerCase() === label.toLowerCase())) throw new Error("That category already exists or cannot be used");
      categories.push({ key, label });
      await saveCategories(ctx.session.user.schoolId, categories);
      return categories;
    },
    updateCategory: async (ctx) => {
      can(ctx, "familyCorner:manage");
      const key = str(ctx.body.key);
      const label = str(ctx.body.label)?.trim();
      if (!key || !label || label.length > 60) throw new Error("Enter a category name up to 60 characters");
      const categories = await categoriesFor(ctx.session.user.schoolId);
      const target = categories.find((item) => item.key === key);
      if (!target) throw new Error("Category not found");
      if (categories.some((item) => item.key !== key && item.label.toLowerCase() === label.toLowerCase())) throw new Error("That category already exists");
      target.label = label;
      await saveCategories(ctx.session.user.schoolId, categories);
      return categories;
    },
    deleteCategory: async (ctx) => {
      can(ctx, "familyCorner:manage");
      const key = str(ctx.body.key);
      if (!key) throw new Error("Choose a category");
      const schoolId = ctx.session.user.schoolId;
      const used = await prisma.familyContent.count({ where: { schoolId, category: key } });
      if (used) throw new Error("Move or delete the posts in this category before deleting it");
      const categories = (await categoriesFor(schoolId)).filter((item) => item.key !== key);
      if (categories.length === (await categoriesFor(schoolId)).length) throw new Error("Category not found");
      await saveCategories(schoolId, categories);
      return categories;
    },
  },
};
