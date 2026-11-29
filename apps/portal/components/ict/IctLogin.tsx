"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./IctExam.module.css";

export default function IctLogin({ passwordChange = false }: { passwordChange?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState("student");
  const [section,setSection] = useState<"PRIMARY"|"SECONDARY">("SECONDARY");
  const primary = section === "PRIMARY";
  useEffect(()=>{if(new URLSearchParams(window.location.search).get("section")==="PRIMARY")setSection("PRIMARY");},[]);
  useEffect(()=>{document.title=`ICT Examination | ${primary?"Prime Rose Academy":"Unicorn Cosmopolitan College"}`;},[primary]);
  const [identifier, setIdentifier] = useState(""); const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      if (passwordChange && (password.length < 8 || password !== confirm)) throw new Error("Use at least eight characters and enter the same password twice.");
      const response = await fetch(passwordChange ? "/api/v1/profile/setPassword" : "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(passwordChange ? { newPassword: password } : { identifier, password, role: mode === "student" ? "STUDENT" : "TEACHER", portal: mode === "admin" ? "admin" : "family" }) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error ?? "Could not sign in.");
      router.replace(!passwordChange && data.user?.mustChangePassword ? `/ict/password?section=${section}` : "/ict"); router.refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <main className={`${styles.shell} ${styles.login}`}>
    <section className={styles.loginStory}>
      <div className={styles.brand}><img src={primary?"/images/logo-prime-rose.png":"/images/logo-unicorn.png"} alt="School crest" /><span>{primary?<>Prime Rose<br/>Academy</>:<>Unicorn<br/>Cosmopolitan College</>}</span></div>
      <div><span className={styles.eyebrow}>THE ICT EXAMINATION PORTAL</span><h1>Think it.<br />{primary?"Know it.":"Code it."}<br /><em>{primary?"Show what you know.":"Bring it to life."}</em></h1><p>Your ideas. Your skills. Your next step in a digital world.</p></div>
      <div className={styles.loginFeatures}><span>01 &nbsp; Objective questions</span>{primary?<span>02 &nbsp; Practical with your examiner</span>:<><span>02 &nbsp; HTML practical</span><span>03 &nbsp; Preview your webpage</span></>}</div>
    </section>
    <section className={styles.loginPanel}><div className={styles.loginForm}>
      <span className={styles.pill}>ICT EXAMINATION</span><h2>{passwordChange ? "Set your password" : "Welcome back."}</h2>
      <p>{passwordChange ? "Choose your personal portal password, then continue to your exam." : "Sign in with your normal school portal credentials."}</p>
      {!passwordChange && <><div className={styles.modeTabs} aria-label="School arm"><button type="button" className={primary?styles.activeMode:""} onClick={()=>setSection("PRIMARY")}>Prime Rose Academy</button><button type="button" className={!primary?styles.activeMode:""} onClick={()=>setSection("SECONDARY")}>Unicorn College</button></div><div className={styles.modeTabs} aria-label="Sign-in type">{([["student","Student"],["teacher","Teacher"],["admin","Administrator"]] as const).map(([value,label]) => <button key={value} type="button" className={mode === value ? styles.activeMode : ""} onClick={() => {setMode(value);setError("");}}>{label}</button>)}</div></>}
      <form onSubmit={submit}>
        {!passwordChange && <label>{mode === "student" ? "Admission number / Student ID" : "Email, phone or staff ID"}<input name="identifier" autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder={mode === "student" ? "Enter your admission number" : "Enter your staff login"} required /></label>}
        <label>{passwordChange ? "New password" : "Password"}<input name="password" type="password" autoComplete={passwordChange ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" minLength={passwordChange ? 8 : undefined} required /></label>
        {passwordChange && <label>Confirm password<input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required /></label>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.primary} disabled={busy}>{busy ? "Please wait…" : passwordChange ? "Save password & continue" : "Sign in to ICT exam"}</button>
      </form>
      <p className={styles.loginNote}>Use the same admission number and password you use on your ID-card portal. If you cannot sign in, ask your examiner for help.</p>
      <Link href="/ict/login">{passwordChange ? "Back to sign in" : primary?"Prime Rose Academy":"Unicorn Cosmopolitan College"}</Link>
    </div></section>
  </main>;
}
