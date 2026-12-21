import { prisma, requireSession } from "@duga/core/server";
import { readStoredImage } from "@/lib/server/storage";
import { cleanSignatureImage } from "@/lib/server/signatureImage";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const file = await prisma.fileUpload.findFirst({
      where: { id, schoolId: session.user.schoolId, OR: [{ purpose: "signature" }, { key: { startsWith: "signatures/" } }] },
      select: { bucket: true, key: true },
    });
    if (!file) return new Response(null, { status: 404 });
    const png = await cleanSignatureImage(await readStoredImage(file.bucket, file.key));
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=300" } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
