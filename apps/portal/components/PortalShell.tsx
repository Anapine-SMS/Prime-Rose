"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { hasPermission, type Permission, type Role } from "@duga/core";
import { Icon, Avatar } from "@duga/ui";
import { syncGameScores } from "@/lib/client/arcade-offline";
import { api, ApiError, getActiveSection } from "@/lib/client/api";
import { siteHomeUrl } from "@/lib/client/site";
import { schoolBrand, SCHOOL_NAMES } from "@/lib/school-brand";
import { SectionProvider, useSection } from "@/components/SectionContext";

// Derives which sub-brand's colours/name to show from the active section.
// Owners/admins/bursars viewing "All sections" (section === null) and
// parents/teachers with no single section fall back to Prime Rose.
function useResolvedBrand() {
  const { section, available } = useSection();
  return schoolBrand(section, available);
}

function BrandedShell({ children }: { children: React.ReactNode }) {
  const brand = useResolvedBrand();
  return (
    <div className="portal-shell" data-brand={brand}>
      {children}
    </div>
  );
}

function BrandMark({ sectionLogos }: { sectionLogos?: { PRIMARY?: string | null; SECONDARY?: string | null } }) {
  const brand = useResolvedBrand();
  const name = SCHOOL_NAMES[brand];
  const sub = brand === "combined" ? "School Portal · Both arms" : brand === "secondary" ? "College Portal" : "Academy Portal";
  const section = brand === "secondary" ? "SECONDARY" : "PRIMARY";
  const logo = sectionLogos?.[section] || (brand === "secondary" ? "/images/logo-unicorn.png" : "/images/logo-prime-rose.png");
  return (
    <Link href={siteHomeUrl} target="_blank" rel="noopener noreferrer" aria-label={`${name} home`} className="portal-topnav__brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" />
      <span>
        <span className="portal-topnav__name">{name}</span>
        <span className="portal-topnav__sub">{sub}</span>
      </span>
    </Link>
  );
}
import { PushInstallGate } from "@/components/PushInstallGate";
import type { Section } from "@/lib/sections";

interface NavItem {
  href: string;
  label: string;
  icon: Parameters<typeof Icon>[0]["name"];
  perm?: Permission;
  roles?: Role[];
  finance?: boolean;
  feature?: string;
  subfeature?: string;
  /** Only shown when the viewer (or, for a parent, at least one linked child) is a boarding student. */
  boardingOnly?: boolean;
  /** Only shown when the viewer (a teacher) is the form/class teacher of at least one class. */
  classTeacherOnly?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

// Staff-facing navigation (teachers, admins, owner).
const STAFF_NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      { href: "/portal/dashboard", label: "Dashboard", icon: "dashboard" },
      { href: "/portal/progress", label: "School Progress", icon: "reports" },
    ],
  },
  {
    title: "Academics",
    items: [
      { href: "/portal/students", label: "Students", icon: "students", perm: "students:view", feature: "students" },
      // Whole-school class/subject/session structure — for staff who manage
      // it (owner/admin) or need read-only visibility for billing (bursar).
      // A subject teacher's relationship to a class is "My Subjects" / "My
      // Class" below, not this browser.
      { href: "/portal/classes", label: "Classes", icon: "classes", perm: "classes:view", feature: "classes", roles: ["OWNER", "ADMIN", "BURSAR"] },
      { href: "/portal/calendar", label: "Calendar", icon: "timetable", perm: "calendar:view" },
      { href: "/portal/timetable", label: "Timetable", icon: "timetable", perm: "timetable:view", feature: "timetable" },
      { href: "/portal/learning", label: "Learning", icon: "notes", perm: "learning:view", feature: "learning" },
      { href: "/portal/curriculum", label: "Curriculum", icon: "notes", perm: "learning:view" },
      { href: "/portal/textbooks", label: "Textbooks", icon: "notes", perm: "curriculum:manage", roles: ["OWNER", "ADMIN"] },
      { href: "/portal/attendance", label: "Attendance", icon: "attendance", perm: "attendance:view", feature: "attendance" },
      { href: "/portal/results", label: "Results", icon: "results", perm: "results:view", feature: "results", roles: ["OWNER", "ADMIN"] },
      { href: "/portal/elearn", label: "E-Learning & Rewards", icon: "notes", perm: "elearn:view", feature: "elearn" },
      { href: "/portal/games", label: "Educational Games", icon: "quiz", perm: "games:play", feature: "games" },
    ],
  },
  // CBT and Paper Exams used to live in different sections (one under "My
  // Teaching", one under "Academics") even though they're both just "the
  // exam side" of the app — grouped together here, per subject, same as a
  // teacher actually thinks about them.
  {
    title: "Exams",
    items: [
      { href: "/portal/paper-exams", label: "Paper Exams", icon: "assignment", perm: "results:view", feature: "results" },
      // Owner/admin need this same page, not just teachers — it's also
      // where a teacher-submitted CBT marked "exam" gets approved/published
      // (learning.ts's publish action is owner/admin-only, and the page's
      // own isAdmin branch already renders a Publish button for them). The
      // roles list previously only had TEACHER, so owner/admin had no way
      // to reach the one screen that workflow depends on.
      { href: "/portal/teacher/cbt", label: "CBT Exams", icon: "quiz", perm: "learning:manage", feature: "learning", subfeature: "learning:cbt", roles: ["TEACHER", "OWNER", "ADMIN"] },
    ],
  },
  {
    title: "My Teaching",
    items: [
      { href: "/portal/teacher", label: "Teaching Overview", icon: "home", perm: "learning:manage", feature: "learning", roles: ["TEACHER", "ADMIN"] },
      { href: "/portal/teacher/subjects", label: "My Subjects", icon: "classes", perm: "learning:manage", feature: "learning", roles: ["TEACHER", "ADMIN"] },
      { href: "/portal/results", label: "Results", icon: "results", perm: "results:view", feature: "results", roles: ["TEACHER", "ADMIN"] },
      // Only for a teacher who is actually the class/form teacher of at
      // least one class — everyone else has no "class" of their own to see.
      { href: "/portal/teacher/class", label: "My Class", icon: "students", perm: "classes:view", feature: "learning", roles: ["TEACHER", "ADMIN"], classTeacherOnly: true },
      { href: "/portal/teacher/notes", label: "Lesson Notes", icon: "notes", perm: "learning:manage", feature: "learning", subfeature: "learning:notes", roles: ["TEACHER", "ADMIN"] },
      { href: "/portal/teacher/assignments", label: "Assignments", icon: "assignment", perm: "learning:manage", feature: "learning", subfeature: "learning:assignments", roles: ["TEACHER", "ADMIN"] },
      { href: "/portal/teacher/attendance", label: "Take Attendance", icon: "attendance", perm: "attendance:take", feature: "attendance", roles: ["TEACHER", "ADMIN"] },
    ],
  },
  // Owner/Admin get institutional monitoring only — never the teacher's
  // personal workspace (no "My Subjects", no lesson-note/assignment/CBT
  // authoring tools, no "take attendance" for a class they don't teach).
  {
    title: "Staff Attendance",
    items: [
      { href: "/portal/attendance/clock", label: "Clock In / Out", icon: "clock", perm: "staff:clock", feature: "attendance" },
      { href: "/portal/attendance/records", label: "Staff Attendance", icon: "attendance", perm: "staff:attendance:view", feature: "attendance" },
    ],
  },
  {
    title: "Operations",
    items: [
      { href: "/portal/fees", label: "Fees & Payments", icon: "fees", perm: "fees:view", feature: "fees", subfeature: "finance", finance: true },
      { href: "/portal/payroll", label: "Payroll", icon: "fees", perm: "payroll:view", feature: "payroll", subfeature: "finance", finance: true },
      { href: "/portal/books", label: "Books", icon: "reports", perm: "ledger:view", feature: "books", subfeature: "finance", finance: true },
      { href: "/portal/hostel", label: "Hostel", icon: "hostel", perm: "hostel:view", feature: "hostel" },
      { href: "/portal/transport", label: "Transport", icon: "bus", perm: "transport:view", feature: "transport" },
      { href: "/portal/applications", label: "Admissions", icon: "applications", perm: "applications:view", feature: "applications" },
      { href: "/portal/pta", label: "PTA", icon: "announcements", perm: "pta:view", feature: "pta" },
      { href: "/portal/library", label: "Library", icon: "notes", perm: "library:view", feature: "library" },
      { href: "/portal/reports", label: "Reports", icon: "reports", finance: true, feature: "reports", subfeature: "finance" },
    ],
  },
  {
    title: "Communication",
    items: [
      { href: "/portal/announcements", label: "Announcements", icon: "announcements", perm: "announcements:view", feature: "messaging" },
      { href: "/portal/messages", label: "Messages", icon: "messages", perm: "messaging:use", feature: "messaging" },
      { href: "/portal/notifications", label: "Notifications", icon: "notifications", feature: "messaging" },
      { href: "/portal/family-corner", label: "Family Corner", icon: "notes", perm: "familyCorner:manage" },
    ],
  },
  {
    title: "Website",
    items: [
      { href: "/portal/content", label: "Website Content", icon: "announcements", perm: "content:manage", feature: "content" },
      { href: "/portal/gallery", label: "Gallery", icon: "applications", perm: "gallery:manage", feature: "content" },
      { href: "/portal/news", label: "News & Events", icon: "announcements", perm: "news:manage", feature: "content" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/portal/staff", label: "Staff", icon: "staff", perm: "staff:view", feature: "staff" },
      { href: "/portal/settings", label: "School Settings", icon: "settings", perm: "settings:manage", feature: "settings" },
      { href: "/portal/settings/email-templates", label: "Email Templates", icon: "announcements", perm: "emailTemplates:manage", feature: "settings" },
      { href: "/portal/audit", label: "Audit Log", icon: "audit", perm: "audit:view", feature: "audit" },
      { href: "/portal/security", label: "Gate & Visitors", icon: "attendance", perm: "gate:view", feature: "security" },
    ],
  },
];

// Student-facing navigation — a portal built for pupils, not staff.
const STUDENT_NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      { href: "/portal/student", label: "My Home", icon: "home" },
      { href: "/portal/progress", label: "My Progress", icon: "reports" },
    ],
  },
  {
    title: "My Learning",
    items: [
      { href: "/portal/learning?kind=tests", label: "My CBT Exams", icon: "quiz", perm: "tests:take", feature: "learning", subfeature: "learning:cbt" },
      { href: "/portal/paper-exams", label: "Paper Exams", icon: "assignment", perm: "results:view", feature: "results" },
      { href: "/portal/learning?kind=assignments", label: "My Assignments", icon: "assignment", perm: "assignments:submit", feature: "learning", subfeature: "learning:assignments" },
      { href: "/portal/learning?kind=notes", label: "Lesson Notes", icon: "notes", perm: "learning:view", feature: "learning", subfeature: "learning:notes" },
      { href: "/portal/curriculum", label: "Curriculum", icon: "notes", perm: "learning:view" },
      { href: "/portal/elearn", label: "E-Learning & Rewards", icon: "notes", perm: "elearn:view", feature: "elearn" },
      { href: "/portal/games", label: "Educational Games", icon: "quiz", perm: "games:play", feature: "games" },
    ],
  },
  {
    title: "My School",
    items: [
      { href: "/portal/results", label: "My Results", icon: "results", perm: "results:view", feature: "results" },
      { href: "/portal/attendance", label: "My Attendance", icon: "attendance", perm: "attendance:view", feature: "attendance" },
      { href: "/portal/timetable", label: "My Timetable", icon: "timetable", perm: "timetable:view", feature: "timetable" },
      { href: "/portal/calendar", label: "School Calendar", icon: "timetable", perm: "calendar:view" },
      { href: "/portal/fees", label: "My Fees", icon: "fees", perm: "fees:view", feature: "fees", subfeature: "finance" },
      { href: "/portal/library", label: "Library", icon: "notes", perm: "library:view", feature: "library" },
      { href: "/portal/hostel", label: "Hostel", icon: "hostel", perm: "hostel:view", feature: "hostel", boardingOnly: true },
      { href: "/portal/transport", label: "Transport", icon: "bus", perm: "transport:view", feature: "transport" },
    ],
  },
  {
    title: "Communication",
    items: [
      { href: "/portal/announcements", label: "Announcements", icon: "announcements", perm: "announcements:view", feature: "messaging" },
      { href: "/portal/messages", label: "Messages", icon: "messages", perm: "messaging:use", feature: "messaging" },
      { href: "/portal/notifications", label: "Notifications", icon: "notifications", feature: "messaging" },
    ],
  },
];

// Parent-facing navigation — a portal for guardians, not staff or students.
const PARENT_NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      { href: "/portal/parent", label: "My Family Home", icon: "home" },
      { href: "/portal/progress", label: "Children's Progress", icon: "reports" },
    ],
  },
  {
    title: "My Children",
    items: [
      { href: "/portal/results", label: "Results & Report Cards", icon: "results", perm: "results:view", feature: "results" },
      { href: "/portal/attendance", label: "Attendance", icon: "attendance", perm: "attendance:view", feature: "attendance" },
      { href: "/portal/timetable", label: "Timetable", icon: "timetable", perm: "timetable:view", feature: "timetable" },
      { href: "/portal/calendar", label: "School Calendar", icon: "timetable", perm: "calendar:view" },
      { href: "/portal/fees", label: "Fees & Payments", icon: "fees", perm: "fees:view", feature: "fees", subfeature: "finance" },
    ],
  },
  {
    title: "School Life",
    items: [
      { href: "/portal/learning", label: "Assignments & Exams", icon: "quiz", perm: "learning:view", feature: "learning" },
      { href: "/portal/curriculum", label: "Curriculum", icon: "notes", perm: "learning:view" },
      { href: "/portal/pta", label: "PTA", icon: "announcements", perm: "pta:view", feature: "pta" },
      { href: "/portal/hostel", label: "Hostel", icon: "hostel", perm: "hostel:view", feature: "hostel", boardingOnly: true },
      { href: "/portal/transport", label: "Transport", icon: "bus", perm: "transport:view", feature: "transport" },
      { href: "/portal/family-corner", label: "Family Corner", icon: "notes", roles: ["PARENT"] },
    ],
  },
  {
    title: "Communication",
    items: [
      { href: "/portal/announcements", label: "Announcements", icon: "announcements", perm: "announcements:view", feature: "messaging" },
      { href: "/portal/messages", label: "Messages", icon: "messages", perm: "messaging:use", feature: "messaging" },
      { href: "/portal/notifications", label: "Notifications", icon: "notifications", feature: "messaging" },
    ],
  },
];

// Security-facing navigation — the gate officer only handles student
// clock-in/out and the visitor log, never the wider school. No dashboard,
// no school-wide progress, no student/class management.
const SECURITY_NAV: NavSection[] = [
  {
    title: "Gate",
    items: [
      { href: "/portal/security", label: "Gate & Visitors", icon: "attendance", perm: "gate:view", feature: "security" },
    ],
  },
  {
    title: "Communication",
    items: [
      { href: "/portal/messages", label: "Messages", icon: "messages", perm: "messaging:use", feature: "messaging" },
      { href: "/portal/notifications", label: "Notifications", icon: "notifications", feature: "messaging" },
    ],
  },
];

// Context-aware AI suggestions: they follow where the user is in the portal
// and what they are trying to do, instead of a one-size-fits-all list.
function aiSuggestionsFor(path: string, role: string): Array<{ label: string; prompt: string }> {
  const isStaff = role === "TEACHER" || role === "ADMIN" || role === "OWNER" || role === "BURSAR";
  const isStudent = role === "STUDENT";
  const isParent = role === "PARENT";

  const byPage: Array<{ match: string; suggestions: Array<{ label: string; prompt: string }> }> = [
    {
      match: "/portal/students",
      suggestions: [
        { label: "Welcome a new student", prompt: "Draft a warm welcome message for a newly enrolled student and their family." },
        { label: "Set up student accounts", prompt: "What should I prepare when creating a new student account and parent login?" },
      ],
    },
    {
      match: "/portal/classes",
      suggestions: [
        { label: "Timetable tips", prompt: "Suggest a sensible weekly timetable for a Nigerian secondary school with JSS and SSS classes." },
        { label: "Periods per subject", prompt: "How many weekly periods should core subjects like Mathematics and English get?" },
      ],
    },
    {
      match: "/portal/teacher/notes",
      suggestions: [{ label: "Draft a lesson note", prompt: "Draft a lesson note on 'Photosynthesis' for Basic 5 Science." }],
    },
    {
      match: "/portal/teacher/assignments",
      suggestions: [{ label: "Assignment idea", prompt: "Suggest a homework assignment on Nigeria's independence for JSS 1." }],
    },
    {
      match: "/portal/teacher/cbt",
      suggestions: [{ label: "Create a quiz", prompt: "Create 5 multiple-choice questions on fractions for Primary 4." }],
    },
    {
      match: "/portal/results",
      suggestions: isStaff
        ? [{ label: "Report card remark", prompt: "Write a report card remark for a student doing well in most subjects but needing improvement in mathematics." }]
        : isParent
          ? [{ label: "Understand results", prompt: "Help me understand what my child's report card results mean." }]
          : [{ label: "Improve my results", prompt: "How can I improve my grades before the next exam?" }],
    },
    {
      match: "/portal/fees",
      suggestions: isParent
        ? [{ label: "Fees explained", prompt: "Explain how school fees work and what my balance means." }]
        : isStudent
          ? [{ label: "My fees balance", prompt: "Help me understand my school fees balance and payment." }]
          : [{ label: "Fees summary", prompt: "How should I follow up on outstanding school fees politely?" }],
    },
    {
      match: "/portal/progress",
      suggestions: [{ label: "Understand progress", prompt: "What does this progress data tell us and how can we improve it?" }],
    },
    {
      match: "/portal/parent",
      suggestions: [
        { label: "Support my child", prompt: "How can I help my child improve their reading at home?" },
        { label: "School–parent teamwork", prompt: "How can parents and teachers work together to improve a child's performance?" },
      ],
    },
    {
      match: "/portal/student",
      suggestions: [
        { label: "Explain a topic", prompt: "Explain fractions simply to a primary school student." },
        { label: "Practice questions", prompt: "Give me 5 practice questions on photosynthesis with answers." },
      ],
    },
    {
      match: "/portal/learning",
      suggestions: isStudent
        ? [{ label: "Study tips", prompt: "Give me tips for studying for my exams." }]
        : [{ label: "Set up learning", prompt: "How should I organise lesson notes, assignments and CBT exams for a term?" }],
    },
  ];

  for (const p of byPage) {
    if (path.startsWith(p.match)) return p.suggestions;
  }

  if (isStaff)
    return [
      { label: "Report card comment", prompt: "Write a report card remark for a student doing well in most subjects but needing improvement in mathematics." },
      { label: "Draft a lesson note", prompt: "Draft a lesson note on the topic 'Photosynthesis' for Basic 5 Science." },
      { label: "Create a quiz", prompt: "Create 5 multiple-choice questions on fractions for Primary 4." },
      { label: "Assignment idea", prompt: "Suggest a homework assignment on Nigeria's independence for JSS 1." },
    ];
  if (isStudent)
    return [
      { label: "Explain a topic", prompt: "Explain fractions simply to a primary school student." },
      { label: "Practice questions", prompt: "Give me 5 practice questions on photosynthesis with answers." },
      { label: "Study tips", prompt: "Give me tips for studying for my exams." },
    ];
  return [
    { label: "Help my child", prompt: "How can I help my child improve their reading at home?" },
    { label: "Understand progress", prompt: "What should a good report card look like? Help me understand my child's progress." },
  ];
}

const TITLES: Array<{ match: string; title: string }> = [
  { match: "/portal/dashboard", title: "Dashboard" },
  { match: "/portal/progress", title: "Progress" },
  { match: "/portal/student", title: "My Home" },
  { match: "/portal/parent", title: "My Family Home" },
  { match: "/portal/attendance/clock", title: "Clock In / Out" },
  { match: "/portal/attendance/records", title: "Staff Attendance" },
  { match: "/portal/students/archive", title: "Students Archive" },
  { match: "/portal/students", title: "Students" },
  { match: "/portal/classes", title: "Classes" },
  { match: "/portal/timetable", title: "Timetable" },
  { match: "/portal/learning", title: "Learning" },
  { match: "/portal/attendance", title: "Attendance" },
  { match: "/portal/results", title: "Results" },
  { match: "/portal/paper-exams", title: "Paper Exams" },
  { match: "/portal/curriculum", title: "Curriculum" },
  { match: "/portal/textbooks", title: "Textbooks" },
  { match: "/portal/elearn", title: "E-Learning & Rewards" },
  { match: "/portal/games", title: "Educational Games" },
  { match: "/portal/teacher", title: "Teaching Overview" },
  { match: "/portal/teacher/subjects", title: "My Subjects" },
  { match: "/portal/teacher/notes", title: "Lesson Notes" },
  { match: "/portal/teacher/assignments", title: "Assignments" },
  { match: "/portal/teacher/cbt", title: "CBT Exams" },
  { match: "/portal/teacher/attendance", title: "Take Attendance" },
  { match: "/portal/fees", title: "Fees & Payments" },
  { match: "/portal/books", title: "Books" },
  { match: "/portal/hostel", title: "Hostel" },
  { match: "/portal/transport", title: "Transport" },
  { match: "/portal/applications/test", title: "Entrance Test Bank" },
  { match: "/portal/applications", title: "Admissions" },
  { match: "/portal/pta", title: "PTA" },
  { match: "/portal/library", title: "Library" },
  { match: "/portal/reports", title: "Reports" },
  { match: "/portal/messages", title: "Messages" },
    { match: "/portal/announcements", title: "Announcements" },
  { match: "/portal/notifications", title: "Notifications" },
  { match: "/portal/gallery", title: "Website Gallery" },
  { match: "/portal/news", title: "News & Events" },
  { match: "/portal/content", title: "Website Content" },
  { match: "/portal/staff", title: "Staff" },
  { match: "/portal/settings", title: "School Settings" },
  { match: "/portal/audit", title: "Audit Log" },
  { match: "/portal/profile", title: "My Profile" },
];

interface ShellUser {
  id: string;
  name: string;
  role: Role;
  schoolId: string;
  sectionLogos?: { PRIMARY?: string | null; SECONDARY?: string | null };
  photoUrl?: string | null;
  designation?: string | null;
  financeAccess?: boolean;
  features?: string[];
  subfeatures?: string[];
  sections?: Section[];
  canSwitchSection?: boolean;
  hasBoarding?: boolean;
  isClassTeacher?: boolean;
  hasTeacherProfile?: boolean;
}

// Human-readable label for a section: "PRIMARY" -> "Primary",
// "SECONDARY" -> "Secondary", otherwise the raw name capitalised.
function sectionLabel(s: Section): string {
  if (s === "PRIMARY") return "Primary";
  if (s === "SECONDARY") return "Secondary";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

// Which nav group a path belongs to, so the top bar can highlight the right
// category and the sub-nav row can show that category's pages. Query strings
// on an item's href (e.g. "/portal/learning?kind=tests") are stripped before
// matching since the path itself never contains them.
function groupForPath(sections: NavSection[], pathname: string): string {
  for (const s of sections) {
    if (s.items.some((i) => {
      const base = i.href.split("?")[0];
      return pathname === base || pathname.startsWith(base + "/");
    })) {
      return s.title;
    }
  }
  return sections[0]?.title ?? "";
}

// Remounts the whole page subtree whenever the active section changes, so
// every page's data-fetching effects (almost always `useEffect(fn, [])`,
// mount-only) run again against the new section instead of leaving stale,
// unfiltered data on screen — switching the section pill alone previously
// updated the pill but not any page that had already fetched its data.
function SectionKeyedContent({ children }: { children: React.ReactNode }) {
  const { section } = useSection();
  return <main className="portal-content" key={section ?? "all"}>{children}</main>;
}

// Section navigator for the topbar. Admins/bursars get a dropdown to switch
// between the school sections; teachers see an auto-scoped locked pill.
// Owners also get a quick "+" to add another school section.
function SectionSwitcher({ role }: { role?: string }) {
  const router = useRouter();
  const { section, available, canSwitch, setSection } = useSection();
  if (available.length === 0) return null;
  const canAdd = role === "OWNER" || role === "ADMIN";

  async function addSection() {
    const name = window.prompt("New section name (e.g. Secondary):", "");
    if (!name) return;
    try {
      await api("classes/addSection", { method: "POST", body: { name } });
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  if (canSwitch) {
    return (
      <div className="duga-section-switcher" aria-label="School section">
        <span className="duga-section-switcher__label">Section</span>
        <select
          className="duga-select duga-section-switcher__select"
          value={section ?? ""}
          onChange={(e) => setSection(e.target.value ? (e.target.value as Section) : null)}
          aria-label="Active school section"
        >
          <option value="">All sections</option>
          {available.map((s) => (
            <option key={s} value={s}>
              {sectionLabel(s)}
            </option>
          ))}
        </select>
        {canAdd && (
          <button className="duga-btn duga-btn--ghost duga-btn--sm duga-section-switcher__add" onClick={addSection} title="Add another school section" aria-label="Add school section">
            <Icon name="plus" size={16} />
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="duga-seg duga-seg--locked" title="Auto-scoped to your assigned classes">
      <span>{section ? sectionLabel(section) : sectionLabel(available[0] ?? "PRIMARY")}</span>
    </div>
  );
}

export function PortalShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  useEffect(() => {
    if (user.role !== "STUDENT") return;
    const sync = () => { void syncGameScores().catch(() => {}); };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    const timer = window.setInterval(sync, 30000);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("focus", sync); window.clearInterval(timer); };
  }, [user.id, user.role]);
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const catsRef = useRef<HTMLDivElement>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifBellRef = useRef<HTMLDivElement>(null);
  type PortalNotification = { id: string; title: string; body: string; read: boolean; link?: string | null; createdAt: string };
  const [notifs, setNotifs] = useState<PortalNotification[]>([]);
  const [notifCount, setNotifCount] = useState(0);
  const [livePopup, setLivePopup] = useState<PortalNotification | null>(null);
  const seenNotificationIdsRef = useRef<Set<string> | null>(null);

  // Dismiss the notification card with a tap anywhere outside it. Pointer
  // events work consistently for touch on iPhone as well as mouse/pen.
  useEffect(() => {
    if (!notifOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !notifBellRef.current?.contains(target)) setNotifOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [notifOpen]);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiMessages, setAiMessages] = useState<Array<{ role: "user" | "assistant"; content: string; imageUrl?: string }>>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPreset, setAiPreset] = useState<string | null>(null);
  const aiScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (aiOpen && aiScrollRef.current) aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight;
  }, [aiMessages, aiOpen]);

  // Allow any page to open the assistant with a suggested prompt.
  useEffect(() => {
    const onAiPrompt = (e: Event) => {
      const detail = (e as CustomEvent).detail as string | undefined;
      if (detail) {
        setAiPreset(detail);
        setAiInput(detail);
        setAiOpen(true);
      }
    };
    window.addEventListener("duga-ai-prompt", onAiPrompt);
    return () => window.removeEventListener("duga-ai-prompt", onAiPrompt);
  }, []);

  async function sendAi(text: string) {
    const prompt = text.trim();
    if (!prompt || aiBusy) return;
    setAiMessages((prev) => [...prev, { role: "user", content: prompt }]);
    setAiInput("");
    setAiPreset(null);
    setAiBusy(true);
    try {
      const d = await api<{ reply: string; imageUrl?: string }>("ai/chat", { method: "POST", body: { messages: [...aiMessages, { role: "user", content: prompt }], page: pathname, section: getActiveSection() ?? undefined }, loading: false });
      setAiMessages((prev) => [...prev, { role: "assistant", content: d.reply, imageUrl: d.imageUrl }]);
    } catch (e) {
      setAiInput(prompt);
      setAiMessages((prev) => [...prev, { role: "assistant", content: e instanceof ApiError && e.status < 500 ? e.message : "The assistant is temporarily unavailable. Your work is safe. Please try again shortly." }]);
    } finally {
      setAiBusy(false);
    }
  }

  const aiSuggestions = aiSuggestionsFor(pathname, user.role);

  const loadNotifs = useCallback(async () => {
    try {
      const data = await api<{ items: PortalNotification[] }>("messages/notifications", { loading: false });
      const items = Array.isArray(data.items) ? data.items : [];
      const previousIds = seenNotificationIdsRef.current;
      if (previousIds) {
        const newest = items.find((item) => !previousIds.has(item.id));
        if (newest) setLivePopup(newest);
      }
      seenNotificationIdsRef.current = new Set(items.map((item) => item.id));
      setNotifs(items);
      setNotifCount(items.filter((n) => !n.read).length);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!livePopup) return;
    const timeout = window.setTimeout(() => setLivePopup(null), 7000);
    return () => window.clearTimeout(timeout);
  }, [livePopup]);

  useEffect(() => {
    loadNotifs();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") loadNotifs();
    }, 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadNotifs();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadNotifs]);

  // After logout, pressing Back can restore this authenticated page straight
  // from the browser's bfcache (an instant, no-network restore) instead of
  // re-requesting it — so the server-side "no session? redirect to /login"
  // check in the layout never runs, and a signed-out user briefly sees the
  // stale portal UI again. `pageshow`'s `persisted` flag is the standard way
  // to detect a bfcache restore; forcing a reload sends a real request that
  // the layout can correctly bounce to /login.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function markAllRead() {
    try {
      await api("messages/notificationsRead", { method: "POST", loading: false });
      setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      setNotifCount(0);
    } catch {
      /* ignore */
    }
  }

  function logout() {
    // `keepalive` lets the tiny cookie-clearing request finish while we leave
    // immediately, so a slow connection to the API doesn't stall sign-out.
    void fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => undefined);
    window.location.replace(siteHomeUrl);
  }

  const baseNav = user.role === "STUDENT" ? STUDENT_NAV : user.role === "PARENT" ? PARENT_NAV : user.role === "SECURITY" ? SECURITY_NAV : STAFF_NAV;
  const staffNav: NavSection[] = user.hasTeacherProfile && (user.role === "ADMIN" || user.role === "OWNER")
    ? baseNav.map((section) => section.title === "My Teaching"
      ? { ...section, items: [
          { href: "/portal/teacher", label: "Teaching Overview", icon: "home" as const, perm: "learning:manage" as const, feature: "learning", roles: ["TEACHER", "ADMIN", "OWNER"] },
          { href: "/portal/teacher/subjects", label: "My Subjects", icon: "classes" as const, perm: "learning:manage" as const, feature: "learning", roles: ["TEACHER", "ADMIN", "OWNER"] },
          { href: "/portal/teacher/results", label: "Results", icon: "results" as const, perm: "results:view" as const, feature: "results", roles: ["TEACHER", "ADMIN", "OWNER"] },
          { href: "/portal/teacher/class", label: "My Class", icon: "students" as const, perm: "classes:view" as const, feature: "learning", roles: ["TEACHER", "ADMIN", "OWNER"], classTeacherOnly: true },
          { href: "/portal/teacher/notes", label: "Lesson Notes", icon: "notes" as const, perm: "learning:manage" as const, feature: "learning", subfeature: "learning:notes", roles: ["TEACHER", "ADMIN", "OWNER"] },
          { href: "/portal/teacher/assignments", label: "Assignments", icon: "assignment" as const, perm: "learning:manage" as const, feature: "learning", subfeature: "learning:assignments", roles: ["TEACHER", "ADMIN", "OWNER"] },
          { href: "/portal/teacher/attendance", label: "Take Attendance", icon: "attendance" as const, perm: "attendance:take" as const, feature: "attendance", roles: ["TEACHER", "ADMIN", "OWNER"] },
        ] }
      : section)
    : baseNav;
  const sections = staffNav
    .map((s) => ({
      ...s,
      items: s.items.filter(
        (i) =>
          (!i.finance || user.role === "OWNER" || ((user.role === "ADMIN" || user.role === "BURSAR") && user.financeAccess)) &&
          (!i.perm || hasPermission(user.role, i.perm)) &&
          (!i.roles || i.roles.includes(user.role) || (user.hasTeacherProfile && i.roles.includes("TEACHER"))) &&
          (!i.feature || !user.features || user.features.includes(i.feature)) &&
          (!i.subfeature || !user.subfeatures || user.subfeatures.includes(i.subfeature)) &&
          (!i.boardingOnly || user.hasBoarding) &&
          (!i.classTeacherOnly || user.isClassTeacher),
      ),
    }))
    .filter((s) => s.items.length > 0);

  const pageTitle = TITLES.find((t) => pathname === t.match || pathname.startsWith(t.match + "/"))?.title ?? "Portal";

  // The category row shows which group the current page belongs to by
  // default; clicking a different category previews its pages without
  // navigating yet. Navigating anywhere (pathname changes) drops back to
  // "follow the current page" so the row never gets stuck on a stale pick.
  const pathDerivedGroup = useMemo(() => groupForPath(sections, pathname), [sections, pathname]);
  const activeGroup = openGroup ?? pathDerivedGroup;
  useEffect(() => {
    setOpenGroup(null);
    setMobileNavOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!openGroup) return;
    // A click on the sub-nav row (a sibling of the category row, not a
    // descendant of catsRef) must NOT count as "outside" — otherwise this
    // handler clears openGroup on mousedown, the sub-nav re-renders to a
    // different (pathname-derived) group before mouseup, and the link the
    // user was clicking gets swapped out from under their cursor.
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (catsRef.current?.contains(target)) return;
      if ((target as Element).closest?.(".portal-subnav")) return;
      setOpenGroup(null);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [openGroup]);

  const activeItems = sections.find((s) => s.title === activeGroup)?.items ?? [];

  return (
    <SectionProvider available={user.sections ?? []} canSwitch={user.canSwitchSection ?? false}>
      <PushInstallGate role={user.role} />
      <BrandedShell>
      <div className="portal-nav-stack">
      <header className="portal-topnav">
        <div className="portal-topnav__row">
          <BrandMark sectionLogos={user.sectionLogos} />

          <button className="portal-topnav__burger" onClick={() => setMobileNavOpen((v) => !v)} aria-label="Toggle menu" aria-expanded={mobileNavOpen}>
            <Icon name={mobileNavOpen ? "close" : "menu"} size={20} />
            <span>{mobileNavOpen ? "Close" : "Menu"}</span>
          </button>

          <div className="portal-topnav__actions">
            <SectionSwitcher role={user.role} />
            <div className="portal-topbar__user">
              <Avatar name={user.name} src={user.photoUrl} size={36} />
              <div className="portal-topbar__user-details">
                <div className="portal-topbar__user-name">{user.name}</div>
                <div className="portal-topbar__user-role">{user.role.toLowerCase()}{user.designation ? ` · ${user.designation}` : ""}</div>
              </div>
            </div>

            <div className="portal-bell" ref={notifBellRef}>
              <button className="duga-btn duga-btn--ghost duga-btn--sm" onClick={() => { setNotifOpen((v) => !v); if (!notifOpen) loadNotifs(); }}>
                <Icon name="notifications" size={20} />
              </button>
              {notifCount > 0 && <span className="portal-bell__dot" />}
              {notifOpen && (
                <div className="portal-notif" onClick={() => setNotifOpen(false)}>
                  <div className="duga-card__header">
                    <div className="duga-card__title">Notifications</div>
                    <button className="duga-btn duga-btn--ghost duga-btn--sm" onClick={markAllRead}>Mark all read</button>
                  </div>
                  {notifs.length === 0 && <div className="duga-card__pad" style={{ color: "var(--duga-muted)", fontSize: 13 }}>You&apos;re all caught up.</div>}
                  {notifs.map((n) => (
                    <div
                      key={n.id}
                      className={`portal-notif-item${n.read ? "" : " unread"}`}
                      onClick={() => {
                        if (n.link) router.push(n.link);
                        setNotifOpen(false);
                      }}
                    >
                      <div style={{ fontWeight: n.read ? 500 : 700, fontSize: 13.5 }}>{n.title}</div>
                      <div style={{ fontSize: 12.5, color: "var(--duga-muted)" }}>{n.body}</div>
                      <div style={{ fontSize: 11, color: "var(--duga-muted)", marginTop: 4 }}>
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button className="duga-btn duga-btn--ghost duga-btn--sm portal-topbar__signout" onClick={logout} title="Sign out" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="logout" size={18} />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        <div className="portal-topnav__cats" ref={catsRef}>
          {sections.map((section) => (
            <button
              key={section.title}
              type="button"
              className={`portal-cat${activeGroup === section.title ? " active" : ""}`}
              onClick={() => setOpenGroup((g) => (g === section.title ? null : section.title))}
            >
              {section.title}
            </button>
          ))}
          <Link href="/portal/profile" className={`portal-cat portal-cat--account${pathname === "/portal/profile" ? " active" : ""}`}>
            <Icon name="settings" size={14} /> Account
          </Link>
        </div>
      </header>

      {activeItems.length > 0 && (
        <nav className="portal-subnav" aria-label={`${activeGroup} pages`}>
          {activeItems.map((item) => {
            const base = item.href.split("?")[0];
            const active = pathname === base || pathname.startsWith(base + "/");
            return (
              <Link key={item.href} href={item.href} className={`portal-subnav__item${active ? " active" : ""}`}>
                <Icon name={item.icon} size={15} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
      </div>

      {mobileNavOpen && <div className="portal-mobile-scrim" onClick={() => setMobileNavOpen(false)} />}
      <div className={`portal-mobile-menu${mobileNavOpen ? " open" : ""}`}>
        {sections.map((section) => (
          <div key={section.title}>
            <div className="portal-mobile-menu__section">{section.title}</div>
            {section.items.map((item) => {
              const base = item.href.split("?")[0];
              const active = pathname === base || pathname.startsWith(base + "/");
              return (
                <Link key={item.href} href={item.href} className={active ? "active" : ""} onClick={() => setMobileNavOpen(false)}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
        <div className="portal-mobile-menu__section">Account</div>
        <Link href="/portal/profile" className={pathname === "/portal/profile" ? "active" : ""} onClick={() => setMobileNavOpen(false)}>
          <Icon name="settings" size={18} />
          <span>My Profile</span>
        </Link>
      </div>

      <div className="portal-main">
        <SectionKeyedContent>{children}</SectionKeyedContent>
      </div>

      {livePopup && (
        <div role="status" aria-live="polite" style={{ position: "fixed", right: 16, bottom: "calc(94px + env(safe-area-inset-bottom))", zIndex: 480, width: "min(360px, calc(100vw - 32px))", padding: 14, border: "1px solid var(--duga-border)", borderRadius: 14, background: "#fff", boxShadow: "var(--duga-shadow-xl)", color: "var(--duga-ink)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <button type="button" onClick={() => { if (livePopup.link) router.push(livePopup.link); setLivePopup(null); }} style={{ flex: 1, minWidth: 0, border: 0, padding: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: livePopup.link ? "pointer" : "default" }}>
              <strong style={{ display: "block", fontSize: 14, marginBottom: 3 }}>{livePopup.title}</strong>
              {livePopup.body && <span style={{ display: "block", fontSize: 12.5, color: "var(--duga-muted)" }}>{livePopup.body}</span>}
            </button>
            <button type="button" aria-label="Dismiss notification" onClick={() => setLivePopup(null)} style={{ border: 0, background: "transparent", color: "var(--duga-muted)", fontSize: 20, lineHeight: 1, cursor: "pointer" }}>×</button>
          </div>
        </div>
      )}

      {/* AI assistant floating panel */}
      {aiOpen && (
        <div className="duga-ai-scrim" onClick={() => setAiOpen(false)} />
      )}
      <div className={`duga-ai${aiOpen ? " open" : ""}${pathname.startsWith("/portal/messages") ? " duga-ai--messages" : ""}`}>
        {aiOpen && (
          <>
            <div className="duga-ai__head">
              <div>
                <div className="duga-ai__title">AI Assistant</div>
                <div className="duga-ai__sub">Helping with {pageTitle}</div>
              </div>
              <button className="duga-btn duga-btn--ghost duga-btn--sm" onClick={() => setAiOpen(false)} aria-label="Close assistant">
                <Icon name="back" size={16} />
              </button>
            </div>
            <div className="duga-ai__body" ref={aiScrollRef}>
              {aiMessages.length === 0 ? (
                <div className="duga-ai__empty">
                  <div className="duga-ai__logo">AI</div>
                  <p>
                    I can see you&apos;re on <strong>{pageTitle}</strong>. Ask me anything about it — homework help, lesson
                    notes, report card comments or study tips.
                  </p>
                  <div className="duga-ai__chips">
                    {aiSuggestions.map((s) => (
                      <button key={s.label} className="duga-btn duga-btn--outline duga-btn--sm" onClick={() => sendAi(s.prompt)}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="duga-ai__msgs">
                  {aiMessages.map((m, i) => (
                    <div key={i} className={`duga-ai__msg ${m.role}`}>
                      <div className="duga-ai__bubble">
                        {m.content}
                        {m.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.imageUrl} alt="" style={{ display: "block", width: "100%", maxWidth: 260, marginTop: 8, borderRadius: 8 }} />
                        )}
                      </div>
                    </div>
                  ))}
                  {aiBusy && (
                    <div className="duga-ai__msg assistant">
                      <div className="duga-ai__bubble">
                        <span className="duga-ai__typing" aria-label="AI is typing">
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {aiPreset && !aiBusy && (
                <div className="duga-ai__preset">
                  Suggested: <button className="duga-btn duga-btn--ghost duga-btn--sm" onClick={() => sendAi(aiPreset)}>{aiPreset}</button>
                </div>
              )}
            </div>
            <form
              className="duga-ai__input"
              onSubmit={(e) => {
                e.preventDefault();
                sendAi(aiInput);
              }}
            >
              <input
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Ask the AI assistant…"
                aria-label="Ask the AI assistant"
              />
              <button className="duga-btn duga-btn--accent duga-btn--md" type="submit" disabled={aiBusy || !aiInput.trim()}>
                Send
              </button>
            </form>
          </>
        )}
        {!aiOpen && (
          <button className="duga-ai__fab" onClick={() => setAiOpen(true)} aria-label="Open AI assistant">
            <Icon name="notes" size={20} /> AI
          </button>
        )}
      </div>
      </BrandedShell>
    </SectionProvider>
  );
}
