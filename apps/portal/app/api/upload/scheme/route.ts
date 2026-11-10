import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { MAX_SCHEME_BYTES, MAX_SCHEME_MB } from "@/lib/scheme-upload";
import { assertPermission } from "@duga/core";
import { checkRateLimit, prisma, requireSession } from "@duga/core/server";
import { clientErrorMessage, rejectCrossSite } from "@/lib/server/requestGuard";
import { createDirectUpload, getDirectUploadSize, removeFile } from "@/lib/server/storage";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;

  try {
    const session = await requireSession();
    assertPermission(session.user.role, "curriculum:manage");
    const body = await request.json();

    if (body?.action === "prepare") {
      const size = Number(body.size);
      const mime = typeof body.mime === "string" ? body.mime : "";
      if (mime !== "application/pdf") {
        return NextResponse.json({ ok: false, error: "Only PDF files are allowed." }, { status: 400 });
      }
      if (!Number.isSafeInteger(size) || size < 1 || size > MAX_SCHEME_BYTES) {
        return NextResponse.json({ ok: false, error: `Scheme PDFs must be ${MAX_SCHEME_MB} MB or smaller.` }, { status: 400 });
      }

      const rl = checkRateLimit(`upload:scheme:${session.user.id}`, 20, 5 * 60_000);
      if (!rl.allowed) {
        const waitMinutes = Math.max(1, Math.ceil((rl.retryAfterSeconds ?? 60) / 60));
        return NextResponse.json(
          { ok: false, error: `Too many uploads. Please wait about ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"} and try again.` },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
        );
      }

      const name = `${crypto.randomUUID()}.pdf`;
      const direct = await createDirectUpload({ folder: "scheme", name, mime, requiredBytes: size });
      const upload = await prisma.fileUpload.create({
        data: {
          schoolId: session.user.schoolId,
          uploadedByUserId: session.user.id,
          bucket: direct.bucket,
          key: direct.key,
          url: direct.publicUrl,
          mime,
          size,
          purpose: `scheme-pending-${direct.provider}`,
        },
        select: { id: true },
      });
      return NextResponse.json({ ok: true, data: { ...direct, id: upload.id, size, mime } });
    }

    if (body?.action === "complete") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!id) return NextResponse.json({ ok: false, error: "Upload ID is required." }, { status: 400 });
      const upload = await prisma.fileUpload.findFirst({
        where: {
          id,
          schoolId: session.user.schoolId,
          uploadedByUserId: session.user.id,
          purpose: { in: ["scheme", "scheme-pending-r2", "scheme-pending-supabase"] },
        },
      });
      if (!upload) return NextResponse.json({ ok: false, error: "Upload session not found. Please retry the upload." }, { status: 404 });
      if (upload.purpose === "scheme") return NextResponse.json({ ok: true, data: { id: upload.id, url: upload.url } });

      const provider = upload.purpose === "scheme-pending-r2" ? "r2" : "supabase";
      let actualSize: number | null = null;
      try {
        actualSize = await getDirectUploadSize(upload.bucket, upload.key, provider);
      } catch {
        actualSize = null;
      }
      if (actualSize === null) {
        return NextResponse.json({ ok: false, error: "Storage could not confirm the PDF. Please try again." }, { status: 503 });
      }
      if (actualSize !== upload.size || actualSize > MAX_SCHEME_BYTES) {
        await removeFile(upload.key).catch(() => undefined);
        await prisma.fileUpload.delete({ where: { id: upload.id } });
        return NextResponse.json({ ok: false, error: "The PDF did not finish uploading. Please try again." }, { status: 400 });
      }

      const completed = await prisma.fileUpload.update({ where: { id: upload.id }, data: { purpose: "scheme" }, select: { id: true, url: true } });
      return NextResponse.json({ ok: true, data: completed });
    }

    return NextResponse.json({ ok: false, error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const err = error as Error & { status?: number };
    const status = err.status ?? (err.name === "ForbiddenError" ? 403 : 500);
    if (status >= 500) console.error("scheme upload error:", err);
    return NextResponse.json({ ok: false, error: clientErrorMessage(err, status) }, { status });
  }
}
