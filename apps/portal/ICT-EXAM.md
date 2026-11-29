# ICT exam portal

Local test: `npm run dev:ict -w @prime-rose/portal` from the repository root.
Open http://localhost:3010/ict/login. The server also recognises `ict.localhost:3010`.

The local command creates an isolated SQLite copy under `.ict-local/`; it never
updates the production database or the original local database. Existing local
accounts are retained in the copy. These additional practice accounts are local
only and use the same ordinary authentication endpoint as school accounts:

| Sign-in type | Identifier | Local practice password |
| --- | --- | --- |
| Secondary student | `ICT-001` or `ICT-002` | `IctPractice!2026` |
| Primary student | `ICT-P001` or `ICT-P002` | `IctPractice!2026` |
| Teacher | `ict.teacher@local.test` | `IctPractice!2026` |

The new sample papers are **Secondary ICT — Automatic Marking** and
**Primary ICT — Objective Examination**. The older HTML practice paper is retained
with its existing attempts and legacy manual-marking setup. Practice work
persists across restarts. There is one attempt per student per paper; create a
new paper for another test rather than resetting a submitted examination.

## Prepared 30-question papers

The examiner workspace has **Use prepared secondary HTML paper** and
**Use prepared primary PictoBlox paper** buttons. Both load 30 four-option
questions and a 75-minute duration. Select the appropriate teaching classes
before publishing in a real school. Student APIs never return these answer keys.

The secondary paper covers the HTML blueprint, headings, paragraphs, anchors,
image src and basic inline styling. Its 40-mark practical is **My School Website**:
three navigation anchors, two paragraphs, three h2 headings, br, two hr elements,
one supplied image, and explicit inline CSS rules. No IDs, alt attributes or lists
are required. Objectives carry 30 marks, for 70 marks in total. The image is hosted at
`/ict-assets/social-club.svg`; students use it without downloading.
The preview allows that exact local image asset while other external resources
remain blocked. Extra paragraphs and prohibited list elements are checked by
the marking rubric.

The primary paper covers the PictoBlox environment, Stage, sprites, scripting
area, Motion and Pen blocks, the XY grid, and triangle/square/rectangle/circle
scripts. Its block diagrams were rendered locally using the installed PictoBlox
vertical block engine and extension icon, with native colours, inputs and repeat
shapes. Only the resulting SVG illustrations are included in the exam app; the
PictoBlox application code is not bundled into the examination. Question 29
provides four labelled script arrangements, and diagrams can open at full size.

Content references: [PictoBlox Motion](https://ai.thestempedia.com/extension/motion/),
[PictoBlox Pen](https://ai.thestempedia.com/extension/pen/).
The installed reference archive had SHA-256
`b223fe0e2aff5e467a1e9c3f356a25e5212135773734f1948f3524e2a7d5a54b`.

For the isolated test school only, run
`node apps/portal/scripts/prepare-ict-papers-local.cjs` after starting the local
server. It creates the two papers without changing existing attempts and exports
teacher copies under the workspace's `outputs/ICT-exam-papers/` folder.

## Set a paper

1. Choose Teacher or Administrator on the ICT sign-in page. In production, use
   the existing staff credentials; students use their normal admission number
   and password. First-login accounts must set a personal password.
2. Create an examination. Choose its school arm, classes, instructions and duration.
   Primary exams contain objectives only; their practical takes place physically.
   Secondary exams contain objectives and an automatically marked HTML practical. An
   optional opening/closing window uses the examiner computer's local timezone.
3. Paste all objective questions in this format:

   ```text
   1. Which tag creates a paragraph?
   A. <h1>
   B. <p>
   C. <img>
   D. <title>
   Answer: B

   2. Which section contains visible page content?
   A. <head>
   B. <body>
   Answer: B
   ```

4. Validate the questions and check the extracted correct answers. For secondary,
   add the HTML task, maximum mark and an automatic marking rubric. The rubric's
   points must add up to that maximum. Each objective is one mark.
   Up to 200 questions, with two to six consecutive lettered choices, are supported.
5. Students read instructions and start. The server fixes their deadline; refresh
   does not reset it. Work autosaves while connected and a device copy protects
   unsynced edits on reload. After expiry only work received before the deadline
   is marked; a device copy is not proof that a late answer was completed in time.
6. Open **Submissions & results**. Objectives and secondary HTML work are marked
   automatically on submission or expiry. Review the criterion-by-criterion
   breakdown and download the results CSV. An examiner may override a practical
   mark with a recorded reason; the original automatic score remains available.

## Automatic HTML marking

The examiner configures up to 32 criteria: explicit HTML5 structure, actual HTML
elements and counts, text content, attributes, and CSS property values. The model
answer test in the form uses the same server-side grader as student submissions.
Use it before publishing, and state the marked requirements in the task text.

Marks follow the declared rubric; the grader does not judge prose meaning,
artistic quality or screenshot similarity. Text checks ignore case and repeated
spaces. CSS checks use parsed property values, including equivalent colour
notation. Only simple HTML/CSS tasks supported by the preview should be assessed.
Student JavaScript is never executed and external resources are never fetched.
The rubric, score breakdown and examiner corrections are not sent to students.
Legacy papers without a saved rubric remain awaiting manual practical marking;
create a new automatic paper rather than changing an examination already started.

## Editor and preview

The Monaco editor supports HTML completion, tag/attribute suggestions, syntax
highlighting, formatting, paired opening/closing tag suggestions, find, undo and redo. Selecting head after <he inserts <head></head>, and selecting p after <p inserts <p></p>, with the cursor between the tags. Type `!` then Tab,
or accept the HTML5 suggestion, for a full document. It is a browser editor, not
the complete VS Code desktop app or its extension system. Editor assets and
language workers are served locally; no editor CDN is required.

The student preview is hidden until Preview is clicked. Each click renders the current HTML and inline CSS in an isolated iframe. Later edits are shown only after another Preview click; Hide preview closes the pane. JavaScript,
forms and external resources are blocked so student code cannot access login
cookies or the examiner's portal. Use inline CSS and embedded data images for
the HTML practical.

The prepared secondary paper is **Basic HTML & Inline Styling**, with 30 objectives
and the guided **My School Website** practical (40 marks), lasting 75 minutes in total.
It requires no IDs, image alt attribute, lists, external stylesheets or extra pages.
The Home and About anchors use `href="#"` as explicit practice placeholders.
The task supplies an image URL, two paragraph texts, two horizontal rules and a line break, headings
and exact inline values for text-align, color, background-color, font-size and
font-weight. The inline-style rubric requires each declaration in the appropriate
opening tag; inherited styles and stylesheet-only answers do not earn those marks.
An examination already started keeps its original task and marking snapshot;
the revised prepared paper has a separate title and must be assigned as a new paper.

PictoBlox diagrams are local SVG assets, with XML-safe numeric spacing entities.
HTML-only `&nbsp;` entities make standalone SVG images fail to decode and must not
be emitted when regenerating block diagrams. Check every image in a browser,
including Pen blocks and the go-to-coordinate block, before using a new asset set.

## Persistence and access

ICT sign-in uses `/api/auth/login` and the existing portal account, admission
number and password. After authentication the student sees their saved student
photo (or portal avatar), full name, admission number, current class and session.
The photo and identity also appear during the examination, including on phones.
Missing or broken photos use an initials placeholder; no new photo is invented.
The profile query is restricted to the signed-in student, user and school.

Exams and individual attempts use separate namespaced `SchoolSetting` records
(`ict.exam.*`, `ict.attempt.*`), so the existing database needs no migration.
Transactions enforce a single attempt and reject stale autosave revisions.
Papers freeze once students start. Only pupils in the assigned classes can take a
published paper. Classes must belong to the chosen primary or secondary arm.
Student branding follows current class placement. Teachers manage their own papers
and classes they teach or supervise; administrators stay within assigned sections.

## Subdomain and checks

`ICT_SUBDOMAIN` defaults to `ict`. After local review, create a separate Vercel project
from this GitHub repository with root directory `apps/portal`. Set
`ICT_EXAM_ONLY=1` on that project, copy the existing portal production database
and authentication settings securely, and attach `ict.primeroseandunicorn.com`. The host middleware serves the ICT login at that subdomain's root;
ordinary portal routes are unchanged. No domain or production deployment is
created by the local command.

- Logic/access/marking checks: `node --test --test-isolation=none tests/ict-exam.test.cjs tests/ict-practical-marking.test.cjs`
- Local HTTP checks (server running): `node tests/ict-local-smoke.cjs`
- Type checks: `npm run typecheck -w @prime-rose/portal`

The HTTP checks create and remove only disposable practice papers in the isolated
local school. They preserve the sample paper and students' practice attempts.

Editor references: [Monaco API](https://microsoft.github.io/monaco-editor/typedoc/)
and [React Monaco loader](https://github.com/suren-atoyan/monaco-react#loader-config).

The Vercel build runs `scripts/build-vercel.mjs`, which copies the local Monaco
assets before Next.js builds. With `ICT_EXAM_ONLY=1`, it skips database migrations
and admission-number maintenance; the main portal retains its existing build steps.
Never deploy the isolated SQLite client, local databases or generated PictoBlox
reference renderer. Publishing an ICT paper still requires an examiner to select
classes; local practice papers and accounts are never copied to production.
