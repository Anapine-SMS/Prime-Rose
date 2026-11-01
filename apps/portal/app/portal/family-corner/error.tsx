"use client";

import { useEffect } from "react";
import { Alert, Button } from "@duga/ui";

export default function FamilyCornerError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Family Corner failed to render", error);
  }, [error]);

  return (
    <main style={{ maxWidth: 720, margin: "32px auto", padding: 16 }}>
      <Alert tone="danger">Family Corner could not load this time. Please try again.</Alert>
      <Button style={{ marginTop: 12 }} onClick={() => reset()}>Try again</Button>
    </main>
  );
}
