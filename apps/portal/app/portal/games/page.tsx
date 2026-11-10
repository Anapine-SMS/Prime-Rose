import { redirect } from "next/navigation";
import { hasPermission } from "@duga/core";
import { getSession } from "@duga/core/server";
import { isArcadeGame } from "@/lib/arcade";
import { featureEnabled } from "@/lib/server/features";
import GamesClient from "./GamesClient";

export default async function GamesPage({ searchParams }: { searchParams: Promise<{ game?: string | string[] }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user } = session;
  if (!hasPermission(user.role, "games:play") || !await featureEnabled(user.schoolId, user.role, "games")) redirect("/portal");
  const { game } = await searchParams;
  return <GamesClient
    student={user.role === "STUDENT"}
    progressKey={user.student?.id}
    canManage={hasPermission(user.role, "games:manage")}
    initialGame={isArcadeGame(game) ? game : null}
  />;
}
