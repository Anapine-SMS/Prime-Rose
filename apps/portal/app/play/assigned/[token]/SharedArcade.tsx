"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FunGameLauncher } from "@/components/FunGames";
import { siteHomeUrl } from "@/lib/client/site";
import OnlineMatch, { type MatchTransport } from "@/components/primelab/OnlineMatch";
import type { ArcadeAssignment, ArcadeGame } from "@/lib/arcade";
import type { RoomView } from "@/lib/arcade-match";
type Info = { kind: ArcadeGame; expiresAt: string; assignment: ArcadeAssignment; studentId?: string };
export default function SharedArcade({ token }: { token: string }) {
  const [info, setInfo] = useState<Info>(), [room, setRoom] = useState<RoomView>(), [error, setError] = useState(""), [expired, setExpired] = useState(false);
  const request: MatchTransport = useCallback(async (action, body) => { const response = await fetch("/api/public/arcade-share/" + token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, action }), cache: "no-store" }); const json = await response.json(); if (!response.ok) throw new Error(json.error || "The invitation could not be opened."); return json.data; }, [token]);
  useEffect(() => { let active = true; fetch("/api/public/arcade-share/" + token, { cache: "no-store" }).then(async response => { const json = await response.json(); if (!response.ok) throw new Error(json.error); if (!active) return; setInfo(json.data); const roomId = new URLSearchParams(location.search).get("room"); if (roomId) { try { const next = await request<RoomView>("joinRoom", { roomId }); if (active) setRoom(next); } catch (err) { if (active) setError((err as Error).message); } } }).catch(err => { if (active) setError(err.message); }); return () => { active = false; }; }, [token, request]);
  useEffect(() => { if (!info) return; const check = () => setExpired(Date.now() >= Date.parse(info.expiresAt)); check(); const timer = window.setInterval(check, 1000); return () => clearInterval(timer); }, [info]);
  return <main style={{ maxWidth: 760, margin: "auto", padding: "20px 12px", minWidth: 0 }}><h1>Play and learn together</h1>{error && <p role="alert">{error}</p>}
    {!info && !error && <p>Checking your invitation…</p>}
    {info && !expired && <><p>Available until {new Date(info.expiresAt).toLocaleString()}. Help and hints are earned with your teacher’s questions.</p>{room ? <OnlineMatch initial={room} assignments={[info.assignment]} request={request} onClose={() => setRoom(undefined)} /> : <FunGameLauncher initialKind={info.kind} freePlay student={!!info.studentId} progressKey={info.studentId} guestAssignments={[info.assignment]} guestDeadline={Date.parse(info.expiresAt)} onFinish={() => setExpired(Date.now() >= Date.parse(info.expiresAt))} />}</>}
    {expired && <p>This assignment period has ended.</p>}<p><Link href="/login/student/primary">Primary sign in</Link> · <Link href="/login/student/secondary">Secondary sign in</Link> · <a href={new URL("/apply", siteHomeUrl).href}>Join our school</a></p>
  </main>;
}
