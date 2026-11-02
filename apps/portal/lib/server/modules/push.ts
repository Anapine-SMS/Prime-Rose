import { prisma } from "@duga/core/server";
import type { Module } from ".";
import { str } from "../helpers";

export const pushModule: Module = {
  actions: {
    // Registers (or refreshes) this browser/device's FCM token against the
    // logged-in user. Idempotent — called every time the install gate
    // confirms permission is granted, not just once, so `lastSeenAt` stays
    // current and a token that outlives a reinstall keeps working.
    register: async (ctx) => {
      const token = str(ctx.body.token);
      if (!token) throw new Error("token required");
      const userAgent = str(ctx.body.userAgent);
      const existing = await prisma.pushToken.findFirst({ where: { userId: ctx.session.user.id, token }, select: { id: true } });
      if (existing) await prisma.pushToken.update({ where: { id: existing.id }, data: { userAgent } });
      else {
        try {
          await prisma.pushToken.create({ data: { userId: ctx.session.user.id, token, userAgent } });
        } catch (error) {
          // A second tab may register this token at the same time. Repair the
          // winning row instead of failing one of the tabs' push setup.
          if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
          await prisma.pushToken.updateMany({ where: { userId: ctx.session.user.id, token }, data: { userAgent } });
        }
      }
      return { ok: true };
    },

    unregister: async (ctx) => {
      const token = str(ctx.body.token);
      if (!token) throw new Error("token required");
      await prisma.pushToken.deleteMany({ where: { token, userId: ctx.session.user.id } });
      return { ok: true };
    },
  },
};
