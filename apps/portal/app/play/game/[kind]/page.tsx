import { notFound, redirect } from "next/navigation";
import { getSession } from "@duga/core/server";
import { isArcadeGame } from "@/lib/arcade";
import GuestGame from "./GuestGame";

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isArcadeGame(kind)) notFound();
  const session = await getSession();
  if (session?.user.role === "STUDENT" && !session.user.mustChangePassword) redirect(`/portal/games?game=${kind}`);
  return <GuestGame kind={kind} />;
}
