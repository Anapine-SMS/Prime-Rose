"use client";

import { useEffect, useState } from "react";
import { FunGameLauncher } from "@/components/FunGames";
import { ARCADE_GAMES, GUEST_ARCADE_SECONDS, type ArcadeGame } from "@/lib/arcade";
import { siteHomeUrl } from "@/lib/client/site";

export default function GuestGame({ kind }: { kind: ArcadeGame }) {
  const [deadline, setDeadline] = useState(0);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setTimeout(() => setFinished(true), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline]);

  async function begin() {
    setStarting(true);
    setError("");
    try {
      const response = await fetch(`/api/public/arcade/${kind}/trial`, { method: "POST" });
      const result = await response.json();
      if (!response.ok || !Number.isFinite(result.deadline)) throw new Error(result.error || "Could not start the trial.");
      if (result.deadline <= Date.now()) setFinished(true);
      else setDeadline(result.deadline);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStarting(false);
    }
  }

  const links = <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
    <a className="duga-btn" href="/login/student/primary">Primary student sign-in</a>
    <a className="duga-btn" href="/login/student/secondary">Secondary student sign-in</a>
    <a className="duga-btn duga-btn--outline" href={new URL("/contact", siteHomeUrl).href}>Contact school administration</a>
    <a className="duga-btn duga-btn--outline" href={new URL("/apply", siteHomeUrl).href}>Apply for admission</a>
  </div>;
  return <main style={{ maxWidth: 730, margin: "auto", padding: 16 }}>
    <header><h1>{ARCADE_GAMES[kind]}</h1><p>Prime Rules Games</p></header>
    {error && <p role="alert">{error}</p>}
    {finished ? <>
      <h2>Continue with the school</h2>
      <p>Sign in if you are a student. Contact school administration if you have forgotten your password. New students can apply for admission.</p>
      {links}
    </> : deadline ?
      <FunGameLauncher initialKind={kind} guestDeadline={deadline} freePlay onFinish={() => setFinished(true)} /> :
      <>
        <p>Try this game for up to {Math.floor(GUEST_ARCADE_SECONDS / 60)} minutes.</p>
        <button className="duga-btn" type="button" disabled={starting} onClick={begin}>{starting ? "Starting…" : "Play guest trial"}</button>
        <p>Already a student?</p>{links}
      </>}
  </main>;
}
