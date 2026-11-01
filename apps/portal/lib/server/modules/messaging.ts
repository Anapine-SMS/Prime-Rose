import { prisma } from "@duga/core/server";
import { dispatchNotification, logAudit } from "@duga/core/server";
import { after } from "next/server";
import type { Module } from ".";
import { can, str, sectionArray, sectionsOfTeacher, schoolSections, parentLinksWhere } from "../helpers";
import { getRestrictionsConfig } from "./settings";
import { ciContains } from "../dbFilters";

// Merges school-specific section names into two coarse messaging scopes —
// "primary" (catches both "Primary" and "Pre-Primary") and "secondary"
// (catches "Secondary", "Junior Secondary", "Senior Secondary", ...) — so a
// Primary teacher can also reach Pre-Primary contacts and any Secondary
// teacher (junior or senior) can reach the whole Secondary section, without
// hardcoding a specific school's exact section names.
function sectionGroupOf(name: string): string {
  const n = name.trim().toLowerCase();
  if (n.includes("secondary")) return "secondary";
  if (n.includes("primary")) return "primary";
  return n;
}

const CONTACT_ROLE_LABELS: Record<string, string> = {
  OWNER: "Owner",
  ADMIN: "Admins",
  BURSAR: "Bursars",
  TEACHER: "Teachers",
  SECURITY: "Security",
  PARENT: "Parents",
  STUDENT: "Students",
};
const CONTACT_ROLE_ORDER = ["OWNER", "ADMIN", "TEACHER", "BURSAR", "SECURITY", "PARENT", "STUDENT"];

interface ContactUser {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  avatarUrl: string | null;
}

const STAFF_ROLES = ["TEACHER", "BURSAR", "SECURITY"];

// Direct-message permissions are enforced at conversation creation and again
// on every send. Parent/student conversations are limited to linked families;
// the owner can separately open their inbox to the rest of the school.
async function mayDirectMessage(schoolId: string, senderId: string, senderRole: string, recipientId: string, recipientRole: string): Promise<boolean> {
  if (senderRole === "OWNER" || senderRole === "ADMIN") return true;
  const restrictions = await getRestrictionsConfig(schoolId);
  if (recipientRole === "OWNER") return restrictions.allowUsersToMessageOwner;

  if (senderRole === "STUDENT" && recipientRole === "STUDENT") return restrictions.allowStudentToStudentChat;
  if ((senderRole === "STUDENT" && recipientRole === "PARENT") || (senderRole === "PARENT" && recipientRole === "STUDENT")) {
    const studentUserId = senderRole === "STUDENT" ? senderId : recipientId;
    const parentUserId = senderRole === "PARENT" ? senderId : recipientId;
    return Boolean(await prisma.studentParent.findFirst({
      where: { schoolId, student: { userId: studentUserId }, parent: { userId: parentUserId } },
      select: { id: true },
    }));
  }
  if (senderRole === "STUDENT") return recipientRole === "TEACHER" || recipientRole === "ADMIN";
  if (STAFF_ROLES.includes(senderRole)) return STAFF_ROLES.includes(recipientRole) || recipientRole === "STUDENT" || recipientRole === "ADMIN";
  if (senderRole === "PARENT") return STAFF_ROLES.includes(recipientRole) || recipientRole === "ADMIN";
  return false;
}

async function assertDirectMessageAllowed(schoolId: string, senderId: string, senderRole: string, recipientId: string, recipientRole: string) {
  if (!(await mayDirectMessage(schoolId, senderId, senderRole, recipientId, recipientRole))) {
    const err = new Error("This role is not available for direct messages") as Error & { status?: number };
    err.status = 403;
    throw err;
  }
}

// The section names (merged Pre-Primary/Primary and every Secondary
// sub-level into one scope each — see sectionGroupOf) a teacher may reach.
// Shared by contacts() (search/picker) and create() (the actual write path)
// so the section boundary is a real authorization check, not just a filter
// on what the picker happens to show.
async function teacherAllowedSections(schoolId: string, teacherId: string): Promise<string[]> {
  const [own, all] = await Promise.all([sectionsOfTeacher(teacherId), schoolSections(schoolId)]);
  const wanted = new Set(own.map(sectionGroupOf));
  return all.filter((s) => wanted.has(sectionGroupOf(s)));
}

// contacts() only filters what a teacher is offered to search/pick from —
// this is the actual enforcement, called from create() so a teacher can't
// start a conversation with a student/parent outside their own section(s)
// just because they obtained that user's id some other way (e.g. observed
// in a class roster, or guessed).
async function assertTeacherSectionAllowed(schoolId: string, teacherId: string, recipient: { id: string; role: string }) {
  const allowed = await teacherAllowedSections(schoolId, teacherId);
  const deny = () => {
    const err = new Error("This person is outside the sections you teach") as Error & { status?: number };
    err.status = 403;
    throw err;
  };
  if (recipient.role === "STUDENT") {
    const student = await prisma.student.findUnique({ where: { userId: recipient.id }, select: { section: true } });
    if (!student || !allowed.includes(student.section)) deny();
  } else if (recipient.role === "PARENT") {
    const parent = await prisma.parent.findUnique({
      where: { userId: recipient.id },
      select: { students: { select: { student: { select: { section: true } } } } },
    });
    const reachable = parent?.students.some((link) => allowed.includes(link.student.section)) ?? false;
    if (!reachable) deny();
  }
}

// Number of active users an announcement targets, given its audience.
async function audienceSize(schoolId: string, a: { audience: string; targetSection?: string | null; targetClassGroupId?: string | null; targetLevelId?: string | null; targetRole?: string | null }): Promise<number> {
  const activeStudents = { status: "ACTIVE" as const };
  const activeUsers = { status: "ACTIVE" as const };
  switch (a.audience) {
    case "SECTION": {
      const students = await prisma.student.count({ where: { schoolId, section: a.targetSection as "PRIMARY" | "SECONDARY" | undefined, ...activeStudents } });
      const links = await prisma.studentParent.count({ where: { student: { schoolId, section: a.targetSection as "PRIMARY" | "SECONDARY" | undefined, status: "ACTIVE" } } });
      return students + links;
    }
    case "CLASS": {
      if (!a.targetClassGroupId) return 0;
      const students = await prisma.student.count({ where: { schoolId, currentClassGroupId: a.targetClassGroupId, ...activeStudents } });
      const links = await prisma.studentParent.count({ where: { student: { schoolId, currentClassGroupId: a.targetClassGroupId, status: "ACTIVE" } } });
      return students + links;
    }
    case "LEVEL": {
      if (!a.targetLevelId) return 0;
      const students = await prisma.student.count({ where: { schoolId, classGroup: { levelId: a.targetLevelId }, ...activeStudents } });
      const links = await prisma.studentParent.count({ where: { student: { schoolId, classGroup: { levelId: a.targetLevelId }, status: "ACTIVE" } } });
      return students + links;
    }
    case "ROLE":
      return prisma.user.count({ where: { schoolId, role: a.targetRole as never, ...activeUsers } });
    default:
      return prisma.user.count({ where: { schoolId, ...activeUsers } });
  }
}

// Active user ids an announcement should be pushed to.
async function targetUserIds(schoolId: string, a: { audience: string; targetSection?: string | null; targetClassGroupId?: string | null; targetLevelId?: string | null; targetRole?: string | null }): Promise<string[]> {
  const activeStudents = { status: "ACTIVE" as const };
  let students: Array<{ userId: string | null; parentLinks: Array<{ parent: { userId: string | null } }> }> = [];
  let roleUsers: Array<{ id: string }> = [];
  switch (a.audience) {
    case "SECTION":
      students = await prisma.student.findMany({ where: { schoolId, section: a.targetSection as "PRIMARY" | "SECONDARY" | undefined, ...activeStudents }, select: { userId: true, parentLinks: { select: { parent: { select: { userId: true } } } } } });
      break;
    case "CLASS":
      students = a.targetClassGroupId
        ? await prisma.student.findMany({ where: { schoolId, currentClassGroupId: a.targetClassGroupId, ...activeStudents }, select: { userId: true, parentLinks: { select: { parent: { select: { userId: true } } } } } })
        : [];
      break;
    case "LEVEL":
      students = a.targetLevelId
        ? await prisma.student.findMany({ where: { schoolId, classGroup: { levelId: a.targetLevelId }, ...activeStudents }, select: { userId: true, parentLinks: { select: { parent: { select: { userId: true } } } } } })
        : [];
      break;
    case "ROLE":
      roleUsers = await prisma.user.findMany({ where: { schoolId, role: a.targetRole as never, ...activeStudents }, select: { id: true } });
      break;
    default:
      roleUsers = await prisma.user.findMany({ where: { schoolId, ...activeStudents }, select: { id: true } });
      break;
  }
  const ids = new Set<string>();
  students.forEach((s) => {
    if (s.userId) ids.add(s.userId);
    s.parentLinks.forEach((l) => l.parent.userId && ids.add(l.parent.userId));
  });
  roleUsers.forEach((u) => ids.add(u.id));
  return [...ids];
}

export const messagingModule: Module = {
  // Conversations for the current user
  async list(ctx) {
    can(ctx, "messaging:use");
    const conversations = await prisma.conversation.findMany({
      where: { schoolId: ctx.session.user.schoolId, participants: { some: { userId: ctx.session.user.id } } },
      include: {
        participants: { include: { user: { select: { id: true, firstName: true, lastName: true, role: true, avatarUrl: true } } } },
        messages: { orderBy: { sentAt: "desc" }, take: 1 },
      },
      orderBy: { updatedAt: "desc" },
    });
    return {
      items: conversations.map((c) => {
        const lastMessage = c.messages[0] ?? null;
        const me = c.participants.find((p) => p.userId === ctx.session.user.id);
        const unread = Boolean(lastMessage && lastMessage.senderId !== ctx.session.user.id && (!me || lastMessage.sentAt > me.lastReadAt));
        return {
          id: c.id,
          title: c.title,
          type: c.type,
          updatedAt: c.updatedAt,
          lastMessage,
          unread,
          others: c.participants.filter((p) => p.userId !== ctx.session.user.id).map((p) => p.user),
        };
      }),
    };
  },

  async get(ctx) {
    can(ctx, "messaging:use");
    const conversation = await prisma.conversation.findFirst({
      where: { id: ctx.id, schoolId: ctx.session.user.schoolId, participants: { some: { userId: ctx.session.user.id } } },
      include: {
        participants: { include: { user: { select: { id: true, firstName: true, lastName: true, role: true } } } },
        messages: {
          include: { sender: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { sentAt: "asc" },
          take: 200,
        },
      },
    });
    if (!conversation) throw new Error("Conversation not found");
    await prisma.conversationParticipant.updateMany({
      where: { conversationId: conversation.id, userId: ctx.session.user.id },
      data: { lastReadAt: new Date() },
    });
    return conversation;
  },

  // Edit only a message sent by the signed-in participant.
  async update(ctx) {
    can(ctx, "messaging:use");
    const body = str(ctx.body.body)?.trim() ?? "";
    if (!ctx.id || !body) throw new Error("Message text is required");
    const message = await prisma.message.findFirst({
      where: {
        id: ctx.id,
        senderId: ctx.session.user.id,
        conversation: {
          schoolId: ctx.session.user.schoolId,
          participants: { some: { userId: ctx.session.user.id } },
        },
      },
    });
    if (!message) throw new Error("Message not found or you cannot edit it");
    const updated = await prisma.message.update({
      where: { id: message.id },
      data: { body, isEdited: true },
      include: { sender: { select: { id: true, firstName: true, lastName: true } } },
    });
    await prisma.conversation.update({ where: { id: message.conversationId }, data: { updatedAt: new Date() } });
    return updated;
  },

  // Delete only a message sent by the signed-in participant.
  async remove(ctx) {
    can(ctx, "messaging:use");
    if (!ctx.id) throw new Error("Message id is required");
    const message = await prisma.message.findFirst({
      where: {
        id: ctx.id,
        senderId: ctx.session.user.id,
        conversation: {
          schoolId: ctx.session.user.schoolId,
          participants: { some: { userId: ctx.session.user.id } },
        },
      },
      select: { id: true, conversationId: true },
    });
    if (!message) throw new Error("Message not found or you cannot delete it");
    await prisma.message.delete({ where: { id: message.id } });
    await prisma.conversation.update({ where: { id: message.conversationId }, data: { updatedAt: new Date() } });
    return { id: message.id };
  },

  // Start a direct conversation
  async create(ctx) {
    can(ctx, "messaging:use");
    const otherUserId = str(ctx.body.userId);
    if (!otherUserId) throw new Error("userId required");
    if (otherUserId === ctx.session.user.id) throw new Error("You cannot start a conversation with yourself");
    const other = await prisma.user.findFirst({ where: { id: otherUserId, schoolId: ctx.session.user.schoolId, status: "ACTIVE" } });
    if (!other) throw new Error("User not found");
    await assertDirectMessageAllowed(ctx.session.user.schoolId, ctx.session.user.id, ctx.session.user.role, other.id, other.role);
    if (ctx.session.user.role === "TEACHER" && ctx.session.user.teacher) {
      await assertTeacherSectionAllowed(ctx.session.user.schoolId, ctx.session.user.teacher.id, other);
    }

    // find existing direct conversation
    const existing = await prisma.conversation.findFirst({
      where: {
        schoolId: ctx.session.user.schoolId,
        type: "DIRECT",
        AND: [
          { participants: { some: { userId: ctx.session.user.id } } },
          { participants: { some: { userId: otherUserId } } },
        ],
      },
    });
    if (existing) return existing;

    const conversation = await prisma.conversation.create({
      data: {
        schoolId: ctx.session.user.schoolId,
        type: "DIRECT",
        participants: {
          create: [{ userId: ctx.session.user.id }, { userId: otherUserId }],
        },
      },
    });
    return conversation;
  },

  actions: {
    // People the current user is allowed to start a direct conversation
    // with — mirrors mayDirectMessage()'s role rules so the picker never
    // offers someone the send would then reject. Replaces the old raw
    // "paste a user ID" flow with an actual searchable contact list.
    contacts: async (ctx) => {
      can(ctx, "messaging:use");
      const schoolId = ctx.session.user.schoolId;
      const role = ctx.session.user.role;
      const userId = ctx.session.user.id;
      const q = str(ctx.query.get("q"))?.trim();
      const restrictions = await getRestrictionsConfig(schoolId);
      let roles: string[];
      if (role === "OWNER" || role === "ADMIN") {
        roles = ["OWNER", "ADMIN", "BURSAR", "TEACHER", "STUDENT", "PARENT", "SECURITY"];
      } else if (role === "STUDENT") {
        roles = ["TEACHER", "ADMIN", "PARENT", ...(restrictions.allowStudentToStudentChat ? ["STUDENT"] : [])];
        if (restrictions.allowUsersToMessageOwner) roles.push("OWNER");
      } else if (STAFF_ROLES.includes(role)) {
        roles = ["ADMIN", "STUDENT", ...STAFF_ROLES];
        if (restrictions.allowUsersToMessageOwner) roles.push("OWNER");
      } else if (role === "PARENT") {
        roles = ["ADMIN", "STUDENT", ...STAFF_ROLES];
        if (restrictions.allowUsersToMessageOwner) roles.push("OWNER");
      } else {
        roles = [];
      }
      if (!roles.length) return { groups: [] };

      // A teacher only reaches people tied to their own section(s) — see
      // sectionGroupOf() above for how Pre-Primary/Primary and every
      // Secondary sub-level are merged into one shared scope each.
      let allowedSectionNames: string[] | null = null;
      if (role === "TEACHER" && ctx.session.user.teacher) {
        allowedSectionNames = await teacherAllowedSections(schoolId, ctx.session.user.teacher.id);
      }
      const teacherGroups = role === "TEACHER" && allowedSectionNames ? new Set(allowedSectionNames.map(sectionGroupOf)) : null;

      const search = q
        ? {
            OR: [
              { firstName: ciContains(q) },
              { lastName: ciContains(q) },
              { email: ciContains(q) },
            ],
          }
        : {};
      const toContact = (u: { id: string; firstName: string; lastName: string; role: string; avatarUrl: string | null }): ContactUser => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        avatarUrl: u.avatarUrl,
      });

      const groups: Array<{ key: string; label: string; contacts?: ContactUser[]; subgroups?: { key: string; label: string; contacts: ContactUser[] }[] }> = [];

      for (const r of roles) {
        if (r === "STUDENT") {
          let linkedStudentIds: string[] | null = null;
          if (role === "PARENT") {
            const links = await prisma.studentParent.findMany({ where: { schoolId, parent: { userId } }, select: { student: { select: { userId: true } } } });
            linkedStudentIds = links.map((link) => link.student.userId);
            if (!linkedStudentIds.length) continue;
          }
          const students = await prisma.user.findMany({
            where: {
              schoolId,
              status: "ACTIVE",
              role: "STUDENT",
              id: linkedStudentIds ? { in: linkedStudentIds } : { not: ctx.session.user.id },
              ...(allowedSectionNames ? { student: { section: { in: allowedSectionNames } } } : {}),
              ...search,
            },
            select: {
              id: true, firstName: true, lastName: true, role: true, avatarUrl: true,
              student: { select: { currentClassGroupId: true, classGroup: { select: { name: true, level: { select: { name: true } } } } } },
            },
            orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
            take: 500,
          });
          if (!students.length) continue;
          const byClass = new Map<string, { key: string; label: string; contacts: ContactUser[] }>();
          for (const u of students) {
            const classId = u.student?.currentClassGroupId ?? "none";
            // A class's own name is often just a bare arm letter (e.g. "A"),
            // distinct only alongside its level (e.g. "JSS1") — group labels
            // need both, or every arm-A class across every level looks the same.
            const group = u.student?.classGroup;
            const label = group ? `${group.level.name} ${group.name}`.trim() : "Unassigned";
            if (!byClass.has(classId)) byClass.set(classId, { key: classId, label, contacts: [] });
            byClass.get(classId)!.contacts.push(toContact(u));
          }
          const subgroups = [...byClass.values()].sort((a, b) => a.label.localeCompare(b.label));
          groups.push({ key: "STUDENT", label: "Students", subgroups });
          continue;
        }

        if (r === "PARENT") {
          if (role !== "STUDENT") continue;
          const links = await prisma.studentParent.findMany({ where: { schoolId, student: { userId } }, select: { parent: { select: { userId: true } } } });
          const linkedParentIds = links.map((link) => link.parent.userId);
          if (!linkedParentIds.length) continue;
          const parents = await prisma.user.findMany({
            where: {
              schoolId,
              status: "ACTIVE",
              role: "PARENT",
              id: { in: linkedParentIds },
              ...search,
            },
            select: { id: true, firstName: true, lastName: true, role: true, avatarUrl: true },
            orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
            take: 500,
          });
          if (!parents.length) continue;
          groups.push({ key: "PARENT", label: "Parents", contacts: parents.map(toContact) });
          continue;
        }

        if (r === "ADMIN" && teacherGroups) {
          const admins = await prisma.user.findMany({
            where: { schoolId, status: "ACTIVE", role: "ADMIN", id: { not: ctx.session.user.id }, ...search },
            select: {
              id: true, firstName: true, lastName: true, role: true, avatarUrl: true,
              admin: { select: { sections: true } },
            },
            orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
            take: 300,
          });
          // An admin with no explicit section assignment has whole-school
          // access (see Admin.sections in schema.prisma), so every teacher
          // can still reach them regardless of the teacher's own section.
          const scoped = admins.filter((u) => {
            const assigned = sectionArray(u.admin?.sections);
            return assigned.length === 0 || assigned.some((s) => teacherGroups.has(sectionGroupOf(s)));
          });
          if (!scoped.length) continue;
          groups.push({ key: "ADMIN", label: "Admins", contacts: scoped.map(toContact) });
          continue;
        }

        const plain = await prisma.user.findMany({
          where: { schoolId, status: "ACTIVE", role: r as never, id: { not: ctx.session.user.id }, ...search },
          select: { id: true, firstName: true, lastName: true, role: true, avatarUrl: true },
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
          take: 300,
        });
        if (!plain.length) continue;
        groups.push({ key: r, label: CONTACT_ROLE_LABELS[r] ?? r, contacts: plain });
      }

      groups.sort((a, b) => CONTACT_ROLE_ORDER.indexOf(a.key) - CONTACT_ROLE_ORDER.indexOf(b.key));
      return { groups };
    },

    // Send a message
    send: async (ctx) => {
      can(ctx, "messaging:use");
      const conversationId = ctx.id ?? str(ctx.body.conversationId);
      const body = str(ctx.body.body);
      if (!conversationId || !body) throw new Error("conversationId and body required");
      const participant = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: ctx.session.user.id } },
      });
      if (!participant) throw new Error("Not part of this conversation");
      const conversation = await prisma.conversation.findFirst({
        where: { id: conversationId, schoolId: ctx.session.user.schoolId },
        include: { participants: { include: { user: { select: { id: true, role: true, status: true } } } } },
      });
      if (!conversation) throw new Error("Conversation not found");
      if (conversation.type === "DIRECT") {
        const other = conversation.participants.find((entry) => entry.userId !== ctx.session.user.id)?.user;
        if (!other || other.status !== "ACTIVE") throw new Error("Recipient is unavailable");
        await assertDirectMessageAllowed(ctx.session.user.schoolId, ctx.session.user.id, ctx.session.user.role, other.id, other.role);
      }
      const message = await prisma.message.create({
        data: {
          conversationId,
          senderId: ctx.session.user.id,
          body,
          attachments: ctx.body.attachments ? ctx.body.attachments : undefined,
        },
        include: { sender: { select: { id: true, firstName: true, lastName: true } } },
      });
      await prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
      // Return the saved message immediately; FCM can be slow or retry. Next's
      // after() keeps delivery attached to this request after its response.
      const recipientIds = conversation.participants
        .filter((entry) => entry.userId !== ctx.session.user.id && entry.user.status === "ACTIVE")
        .map((entry) => entry.userId);
      const preview = body.length > 72 ? `${body.slice(0, 69).trimEnd()}…` : body;
      after(async () => {
        await Promise.all(recipientIds.map((userId) =>
          dispatchNotification({
            schoolId: ctx.session.user.schoolId,
            userId,
            type: "message",
            title: "New message",
            body: preview,
            link: `/portal/messages/${conversationId}`,
          }).catch((error) => console.error("message notification failed:", error)),
        ));
      });
      return message;
    },

    // Announcements
    announcements: async (ctx) => {
      can(ctx, "announcements:view");
      const schoolId = ctx.session.user.schoolId;
      const role = ctx.session.user.role;
      const where: Record<string, unknown> = { schoolId };
      if (role === "STUDENT") {
        const student = ctx.session.user.student;
        where.OR = [{ audience: "EVERYONE" }, { audience: "ROLE", targetRole: "STUDENT" }, { audience: "SECTION", targetSection: student?.section }, { audience: "CLASS", targetClassGroupId: student?.currentClassGroupId }];
      }
      if (role === "PARENT") {
        const links = await prisma.studentParent.findMany({
          where: await parentLinksWhere(ctx),
          select: { student: { select: { section: true, currentClassGroupId: true, classGroup: { select: { levelId: true } } } } },
        });
        const sections = [...new Set(links.map((link) => link.student.section))];
        const classIds = [...new Set(links.map((link) => link.student.currentClassGroupId).filter((id): id is string => !!id))];
        const levelIds = [...new Set(links.map((link) => link.student.classGroup?.levelId).filter((id): id is string => !!id))];
        where.OR = [
          { audience: "EVERYONE" },
          { audience: "ROLE", targetRole: "PARENT" },
          ...(sections.length ? [{ audience: "SECTION" as const, targetSection: { in: sections } }] : []),
          ...(classIds.length ? [{ audience: "CLASS" as const, targetClassGroupId: { in: classIds } }] : []),
          ...(levelIds.length ? [{ audience: "LEVEL" as const, targetLevelId: { in: levelIds } }] : []),
        ];
      }
      const announcements = await prisma.announcement.findMany({
        where,
        include: {
          author: { select: { firstName: true, lastName: true, role: true } },
          reads: { where: { userId: ctx.session.user.id }, select: { id: true } },
          _count: { select: { reads: true } },
        },
        orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
        take: 100,
      });
      return {
        items: announcements.map((a) => ({
          ...a,
          isRead: a.reads.length > 0,
          reads: undefined,
          readCount: a._count.reads,
          readBy: null,
        })),
      };
    },

    // Read receipts for staff: who has seen each announcement.
    announcementReads: async (ctx) => {
      can(ctx, "announcements:view");
      const role = ctx.session.user.role;
      if (!(role === "OWNER" || role === "ADMIN" || role === "BURSAR" || role === "TEACHER")) throw new Error("Only staff can view read receipts");
      const announcement = await prisma.announcement.findFirst({ where: { id: ctx.id, schoolId: ctx.session.user.schoolId } });
      if (!announcement) throw new Error("Announcement not found");
      const [reads, audience] = await Promise.all([
        prisma.announcementRead.findMany({
          where: { announcementId: ctx.id! },
          include: { user: { select: { id: true, firstName: true, lastName: true, role: true } } },
          orderBy: { readAt: "desc" },
          take: 100,
        }),
        audienceSize(ctx.session.user.schoolId, announcement),
      ]);
      return { reads: reads.map((r) => ({ id: r.id, readAt: r.readAt, user: r.user })), readCount: reads.length, audienceSize: audience };
    },

    postAnnouncement: async (ctx) => {
      can(ctx, "announcements:manage");
      const schoolId = ctx.session.user.schoolId;
      const title = str(ctx.body.title);
      const body = str(ctx.body.body);
      if (!title || !body) throw new Error("title and body required");
      const announcement = await prisma.announcement.create({
        data: {
          schoolId,
          authorId: ctx.session.user.id,
          title,
          body,
          audience: (str(ctx.body.audience) as "EVERYONE") ?? "EVERYONE",
          targetClassGroupId: str(ctx.body.targetClassGroupId),
          targetLevelId: str(ctx.body.targetLevelId),
          targetSection: str(ctx.body.targetSection) as "PRIMARY" | "SECONDARY" | undefined,
          targetRole: str(ctx.body.targetRole) as "STUDENT" | "PARENT" | undefined,
          isPinned: ctx.body.isPinned === true,
          attachments: ctx.body.attachments ? ctx.body.attachments : undefined,
        },
      });

      // Push notifications only to the intended audience.
      const userIds = await targetUserIds(schoolId, announcement);
      for (const userId of userIds) {
        if (userId === ctx.session.user.id) continue;
        await dispatchNotification({ schoolId, userId, type: "announcement", title, body: body.slice(0, 160), link: "/portal/announcements" });
      }
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "announcement.created", entityType: "Announcement", entityId: announcement.id });
      return announcement;
    },

    deleteAnnouncement: async (ctx) => {
      can(ctx, "announcements:manage");
      const deleted = await prisma.announcement.deleteMany({
        where: { id: ctx.id, schoolId: ctx.session.user.schoolId },
      });
      if (deleted.count === 0) throw new Error("Announcement not found");
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "announcement.deleted", entityType: "Announcement", entityId: ctx.id! });
      return { ok: true };
    },

    markAnnouncementRead: async (ctx) => {
      can(ctx, "announcements:view");
      await prisma.announcementRead.upsert({
        where: { announcementId_userId: { announcementId: ctx.id!, userId: ctx.session.user.id } },
        update: {},
        create: { announcementId: ctx.id!, userId: ctx.session.user.id },
      });
      return { ok: true };
    },

    // Notifications for current user
    notifications: async (ctx) => {
      const notifications = await prisma.notification.findMany({
        where: { userId: ctx.session.user.id },
        orderBy: { createdAt: "desc" },
        take: 60,
      });
      // The client (PortalShell's bell dropdown) reads `read`, not the raw
      // Prisma field `isRead` — without this mapping every notification
      // comes back with `read` simply absent (always falsy), so it looks
      // unread forever no matter what notificationsRead actually set in
      // the database.
      const items = notifications.map((n) => ({ ...n, read: n.isRead }));
      const unread = notifications.filter((n) => !n.isRead).length;
      return { items, unread };
    },

    notificationsRead: async (ctx) => {
      await prisma.notification.updateMany({ where: { userId: ctx.session.user.id, isRead: false }, data: { isRead: true } });
      return { ok: true };
    },
  },
};
