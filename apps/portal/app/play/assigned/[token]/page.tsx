import SharedArcade from "./SharedArcade";
export default async function AssignedGamePage({ params }: { params: Promise<{ token: string }> }) { const { token } = await params; return <SharedArcade token={token} />; }
