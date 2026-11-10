"use client";

import { useState } from "react";
import { Button, Modal, PageHeader } from "@duga/ui";
import { FunGameLauncher, PrimeLabShelf, type GameKind } from "@/components/FunGames";
import ArcadeBankEditor from "@/components/primelab/ArcadeBankEditor";

export default function GamesClient({ student, progressKey, canManage, initialGame }: {
  student: boolean;
  progressKey?: string;
  canManage: boolean;
  initialGame: GameKind | null;
}) {
  const [game, setGame] = useState<GameKind | null>(initialGame);
  const [editorOpen, setEditorOpen] = useState(false);

  return <div>
    <PageHeader title="Educational Games" subtitle="Play, beat your best score, and earn help by answering your teacher’s questions."
      actions={canManage && <Button variant="outline" onClick={() => setEditorOpen(true)}>Manage game questions</Button>} />
    <PrimeLabShelf onChoose={setGame} />

    <Modal open={editorOpen} onClose={() => setEditorOpen(false)} title="Manage game questions" wide>
      {editorOpen && <ArcadeBankEditor />}
    </Modal>

    <Modal open={game !== null} onClose={() => setGame(null)} title="Prime Rules Games" wide>
      {game && <FunGameLauncher key={game} initialKind={game} freePlay student={student} progressKey={progressKey} onFinish={() => setGame(null)} />}
    </Modal>
  </div>;
}
