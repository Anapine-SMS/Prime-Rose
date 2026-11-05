# Portal mobile layout audit

Target viewport: 375 x 667 (iPhone 8), with layouts that also shrink to 320 px.

Status: source layout scan completed; live visual and functional checks pending. Browser inventory reported "Local browser use is disabled in Work settings". No physical scanner timing has been measured.

Changes: clamped automatic grid minimums to available width; moved fixed two-column forms to shared responsive grids; added responsive books, subject-assignment and timetable editors; constrained dialogs, wrapped their action rows, preserved scrollable data tables and readable inputs. Shared rules also apply to future pages using these components.

This list is an inventory of every route source scanned, not a claim that every role or action has passed a browser test. Data-dependent dialogs, role permissions, payment, camera and GPS require separate live checks.

| Route source | Automatic grid overflow risk remaining | Inline fixed columns remaining | Browser checked |
| --- | --- | --- | --- |
| apps/portal/app/admin/login/page.tsx | 0 | None | Pending |
| apps/portal/app/admin/page.tsx | 0 | None | Pending |
| apps/portal/app/apply/test/[token]/page.tsx | 0 | None | Pending |
| apps/portal/app/login/page.tsx | 0 | None | Pending |
| apps/portal/app/login/parent/page.tsx | 0 | None | Pending |
| apps/portal/app/login/student/primary/page.tsx | 0 | None | Pending |
| apps/portal/app/login/student/secondary/page.tsx | 0 | None | Pending |
| apps/portal/app/login/teacher/page.tsx | 0 | None | Pending |
| apps/portal/app/page.tsx | 0 | None | Pending |
| apps/portal/app/play/invite/[token]/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/announcements/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/applications/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/applications/test/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/attendance/clock/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/attendance/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/attendance/records/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/audit/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/books/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/calendar/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/classes/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/classes/promote/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/content/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/curriculum/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/dashboard/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/elearn/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/family-corner/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/fees/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/gallery/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/games/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/hostel/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/learning/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/learning/take/[id]/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/library/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/messages/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/messages/[id]/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/news/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/notifications/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/paper-exams/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/parent/page.tsx | 0 | repeat(3, 1fr) | Pending |
| apps/portal/app/portal/payroll/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/profile/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/progress/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/pta/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/reports/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/results/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/security/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/set-password/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/settings/email-templates/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/settings/features/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/settings/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/staff/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/student/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/students/archive/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/students/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/assignments/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/attendance/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/cbt/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/class/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/notes/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/teacher/subjects/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/textbooks/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/timetable/page.tsx | 0 | None | Pending |
| apps/portal/app/portal/transport/page.tsx | 0 | None | Pending |
| apps/portal/app/superadmin/(panel)/dashboard/page.tsx | 0 | None | Pending |
| apps/portal/app/superadmin/(panel)/features/page.tsx | 0 | None | Pending |
| apps/portal/app/superadmin/(panel)/page.tsx | 0 | None | Pending |
| apps/portal/app/superadmin/login/page.tsx | 0 | None | Pending |
| apps/portal/app/verify/[token]/page.tsx | 0 | None | Pending |
