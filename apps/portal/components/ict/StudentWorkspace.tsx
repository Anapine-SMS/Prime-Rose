"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { previewDocument, hasHtmlPractical } from "@/lib/ict-exam";
import { examRequest, ExamRequestError } from "./api";
import { ExamBrand, type ExamActor, type StudentView } from "./IctPortal";
import styles from "./IctExam.module.css";
import StudentIdentity from "./StudentIdentity";
const HtmlEditor = dynamic(() => import("./HtmlEditor"), { ssr: false });
type Work = { answers: Record<string,string>; html: string };
type Cache = Work & { attemptId: string; revision: number };
export default function StudentWorkspace({ view, actor, onFinish }: { view: StudentView; actor: ExamActor; onFinish: (view: StudentView) => void }) {
  const attempt = view.attempt!; const exam = view.exam; const questions = exam.questions ?? []; const practical = hasHtmlPractical(exam);
  const cacheKey = `ict.work.${actor.id}.${attempt.id}`;
  const initial = useMemo(() => {
    try { const cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null") as Cache | null; if (cached?.attemptId === attempt.id && cached.revision === attempt.revision && typeof cached.html === "string" && cached.answers && typeof cached.answers === "object") return cached; } catch { /* Use server work if device storage is unavailable. */ }
    return { html: attempt.html, answers: attempt.answers };
  }, [attempt.id, attempt.revision, attempt.html, attempt.answers, cacheKey]);
  const [html, setHtml] = useState(initial.html); const [answers, setAnswers] = useState(initial.answers);
  const [tab, setTab] = useState<"objectives" | "practical">("objectives"); const [questionIndex, setQuestionIndex] = useState(0);
  const [status, setStatus] = useState("Saved to exam server"); const [error, setError] = useState(""); const [confirm, setConfirm] = useState(false); const [submitting, setSubmitting] = useState(false); const [blocked, setBlocked] = useState(false);
  const latest = useRef<Work>({ html: initial.html, answers: initial.answers }); const revision = useRef(attempt.revision); const dirty = useRef(initial.html !== attempt.html || JSON.stringify(initial.answers) !== JSON.stringify(attempt.answers));
  const generation = useRef(0); const pending = useRef<Promise<void> | null>(null); const closed = useRef(false); const blockedRef = useRef(false);
  const offset = useRef(Date.parse(view.serverTime) - Date.now());
  const remainingNow = () => Math.max(0, Math.ceil((Date.parse(attempt.deadline) - Date.now() - offset.current) / 1000));
  const [remaining, setRemaining] = useState(remainingNow);
  const flushRef = useRef<(final?: boolean) => Promise<void>>(async () => {});
  function cache() {
    try { localStorage.setItem(cacheKey, JSON.stringify({ ...latest.current, attemptId: attempt.id, revision: revision.current })); } catch { /* Server autosave remains available. */ }
  }
  const flush = useCallback(async (final = false): Promise<void> => {
    if (closed.current || blockedRef.current) return;
    if (pending.current) { await pending.current; if (final) return flushRef.current(true); return; }
    if (!dirty.current && !final) return;
    if (final) setSubmitting(true);
    const sentGeneration = generation.current;
    const work = latest.current;
    setStatus("Saving…");
    const task = (async () => {
      try {
        const result = await examRequest<StudentView>({ action: final ? "submit" : "save", examId: exam.id, revision: revision.current, ...work });
        if (!result.attempt) throw new Error("The server did not confirm your save. Please retry.");
        revision.current = result.attempt.revision;
        offset.current = Date.parse(result.serverTime) - Date.now();
        if (sentGeneration === generation.current) dirty.current = false;
        setError(""); setStatus(dirty.current ? "Saving recent changes…" : "Saved to exam server"); cache();
        if (result.attempt.submittedAt) {
          closed.current = true; try { localStorage.removeItem(cacheKey); } catch { /* optional device cache */ }
          onFinish(result);
        }
      } catch (e) {
        cache();
        if (e instanceof ExamRequestError && e.status === 409) { blockedRef.current = true; setBlocked(true); }
        setError((e as Error).message); setStatus("Not saved to server — work kept on this device");
      } finally { pending.current = null; setSubmitting(false); }
    })();
    pending.current = task;
    await task;
  }, [exam.id, cacheKey, attempt.id, onFinish]);
  flushRef.current = flush;
  useEffect(() => {
    const timer = setInterval(() => { setRemaining(remainingNow()); }, 500);
    const autosave = setInterval(() => { void flushRef.current(); }, 3000);
    const online = () => { void flushRef.current(remainingNow() === 0); };
    const beforeUnload = (e: BeforeUnloadEvent) => { if (dirty.current && !closed.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("online", online); window.addEventListener("beforeunload", beforeUnload);
    return () => { clearInterval(timer); clearInterval(autosave); window.removeEventListener("online",online); window.removeEventListener("beforeunload",beforeUnload); };
    // Refs retain the latest work without resetting the server's deadline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.id]);
  const expirySent = useRef(false);
  useEffect(() => { if (!remaining && !expirySent.current) { expirySent.current = true; void flushRef.current(true); } }, [remaining]);
  useEffect(() => { latest.current = {html,answers}; cache(); if (dirty.current) { const timer = setTimeout(() => void flushRef.current(), 1000); return () => clearTimeout(timer); } }, [html, answers]); // eslint-disable-line react-hooks/exhaustive-deps
  function editHtml(value: string) { dirty.current = true; generation.current++; latest.current = {...latest.current,html:value}; setHtml(value); setStatus("Changes saved on this device; syncing…"); }
  function answer(id: string, label: string) { const next={...latest.current.answers,[id]:label}; dirty.current=true;generation.current++;latest.current={...latest.current,answers:next};setAnswers(next);setStatus("Changes saved on this device; syncing…"); }
  const [preview, setPreview] = useState<string | null>(null);
  const question = questions[questionIndex]; const answered = Object.keys(answers).length;
  const locked = !remaining || submitting || blocked;
  return <main className={`${styles.shell} ${styles.workspace}`}>
    <header className={styles.header}><ExamBrand section={actor.section}/><div className={styles.headerActions}><StudentIdentity actor={actor} compact/><div className={`${styles.timer} ${remaining < 300 ? styles.urgent : ""}`} role="timer" aria-label="Time remaining">{String(Math.floor(remaining/60)).padStart(2,"0")}:{String(remaining%60).padStart(2,"0")}<small>TIME REMAINING</small></div><button className={styles.primary} disabled={submitting || blocked} onClick={()=>setConfirm(true)}>{submitting?"Submitting…":"Submit examination"}</button></div></header>
    <div className={styles.workspaceBar}><div><strong>{exam.title}</strong><span className={styles.saveStatus} role="status">{status}</span></div><div className={styles.modeTabs}><button className={tab==="objectives"?styles.activeMode:""} onClick={()=>setTab("objectives")}>Objectives <span>{answered}/{questions.length}</span></button>{practical && <button className={tab==="practical"?styles.activeMode:""} onClick={()=>setTab("practical")}>HTML practical</button>}</div></div>
    {error && <div className={styles.error} role="alert">{error} {blocked?<button className={styles.secondary} onClick={()=>window.location.reload()}>Reload saved version</button>:<button className={styles.secondary} onClick={()=>void flushRef.current(remaining===0)}>Retry saving</button>}</div>}
    {!remaining && <p className={styles.notice}>Time has ended. Submitting the work last saved to the exam server. Keep this page open until submission is confirmed.</p>}
    {tab === "objectives" ? <div className={styles.objectiveLayout}><aside className={styles.questionSidebar}><span className={styles.eyebrow}>SECTION A</span><h2>Objective questions</h2><p>{answered} of {questions.length} answered</p><div className={styles.questionGrid}>{questions.map((q,i)=><button key={q.id} className={`${answers[q.id]?styles.answered:""} ${i===questionIndex?styles.currentQuestion:""}`} onClick={()=>setQuestionIndex(i)} aria-label={`Question ${i+1}${answers[q.id]?", answered":""}`} aria-current={i===questionIndex?"step":undefined}>{i+1}</button>)}</div><div className={styles.questionLegend}><span>● Answered</span><span>○ Not yet answered</span></div>{practical && <button className={styles.secondary} onClick={()=>setTab("practical")}>Go to HTML practical</button>}</aside><section className={styles.questionCard}>
      {question && <><span className={styles.eyebrow}>QUESTION {questionIndex+1} OF {questions.length}</span><h2 className={styles.prewrap}>{question.text}</h2>{question.image && <><img className={styles.questionDiagram} src={question.image.src} alt={question.image.alt}/><a href={question.image.src} target="_blank" rel="noopener noreferrer">Open block diagram full size</a></>}<fieldset disabled={locked} className={styles.options}><legend>Choose one answer</legend>{question.options.map(option=><label key={option.label} className={answers[question.id]===option.label?styles.chosenOption:""}><input type="radio" name={question.id} value={option.label} checked={answers[question.id]===option.label} onChange={()=>answer(question.id,option.label)}/><span className={styles.optionLetter}>{option.label}</span><span className={styles.prewrap}>{option.text}</span></label>)}</fieldset><div className={styles.questionNavigation}><button className={styles.secondary} disabled={!questionIndex} onClick={()=>setQuestionIndex(i=>i-1)}>Previous question</button>{questionIndex<questions.length-1?<button className={styles.primary} onClick={()=>setQuestionIndex(i=>i+1)}>Next question</button>:<button className={styles.primary} onClick={()=>practical?setTab("practical"):setConfirm(true)}>{practical?"Continue to practical":"Review & submit"}</button>}</div></>}
    </section></div> : <div className={`${styles.practicalLayout} ${preview === null ? styles.practicalWithoutPreview : ""}`}><aside className={styles.taskPanel}><span className={styles.eyebrow}>SECTION B · {exam.practicalMax} MARKS</span><h2>Your practical task</h2><p className={styles.prewrap}>{exam.practicalTask}</p>{exam.practicalTask.includes("/ict-assets/social-club.svg") && <div className={styles.tip}><strong>Provided image</strong><p><a href="/ict-assets/social-club.svg" target="_blank" rel="noopener noreferrer">Open the supplied club image</a></p><p>Use this image URL in src:</p><code>/ict-assets/social-club.svg</code></div>}<div className={styles.tip}><strong>Editor shortcuts</strong><p>Type <code>!</code>, then press Tab or accept the suggestion for the HTML blueprint.</p><p>Ctrl + Space: suggestions<br />Ctrl + Z: undo<br />Shift + Alt + F: format code</p></div></aside><section className={styles.editorPanel}><div className={styles.paneTitle}><span>index.html</span><button type="button" className={styles.previewButton} aria-expanded={preview !== null} aria-controls="ict-student-preview" onClick={()=>setPreview(html)}>Preview</button></div><div className={styles.editor}><HtmlEditor value={html} onChange={editHtml} readOnly={locked}/></div><div className={styles.editorFooter}>HTML · UTF-8 · Click Preview to view your webpage</div></section>{preview !== null && <section id="ict-student-preview" className={styles.previewPanel}><div className={styles.paneTitle}><span>Webpage preview</span><button className={styles.hidePreviewButton} onClick={()=>setPreview(null)}>Hide preview</button></div>{preview !== html && <p className={styles.previewNotice}>Code changed. Click Preview to refresh.</p>}<iframe title="HTML preview" sandbox="" srcDoc={previewDocument(preview)} referrerPolicy="no-referrer" /></section>}</div>}
    {confirm && <div className={styles.modalBackdrop}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="submit-title"><span className={styles.eyebrow}>FINAL SUBMISSION</span><h2 id="submit-title">Ready to hand in your exam?</h2><p>You have answered {answered} of {questions.length} objective questions. {questions.length-answered>0?`${questions.length-answered} question(s) remain unanswered.`:"All objective questions are answered."}</p><p>{practical?"Your current HTML practical will be submitted too. ":""}You cannot edit your work after submission.</p><div className={styles.formActions}><button className={styles.secondary} disabled={submitting} onClick={()=>setConfirm(false)}>Keep working</button><button className={styles.primary} disabled={submitting || blocked} onClick={()=>void flushRef.current(true)}>{submitting?"Submitting…":"Submit my examination"}</button></div>{error&&<p className={styles.error}>{error}</p>}</section></div>}
  </main>;
}
