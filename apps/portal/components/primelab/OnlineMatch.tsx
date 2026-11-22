"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import type { RoomView, MatchAction } from "@/lib/arcade-match";
import type { ArcadeAssignment, ArcadeGame } from "@/lib/arcade";
import ChessGame from "./ChessGame";
import ScrabbleGame from "./ScrabbleGame";
import ArcadeChallengePanel from "./ArcadeChallengePanel";
import styles from "./PrimeLab.module.css";
export type MatchTransport = <T>(action: string, body: Record<string, unknown>) => Promise<T>;
export const schoolTransport: MatchTransport = (action, body) => api("arcade/" + action, { method: action === "room" ? "GET" : "POST", ...(action === "room" ? { query: { roomId: String(body.roomId) } } : { body }), loading: false });
export default function OnlineMatch({ initial, assignments, request = schoolTransport, onClose }: { initial: RoomView; assignments: ArcadeAssignment[]; request?: MatchTransport; onClose: () => void }) {
  const [room, setRoom] = useState(initial), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const latest = useRef(room); latest.current = room;
  const [reward, setReward] = useState<{ apply?: () => void; undo?: boolean }>();
  const [now, setNow] = useState(Date.now());
  const refresh = useCallback(async () => { try { const next = await request<RoomView>("room", { roomId: initial.id }); setRoom(previous => next.revision >= previous.revision ? next : previous); } catch (err) { setError((err as Error).message); } }, [initial.id, request]);
  useEffect(() => { let running = false; const poll = async () => { setNow(Date.now()); if (running || !navigator.onLine) return; running = true; try { await refresh(); } finally { running = false; } }; void poll(); const timer = window.setInterval(poll, 2500); window.addEventListener("online", poll); return () => { clearInterval(timer); window.removeEventListener("online", poll); }; }, [refresh]);
  async function move(action: MatchAction, challengeId?: string) {
    if (busy) return;
    setBusy(true); setError("");
    try { const next = await request<RoomView>("move", { roomId: room.id, revision: latest.current.revision, move: action, challengeId }); setRoom(previous => next.revision >= previous.revision ? next : previous); window.dispatchEvent(new Event("arcade-scores-synced")); }
    catch (err) { setError((err as Error).message); await refresh(); }
    finally { setBusy(false); }
  }
  const expired = now >= Date.parse(room.expiresAt), done = room.status === "FINISHED" || expired;
  const paused = busy || !!reward || room.status !== "PLAYING" || done;
  return <section className={styles.frame} aria-label="Live two-player match">
    <div className={styles.controls}><strong>{room.hostName} vs {room.guestName ?? "Waiting for a friend"}</strong><button type="button" onClick={onClose}>Back</button></div>
    <p role="status">{expired ? "The assignment period has ended." : room.status === "WAITING" ? "Waiting for your invited friend to join. You can return to this match from Play with a friend." : done ? "Match complete. School players’ best scores have been saved." : room.turn === room.side ? "Your turn" : "Your friend’s turn"}</p>
    {error && <p role="alert">{error} <button type="button" onClick={refresh}>Refresh board</button></p>}
    <div hidden={!!reward}>
      {room.chess && <ChessGame onScore={() => {}} onEnd={() => {}} arcade paused={paused} learn={apply => setReward({ apply })} remote={{ history: room.chess.history, side: room.side, onMove: move, onUndo: () => setReward({ undo: true }) }} />}
      {room.scrabble && <ScrabbleGame onScore={() => {}} onEnd={() => {}} paused={paused} learn={apply => setReward({ apply })} remote={{ room, onAction: move }} />}
    </div>
    {reward && !done && <ArcadeChallengePanel kind={room.kind} round={room.id} use={room.rewardUses} assignments={assignments} request={(action, body) => request("roomReward", { ...body, roomId: room.id, rewardAction: action })}
      onWin={async proof => { const earned = reward; setReward(undefined); if (earned.undo) await move({ type: "undo" }, proof); else { try { await request("roomReward", { roomId: room.id, rewardAction: "claim", id: proof }); earned.apply?.(); await refresh(); } catch (err) { setError((err as Error).message); } } }}
      onCancel={message => { setReward(undefined); setError(message); }} onFail={() => { setReward(undefined); void move({ type: "resign" }); }} />}
    {!done && <button type="button" disabled={busy} onClick={() => { if (window.confirm("End this match?")) void move({ type: "resign" }); }}>Resign</button>}
  </section>;
}
export function MultiplayerLobby({ kind, assignments, onClose }: { kind: ArcadeGame; assignments: ArcadeAssignment[]; onClose: () => void }) {
  const [data, setData] = useState<{ peers: { id: string; name: string; online: boolean }[]; rooms: { id: string; hostName: string; guestName: string | null; status: string }[] }>();
  const [room, setRoom] = useState<RoomView>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let active = true; let loading = false; const load = async () => { if (loading) return; loading = true; try { const next = await api<NonNullable<typeof data>>("arcade/lobby", { query: { kind }, loading: false }); if (active) setData(next); } catch (err) { if (active) setError((err as Error).message); } finally { loading = false; } }; void load(); const timer = window.setInterval(load, 10000); return () => { active = false; clearInterval(timer); }; }, [kind]);
  async function open(roomId?: string, studentId?: string) { setBusy(true); setError(""); try { const next = await schoolTransport<RoomView>(roomId ? "joinRoom" : "createRoom", roomId ? { roomId } : { bankId: assignments.find(bank => bank.endsAt && Date.parse(bank.endsAt) > Date.now())?.id, studentId }); setRoom(next); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } }
  if (room) return <><OnlineMatch initial={room} assignments={assignments} onClose={() => setRoom(undefined)} />{room.status === "WAITING" && <button type="button" onClick={async () => { try { const link = await schoolTransport<{ path: string }>("share", { bankId: assignments.find(bank => bank.endsAt && Date.parse(bank.endsAt) > Date.now())?.id }); const url = new URL(link.path + "?room=" + room.id, location.origin).href; try { await navigator.clipboard.writeText(url); setError("Invitation copied."); } catch { setError(url); } } catch (err) { setError((err as Error).message); } }}>Copy friend invitation</button>}{error && <p role="status">{error}</p>}</>;
  return <section className={styles.challenge}><h3>Play with a friend</h3><p>School friends must also have an active teacher assignment. Live matches need an internet connection.</p>{error && <p role="alert">{error}</p>}
    <button type="button" onClick={onClose}>Back to solo game</button>
    <button type="button" disabled={busy} onClick={() => open()}>Create match for an outside friend</button>
    <h4>Your matches and invitations</h4>{data?.rooms.length ? data.rooms.map(match => <button key={match.id} type="button" disabled={busy} onClick={() => open(match.id)}>{match.hostName} vs {match.guestName ?? "Friend"} · {match.status === "WAITING" ? "Join / open" : "Continue"}</button>) : <p>No open matches.</p>}
    <h4>Assigned school friends</h4>{data?.peers.map(peer => <button type="button" key={peer.id} disabled={busy} onClick={() => open(undefined, peer.id)}>{peer.online ? "● Online · " : "○ Offline · "}{peer.name} · Invite</button>)}{data && !data.peers.length && <p>No other students have this game assigned right now.</p>}
  </section>;
}
