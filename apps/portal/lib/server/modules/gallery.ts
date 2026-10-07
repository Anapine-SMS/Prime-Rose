import { prisma, logAudit } from "@duga/core/server";
import { DEFAULT_GALLERY, GALLERY_DEFAULTS_KEY } from "@duga/core";
import type { Module } from ".";
import { can, str } from "../helpers";
import { removeFile } from "../storage";

// The first time the Gallery page is opened, the website's built-in photos
// become real gallery entries, so this page lists exactly what the website
// shows and every photo can be edited or removed. A flag makes it one-off:
// deleting every photo later leaves the gallery empty rather than refilling it.
async function importDefaultsOnce(schoolId: string, userId: string) {
  const flag = await prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: GALLERY_DEFAULTS_KEY } } });
  if (flag) return;
  const existing = await prisma.galleryImage.count({ where: { schoolId } });
  if (existing === 0) {
    const now = Date.now();
    await prisma.galleryImage.createMany({
      // Newest first on the page, so step the timestamps down to keep the website's order.
      data: DEFAULT_GALLERY.map((g, i) => ({ schoolId, url: g.url, title: g.title, category: g.category, section: g.section, alt: g.alt, uploadedByUserId: userId, createdAt: new Date(now - i * 1000) })),
    });
    await logAudit({ schoolId, userId, action: "gallery.defaultsImported", entityType: "GalleryImage", entityId: schoolId, meta: { count: DEFAULT_GALLERY.length } });
  }
  await prisma.schoolSetting.upsert({
    where: { schoolId_key: { schoolId, key: GALLERY_DEFAULTS_KEY } },
    update: { value: true as never },
    create: { schoolId, key: GALLERY_DEFAULTS_KEY, value: true as never },
  });
}

export const galleryModule: Module = {
  async list(ctx) {
    can(ctx, "gallery:manage");
    const schoolId = ctx.session.user.schoolId;
    await importDefaultsOnce(schoolId, ctx.session.user.id);
    const items = await prisma.galleryImage.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
    });
    return { items };
  },

  async create(ctx) {
    can(ctx, "gallery:manage");
    const schoolId = ctx.session.user.schoolId;
    const url = str(ctx.body.url);
    const title = str(ctx.body.title) ?? "Untitled";
    const category = str(ctx.body.category) ?? "Students";
    const section = str(ctx.body.section) ?? "BOTH";
    const alt = str(ctx.body.alt);
    if (!url) throw new Error("url is required");

    const item = await prisma.galleryImage.create({
      data: { schoolId, url, title, category, section, alt, uploadedByUserId: ctx.session.user.id },
    });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "gallery.created", entityType: "GalleryImage", entityId: item.id, meta: { title, category } });
    return item;
  },

  async update(ctx) {
    can(ctx, "gallery:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.galleryImage.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Image not found");
    const data: Record<string, unknown> = {};
    if (ctx.body.title !== undefined) data.title = String(ctx.body.title);
    if (ctx.body.category !== undefined) data.category = String(ctx.body.category);
    if (ctx.body.section !== undefined) data.section = String(ctx.body.section);
    if (ctx.body.alt !== undefined) data.alt = ctx.body.alt ? String(ctx.body.alt) : null;
    if (ctx.body.url !== undefined && typeof ctx.body.url === "string" && ctx.body.url) data.url = ctx.body.url;
    const item = await prisma.galleryImage.update({ where: { id: ctx.id }, data });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "gallery.updated", entityType: "GalleryImage", entityId: ctx.id });
    return item;
  },

  async remove(ctx) {
    can(ctx, "gallery:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.galleryImage.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Image not found");
    const upload = await prisma.fileUpload.findFirst({ where: { schoolId, url: existing.url } });
    if (upload) {
      await removeFile(upload.key).catch(() => {});
      await prisma.fileUpload.delete({ where: { id: upload.id } }).catch(() => {});
    }
    await prisma.galleryImage.delete({ where: { id: ctx.id } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "gallery.deleted", entityType: "GalleryImage", entityId: ctx.id });
    return { ok: true };
  },
};
