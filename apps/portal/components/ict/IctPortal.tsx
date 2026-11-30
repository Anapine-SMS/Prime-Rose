"use client";
import { useEffect, useState } from "react";
import { examWindowOpen, hasHtmlPractical, type IctExam, type StudentExam, type StudentAttempt } from "@/lib/ict-exam";
import { examRequest } from "./api";
import StudentWorkspace from "./StudentWorkspace";
import ExamManager from "./ExamManager";
import StudentIdentity from "./StudentIdentity";
import styles from "./IctExam.module.css";

export type StudentView = { exam: StudentExam; attempt: StudentAttempt | null; serverTime: string };
export type ExamActor = { id: string; name: string; role: string; section?: "PRIMARY" | "SECONDARY" | "MIXED"; admissionNumber?: string; photoUrl?: string | null; className?: string | null; academicSession?: string | null };
export type ExamClass = { schoolSection?: string; section?: "PRIMARY" | "SECONDARY"; id: string; name: string; session: { name: string } };
type Bootstrap = { actor: ExamActor; classes: ExamClass[]; exams: IctExam[] | StudentView[]; serverTime: string };
export function ExamBrand({ section = "SECONDARY" }: { section?: string }) { const primary=section === "PRIMARY"; return <div className={styles.brand}><img src={primary?"/images/logo-prime-rose.png":"/images/logo-unicorn.png"} alt="School crest" /><span>{primary?"Prime Rose Academy":section === "MIXED"?"Prime Rose Academy & Unicorn Cosmopolitan College":"Unicorn Cosmopolitan College"}<small>ICT Examination Portal</small></span></div>; }
export default function IctPortal() {
  const [data, setData] = useState<Bootstrap | null>(null); const [error, setError] = useState("");
  const [active, setActive] = useState<StudentView | null>(null); const [busy, setBusy] = useState(false);
  async function load() { setError(""); try { setData(await examRequest<Bootstrap>()); } catch (e) { setError((e as Error).message); } }
  useEffect(() => { void load(); }, []);
  useEffect(()=>{ if(data)document.title=`ICT Examination | ${data.actor.section === "PRIMARY"?"Prime Rose Academy":data.actor.section === "SECONDARY"?"Unicorn Cosmopolitan College":"Prime Rose Academy & Unicorn Cosmopolitan College"}`;},[data?.actor.section]);
  async function signOut() { await fetch("/api/auth/logout", { method: "POST" }); window.location.assign("/ict/login"); }
  async function start(examId: string) {
    setBusy(true); setError("");
    try { setActive(await examRequest<StudentView>({ action: "start", examId })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (!data) return <main className={styles.shell}><div className={styles.loading}><ExamBrand section="MIXED"/><h1>{error ? "Could not open the exam portal" : "Opening your exam portal…"}</h1>{error && <><p role="alert">{error}</p><button className={styles.primary} onClick={load}>Try again</button><a href="/ict/login">Return to sign in</a></>}</div></main>;
  if (active?.attempt && !active.attempt.submittedAt) return <StudentWorkspace view={active} actor={data.actor} onFinish={view => {setActive(view); void load();}} />;
  return <main className={styles.shell}>
    <header className={styles.header}><ExamBrand section={data.actor.section}/><div className={styles.headerActions}><span>{data.actor.name}<small>{data.actor.admissionNumber ?? "Examiner"}</small></span><button onClick={signOut} className={styles.ghost}>Sign out</button></div></header>
    {data.actor.role !== "STUDENT" ? <ExamManager actor={data.actor} classes={data.classes} initialExams={data.exams as IctExam[]} onReload={load} /> : <div className={styles.container}>
      <div className={styles.pageIntro}><span className={styles.eyebrow}>{data.actor.section === "PRIMARY"?"PRIME ROSE ACADEMY":"UNICORN COSMOPOLITAN COLLEGE"}</span><h1>Your ICT examination.</h1><p>{data.actor.section === "PRIMARY"?"Read the instructions carefully and show what you know.":"Read the instructions. Take your time. Show what you can build."}</p></div>
      <section className={styles.studentProfile} aria-label="Your student details"><StudentIdentity actor={data.actor}/></section>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {active?.attempt?.submittedAt && <section className={styles.receipt} role="status"><span className={styles.receiptIcon}>✓</span><h2>Your exam has been submitted.</h2><p>Your {hasHtmlPractical(active.exam)?"objective answers and HTML practical are":"objective answers are"} safely recorded. You may now inform your examiner.</p><p>Submitted {new Date(active.attempt.submittedAt).toLocaleString()} · Reference {active.attempt.id.slice(0,8)}</p><button className={styles.secondary} onClick={() => setActive(null)}>Back to examinations</button></section>}
      {!active?.attempt?.submittedAt && <div className={styles.examList}>{(data.exams as StudentView[]).map(view => {
        const {exam,attempt}=view; const done=!!attempt?.submittedAt; const open=examWindowOpen(exam, Date.parse(data.serverTime));
        return <section className={styles.examCard} key={exam.id}>
          <div className={styles.examCardTop}><span className={styles.pill}>{done ? "SUBMITTED" : attempt ? "IN PROGRESS" : "ICT EXAM"}</span><span className={styles.muted}>{exam.durationMinutes} minutes</span></div>
          <h2>{exam.title}</h2><div className={styles.examStats}><span><strong>{exam.questionCount}</strong> objective questions</span>{hasHtmlPractical(exam)?<><span><strong>{exam.practicalMax}</strong> practical marks</span><span><strong>HTML</strong> + preview on request</span></>:<span><strong>Physical</strong> practical with your examiner</span>}</div>
          <h3>Before you begin</h3><p className={styles.prewrap}>{exam.instructions}</p>
          <ul className={styles.instructions}><li>Your timer starts when you click Start examination. Refreshing does not restart it.</li><li>{hasHtmlPractical(exam)?"Complete both the objective and HTML practical sections. You can switch between them.":"Answer the objective questions here. Your practical is conducted physically by your examiner."}</li><li>Your work saves automatically while connected. Check the save status before submitting.</li><li>When time runs out, your last saved work is submitted automatically.</li></ul>
          {(exam.opensAt || exam.closesAt) && <p className={styles.muted}>{exam.opensAt && <>Opens {new Date(exam.opensAt).toLocaleString()} </>}{exam.closesAt && <>· Closes {new Date(exam.closesAt).toLocaleString()}</>}</p>}
          <button className={styles.primary} disabled={busy || done || (!open && !attempt)} onClick={() => start(exam.id)}>{busy ? "Opening…" : done ? "Exam submitted" : attempt ? "Continue examination" : open ? "Start examination" : "Exam not open"}</button>
        </section>;
      })}{!(data.exams as StudentView[]).length && <section className={styles.examCard}><h2>No ICT exam has been assigned yet.</h2><p>Your examiner must publish an exam for your class. Refresh this page when they ask you to begin.</p><button onClick={load} className={styles.secondary}>Refresh examinations</button></section>}</div>}
    </div>}
  </main>;
}
