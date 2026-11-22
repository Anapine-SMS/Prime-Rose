"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { Button, Modal, PageHeader } from "@duga/ui";
import { FunGameLauncher, PrimeLabShelf, type GameKind } from "@/components/FunGames";
import ArcadeBankEditor from "@/components/primelab/ArcadeBankEditor";

export default function GamesClient({ student, progressKey, canManage, initialGame }: {
  student: boolean;
  progressKey?: string;
  canManage: boolean;
  initialGame: GameKind | null;
}) {
  const [allowed, setAllowed] = useState<GameKind[]>([]);
  const [assignmentError, setAssignmentError] = useState("");
  useEffect(() => {
    if (!student || !progressKey) return;
    const key = "arcade-available:" + progressKey;
    try { const cached = JSON.parse(localStorage.getItem(key) ?? "null"); if (Array.isArray(cached)) setAllowed(cached); } catch {}
    const load = () => api<GameKind[]>("arcade/available").then(entries => { setAllowed(entries); try { localStorage.setItem(key, JSON.stringify(entries)); } catch {} }).catch((error: Error) => setAssignmentError(error.message));
    void load();
    window.addEventListener("online", load);
    return () => window.removeEventListener("online", load);
  }, [student, progressKey]);
  const [game, setGame] = useState<GameKind | null>(initialGame);
  const [editorOpen, setEditorOpen] = useState(false);

  return <div>
    <PageHeader title="Educational Games" subtitle="Play, beat your best score, and earn help by answering your teacher’s questions."
      actions={canManage && <Button variant="outline" onClick={() => setEditorOpen(true)}>Manage game questions</Button>} />
    {student && !allowed.length && <p role="status">{assignmentError || "Your teacher’s assigned games will appear here."}</p>}
    <PrimeLabShelf onChoose={setGame} allowed={student ? allowed : undefined} />

    <Modal open={editorOpen} onClose={() => setEditorOpen(false)} title="Manage game questions" wide>
      {editorOpen && <ArcadeBankEditor />}
    </Modal>

    <Modal open={game !== null} onClose={() => setGame(null)} title="Prime Rules Games" wide>
      {game && <FunGameLauncher key={game} initialKind={game} freePlay student={student} progressKey={progressKey} onFinish={() => setGame(null)} />}
    </Modal>
  </div>;
}
