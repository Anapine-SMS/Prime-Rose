import { CURRENT_ROSTER } from "@/lib/student-roster";
import { prisma, getDefaultGradingScale, getResultConfig } from "@duga/core/server";
import type { Module } from ".";
import { can, str, resolveSection, teacherProfileIdsForUser } from "../helpers";
import { attachSheetExtras, gpaCalculator, schoolAndReportCardConfig } from "./results";

async function taughtClassIds(teacherId: string, withTeacher: boolean): Promise<string[] | undefined> {
  if (!withTeacher) return undefined;
  const rows = await prisma.classSubject.findMany({ where: { teacherId }, select: { classGroupId: true } });
  return [...new Set(rows.map((r) => r.classGroupId))];
}

// Teacher workspace — the subjects/classes this teacher owns plus class service.
export const teacherModule: Module = {
  // List the teacher's class-subjects with class + student context.
  async list(ctx) {
    can(ctx, "classes:view");
    const teacher = ctx.session.user.teacher;
    const role = ctx.session.user.role;
    const schoolId = ctx.session.user.schoolId;
    const section = await resolveSection(ctx);
    const teacherIds = (role === "OWNER" || role === "ADMIN") && !teacher
      ? []
      : await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher?.id);

    const where = {
      schoolId,
      ...((role === "OWNER" || role === "ADMIN") && !teacher ? {} : { teacherId: { in: teacherIds.length ? teacherIds : ["none"] } }),
      ...(section ? { classGroup: { level: { section } } } : {}),
    };
    const classSubjects = await prisma.classSubject.findMany({
      where,
      include: {
        subject: true,
        classGroup: { include: { level: true, _count: { select: { students: { where: CURRENT_ROSTER } } } } },
        teacher: { include: { user: { select: { firstName: true, lastName: true } } } },
        _count: { select: { lessonNotes: true, assignments: true, tests: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return classSubjects;
  },

  actions: {
    // Distinct classes being taught.
    classes: async (ctx) => {
      can(ctx, "classes:view");
      const teacher = ctx.session.user.teacher;
      const role = ctx.session.user.role;
      const schoolId = ctx.session.user.schoolId;
      const section = await resolveSection(ctx);
      const teacherIds = (role === "OWNER" || role === "ADMIN") && !teacher
        ? []
        : await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher?.id);
      const groups = await prisma.classGroup.findMany({
        where:
          (role === "OWNER" || role === "ADMIN") && !teacher
            ? { schoolId, ...(section ? { level: { section } } : {}) }
            : { schoolId, classSubjects: { some: { teacherId: { in: teacherIds }, ...(section ? { classGroup: { level: { section } } } : {}) } } },
        include: { level: true, session: true, _count: { select: { students: { where: CURRENT_ROSTER }, classSubjects: true } } },
        orderBy: { createdAt: "asc" },
        take: 100,
      });
      return groups;
    },

    // Classes where this teacher is the class teacher (form teacher) — used for
    // taking attendance per class. Admin/owner see every class in the school.
    formClasses: async (ctx) => {
      can(ctx, "classes:view");
      const teacher = ctx.session.user.teacher;
      const role = ctx.session.user.role;
      const schoolId = ctx.session.user.schoolId;
      const teacherIds = await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher?.id);
      const section = role === "OWNER" || role === "ADMIN" ? await resolveSection(ctx) : undefined;
      const groups = await prisma.classGroup.findMany({
        where: (role === "OWNER" || role === "ADMIN") && !teacher
          ? { schoolId, ...(section ? { level: { section } } : {}) }
          : {
              schoolId,
              formTeacherId: { in: [...teacherIds, ctx.session.user.id] },
              ...(section ? { level: { section } } : {}),
            },
        include: { level: true, _count: { select: { students: { where: CURRENT_ROSTER } } } },
        orderBy: [{ level: { order: "asc" } }, { name: "asc" }],
        take: 100,
      });
      return groups;
    },

    // Roster of students in a class — used for taking attendance and
    // choosing individual students to target assignments/CBT.
    roster: async (ctx) => {
      can(ctx, "classes:view");
      const schoolId = ctx.session.user.schoolId;
      const role = ctx.session.user.role;
      const teacher = ctx.session.user.teacher;
      const teacherIds = await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher?.id);
      const section = role === "TEACHER" || teacher ? undefined : await resolveSection(ctx);
      const classGroupId = str(ctx.body.classGroupId) ?? ctx.query.get("classGroupId") ?? "";
      if (!classGroupId) throw new Error("classGroupId required");
      const classGroup = await prisma.classGroup.findFirst({
        where: {
          id: classGroupId,
          schoolId,
          ...(section ? { level: { section } } : {}),
          ...((role === "TEACHER" || teacher)
            ? { formTeacherId: { in: [...teacherIds, ctx.session.user.id] } }
            : {}),
        },
      });
      if (!classGroup) throw new Error("Class not found");

      const students = await prisma.student.findMany({
        where: { schoolId, currentClassGroupId: classGroupId, ...CURRENT_ROSTER },
        include: { user: { select: { firstName: true, lastName: true } } },
        orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
      });

      const date = ctx.query.get("date");
      const attendance = date
        ? await prisma.studentAttendance.findMany({
            where: { classGroupId, date: new Date(`${date}T00:00:00Z`) },
          })
        : [];

      return {
        classGroup,
        date: date ?? null,
        roster: students.map((s) => ({
          id: s.id,
          admissionNumber: s.admissionNumber,
          firstName: s.user.firstName,
          lastName: s.user.lastName,
          attendance: attendance.find((a) => a.studentId === s.id)?.status ?? null,
        })),
      };
    },

    // Digital-classroom overview stats for the teacher home page.
    overview: async (ctx) => {
      can(ctx, "classes:view");
      const teacher = ctx.session.user.teacher;
      const role = ctx.session.user.role;
      const schoolId = ctx.session.user.schoolId;
      const section = teacher ? undefined : await resolveSection(ctx);
      const asTeacher = role === "TEACHER" || Boolean(teacher);
      const tId = asTeacher ? teacher!.id : undefined;

      const [distinctSubjects, classCount, students, notesCount, assignmentsCount, testsCount, pendingGrading, contentCount, gameCount, upcomingLive, today] =
        await Promise.all([
          // A "class subject" row exists once per class a subject is taught
          // in, so counting rows directly makes one subject taught across
          // many classes look like many subjects. Count distinct subjects.
          prisma.classSubject.findMany({
            where: { schoolId, ...(tId ? { teacherId: tId } : {}), ...(section ? { classGroup: { level: { section } } } : {}) },
            select: { subjectId: true },
            distinct: ["subjectId"],
          }),
          prisma.classGroup.count({ where: tId ? { schoolId, classSubjects: { some: { teacherId: tId, ...(section ? { classGroup: { level: { section } } } : {}) } } } : { schoolId, ...(section ? { level: { section } } : {}) } }),
          (async () => {
            if (tId) {
              const ids = await taughtClassIds(tId, true);
              return prisma.student.count({ where: { schoolId, currentClassGroupId: { in: ids }, ...CURRENT_ROSTER } });
            }
            return prisma.student.count({ where: { schoolId, ...CURRENT_ROSTER } });
          })(),
          prisma.lessonNote.count({ where: { schoolId, ...(tId ? { teacherId: tId } : {}) } }),
          prisma.assignment.count({ where: { schoolId, ...(tId ? { teacherId: tId } : {}) } }),
          prisma.test.count({ where: { schoolId, ...(tId ? { teacherId: tId } : {}) } }),
          prisma.assignmentSubmission.count({
            where: tId ? { schoolId, gradedAt: null, assignment: { teacherId: tId } } : { schoolId, gradedAt: null },
          }),
          prisma.enrollmentContent.count({ where: { schoolId, ...(tId ? { teacherId: tId } : {}) } }),
          prisma.educationalGame.count({ where: { schoolId, ...(tId ? { teacherId: tId } : {}) } }),
          prisma.liveClass.findMany({
            where: { schoolId, ...(tId ? { teacherId: tId } : {}), status: "SCHEDULED" },
            include: { classSubject: { include: { subject: true, classGroup: { include: { level: true } } } } },
            orderBy: { scheduledAt: "asc" },
            take: 5,
          }),
          (tId ? prisma.studentAttendance.count({ where: { schoolId, date: new Date(), classGroupId: { in: await taughtClassIds(tId, true) } } }) : prisma.studentAttendance.count({ where: { schoolId, date: new Date() } })),
        ]);

      return {
        role,
        counts: {
          classSubjects: distinctSubjects.length,
          classes: classCount,
          students,
          notes: notesCount,
          assignments: assignmentsCount,
          tests: testsCount,
          pendingGrading,
          content: contentCount,
          games: gameCount,
          todayAttendance: today,
        },
        upcomingLive,
      };
    },

    // Class-teacher dashboard: for a class this teacher is the FORM teacher
    // of, show how the class is performing across every subject (not just
    // the ones this teacher personally teaches) plus its attendance trend —
    // the oversight view a homeroom/class teacher needs, distinct from "My
    // Subjects" (their own subject-teaching workload). Only reachable by an
    // actual class teacher — there is nothing to show anyone else here.
    classDashboard: async (ctx) => {
      can(ctx, "classes:view");
      const teacher = ctx.session.user.teacher;
      if (!teacher) throw new Error("Only a class teacher can view this");
      const schoolId = ctx.session.user.schoolId;

      const formClasses = await prisma.classGroup.findMany({
        where: { schoolId, formTeacherId: teacher.id },
        include: { level: true, _count: { select: { students: { where: CURRENT_ROSTER } } } },
        orderBy: { createdAt: "asc" },
      });
      if (formClasses.length === 0) throw new Error("You are not a class teacher for any class");

      const requested = str(ctx.query.get("classGroupId"));
      const selected = formClasses.find((c) => c.id === requested) ?? formClasses[0]!;

      const [roster, classSubjects] = await Promise.all([
        prisma.student.findMany({
          where: { schoolId, currentClassGroupId: selected.id, ...CURRENT_ROSTER },
          include: { user: { select: { firstName: true, lastName: true } } },
        orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
        }),
        prisma.classSubject.findMany({
          where: { schoolId, classGroupId: selected.id },
          select: { id: true, subject: { select: { name: true } }, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } },
        }),
      ]);
      const studentIds = roster.map((s) => s.id);

      // Attendance trend for this class over the last 7 days.
      const since = new Date();
      since.setDate(since.getDate() - 6);
      const attendanceRows = await prisma.studentAttendance.findMany({
        where: { schoolId, classGroupId: selected.id, date: { gte: since } },
        select: { date: true, status: true },
      });
      const buckets = new Map<string, { present: number; total: number }>();
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        buckets.set(d.toISOString().slice(0, 10), { present: 0, total: 0 });
      }
      for (const r of attendanceRows) {
        const key = r.date.toISOString().slice(0, 10);
        const b = buckets.get(key);
        if (!b) continue;
        b.total += 1;
        if (r.status === "PRESENT") b.present += 1;
      }
      const attendance = [...buckets.entries()].map(([label, b]) => ({
        label: new Date(label).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        value: b.total === 0 ? 0 : Math.round((b.present / b.total) * 100),
      }));

      // Use active-term score entry so class teachers can see performance
      // while results are still drafts. Published report cards are only a
      // fallback for schools that have no active-term score rows yet.
      const activeTerm = await prisma.term.findFirst({ where: { schoolId, status: "ACTIVE" }, select: { id: true } });
      const activeScores = activeTerm && classSubjects.length && studentIds.length
        ? await prisma.subjectScore.findMany({
            where: { schoolId, termId: activeTerm.id, classSubjectId: { in: classSubjects.map((cs) => cs.id) }, studentId: { in: studentIds } },
            select: { classSubjectId: true, scores: true, total: true },
          })
        : [];
      const enteredScores = activeScores.filter((row) => row.scores && typeof row.scores === "object" && Object.values(row.scores as Record<string, unknown>).some((score) => typeof score === "number" && Number.isFinite(score)));
      const items = enteredScores.length
        ? enteredScores.map((row) => ({ classSubjectId: row.classSubjectId, total: row.total }))
        : activeTerm && classSubjects.length
          ? await prisma.reportCardItem.findMany({
              where: { classSubjectId: { in: classSubjects.map((cs) => cs.id) }, reportCard: { schoolId, termId: activeTerm.id, isPublished: true } },
              select: { total: true, classSubjectId: true },
            })
          : [];
      const bySubject = new Map<string, { total: number; count: number; pass: number; teacherName: string }>();
      for (const cs of classSubjects) {
        bySubject.set(cs.id, {
          total: 0,
          count: 0,
          pass: 0,
          teacherName: cs.teacher?.user ? `${cs.teacher.user.firstName} ${cs.teacher.user.lastName}` : "Unassigned",
        });
      }
      const nameById = new Map(classSubjects.map((cs) => [cs.id, cs.subject.name]));
      for (const item of items) {
        const e = bySubject.get(item.classSubjectId ?? "");
        if (!e || item.total === null) continue;
        e.total += item.total;
        e.count += 1;
        if (item.total >= 50) e.pass += 1;
      }
      const subjects = [...bySubject.entries()]
        .map(([csId, e]) => ({
          name: nameById.get(csId) ?? "",
          teacherName: e.teacherName,
          value: e.count === 0 ? 0 : Math.round((e.total / e.count) * 100) / 100,
          passRate: e.count === 0 ? 0 : Math.round((e.pass / e.count) * 100),
          count: e.count,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const scoredSubjects = subjects.filter((subject) => subject.count > 0);
      const classAverage = scoredSubjects.length
        ? Math.round((scoredSubjects.reduce((sum, subject) => sum + subject.value * subject.count, 0) / scoredSubjects.reduce((sum, subject) => sum + subject.count, 0)) * 100) / 100
        : null;

      const lastAttendance = attendance[attendance.length - 1];

      // Per-student roster — "click a student, see their own performance"
      // starts here. Attendance is over every record on file (not just the
      // 7-day trend above, which is the class-wide chart), same window the
      // student's own attendance page uses.
      const rosterAttendance = studentIds.length
        ? await prisma.studentAttendance.findMany({ where: { schoolId, studentId: { in: studentIds } }, select: { studentId: true, status: true } })
        : [];
      const attendanceByStudent = new Map<string, { present: number; total: number }>();
      for (const r of rosterAttendance) {
        const e = attendanceByStudent.get(r.studentId) ?? { present: 0, total: 0 };
        e.total += 1;
        if (r.status === "PRESENT" || r.status === "LATE") e.present += 1;
        attendanceByStudent.set(r.studentId, e);
      }
      const students = roster.map((s) => {
        const a = attendanceByStudent.get(s.id);
        return {
          id: s.id,
          name: `${s.user.firstName} ${s.user.lastName}`,
          admissionNumber: s.admissionNumber,
          attendanceRate: a && a.total > 0 ? Math.round((a.present / a.total) * 100) : null,
        };
      });

      return {
        classes: formClasses.map((c) => ({ id: c.id, name: `${c.level.name} ${c.name}`, studentCount: c._count.students })),
        selectedClassId: selected.id,
        studentCount: studentIds.length,
        attendance,
        subjects,
        classAverage,
        students,
        todayAttendanceRate: lastAttendance?.value ?? null,
      };
    },

    // One student's own performance — the class teacher's active-term report
    // card (subject-by-subject scores, whatever comment/behavioral grades
    // are already on it) plus their all-time attendance rate. Scoped so a
    // teacher can only ever pull up a student who is actually in their own
    // form class.
    studentCard: async (ctx) => {
      can(ctx, "classes:view");
      const teacher = ctx.session.user.teacher;
      if (!teacher) throw new Error("Only a class teacher can view this");
      const schoolId = ctx.session.user.schoolId;
      const studentId = str(ctx.query.get("studentId"));
      if (!studentId) throw new Error("studentId required");

      const student = await prisma.student.findFirst({
        where: { id: studentId, schoolId },
        include: { user: { select: { firstName: true, lastName: true } }, classGroup: { include: { level: true } } },
      });
      if (!student || !student.classGroup || student.classGroup.formTeacherId !== teacher.id) {
        const err = new Error("You can only view students in your own class") as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const section = student.classGroup.level.section;

      const activeTerm = await prisma.term.findFirst({ where: { schoolId, status: "ACTIVE" }, include: { session: true } });
      const reportCard = activeTerm
        ? await prisma.reportCard.findUnique({
            where: { studentId_termId: { studentId, termId: activeTerm.id } },
            include: { items: { include: { subject: true }, orderBy: { subject: { name: "asc" } } } },
          })
        : null;

      const classSubjects = activeTerm
        ? await prisma.classSubject.findMany({ where: { schoolId, classGroupId: student.classGroup.id }, include: { subject: { select: { id: true, name: true } } } })
        : [];
      const classSubjectIds = classSubjects.map((row) => row.id);
      const currentScores = activeTerm && classSubjectIds.length
        ? await prisma.subjectScore.findMany({
            where: {
              schoolId,
              termId: activeTerm.id,
              classSubjectId: { in: classSubjectIds },
              student: { schoolId, currentClassGroupId: student.classGroup.id, status: "ACTIVE" },
            },
            select: { studentId: true, classSubjectId: true, scores: true, caTotal: true, examTotal: true, total: true },
          })
        : [];
      const subjectNameById = new Map(classSubjects.map((row) => [row.id, row.subject]));
      const scoredRows = currentScores.filter((row) => row.scores && typeof row.scores === "object" && Object.values(row.scores as Record<string, unknown>).some((score) => typeof score === "number" && Number.isFinite(score)));
      const currentItems = scoredRows
        .filter((row) => row.studentId === studentId)
        .map((row) => {
          const subject = subjectNameById.get(row.classSubjectId);
          return {
            id: row.classSubjectId,
            ca: row.caTotal,
            exam: row.examTotal,
            total: row.total,
            grade: null,
            remark: null,
            position: null,
            classAverage: null,
            componentScores: row.scores as Record<string, number>,
            subject: { id: subject?.id, name: subject?.name ?? "Subject" },
          };
        })
        .sort((a, b) => a.subject.name.localeCompare(b.subject.name));
      const averagesByStudent = new Map<string, { total: number; count: number }>();
      for (const row of scoredRows) {
        const value = averagesByStudent.get(row.studentId) ?? { total: 0, count: 0 };
        value.total += row.total;
        value.count += 1;
        averagesByStudent.set(row.studentId, value);
      }
      const rankedStudents = [...averagesByStudent.entries()]
        .map(([id, value]) => ({ id, average: value.total / value.count }))
        .sort((a, b) => b.average - a.average);
      const currentAverage = averagesByStudent.get(studentId);
      const currentPosition = rankedStudents.findIndex((row) => row.id === studentId);

      const records = await prisma.studentAttendance.findMany({ where: { schoolId, studentId }, select: { status: true } });
      const present = records.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;

      // Everything below powers the "Preview final draft" button in My
      // Class — it must render through the exact same PDF as what the
      // student/parent ultimately sees, not a hand-rolled summary, so the
      // teacher is actually previewing the real thing.
      const [{ school, reportCardConfig }, gradingScale, config, gpaOf, withSheet] = await Promise.all([
        schoolAndReportCardConfig(schoolId, section),
        getDefaultGradingScale(schoolId, section),
        getResultConfig(schoolId, section),
        gpaCalculator(schoolId, section),
        reportCard ? attachSheetExtras(schoolId, [reportCard]) : Promise.resolve([]),
      ]);

      return {
        student: { id: student.id, name: `${student.user.firstName} ${student.user.lastName}`, admissionNumber: student.admissionNumber, photoUrl: student.photoUrl },
        classGroupName: `${student.classGroup.level.name} ${student.classGroup.name}`,
        activeTerm: activeTerm ? { id: activeTerm.id, name: activeTerm.name, startDate: activeTerm.startDate, endDate: activeTerm.endDate, sessionName: activeTerm.session?.name ?? null } : null,
        reportCard: reportCard ? { ...reportCard, gpa: gpaOf(reportCard.items), sheet: withSheet[0]?.sheet ?? null } : null,
        currentPerformance: {
          average: currentAverage ? Math.round((currentAverage.total / currentAverage.count) * 10) / 10 : null,
          position: currentPosition >= 0 ? currentPosition + 1 : null,
          items: currentItems.map((item) => ({
            ...item,
            grade: gradingScale.find((band) => item.total >= band.min && item.total <= band.max)?.grade ?? null,
          })),
        },
        attendance: { total: records.length, present, rate: records.length ? Math.round((present / records.length) * 100) : 0 },
        school,
        reportCardConfig,
        gradingScale,
        components: config.components,
        resultCaps: { caCap: config.caCap, examCap: config.examCap },
        section,
        gender: student.gender,
      };
    },
  },
};
