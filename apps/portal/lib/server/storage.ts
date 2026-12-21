import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, HeadObjectCommand, GetBucketCorsCommand, PutBucketCorsCommand, CreateBucketCommand, type CORSRule } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const BUCKET = "duga-assets";

export async function readStoredImage(bucket: string, key: string): Promise<Buffer> {
  if (r2Configured() && bucket === process.env.R2_BUCKET) {
    const result = await r2Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!result.Body) throw new Error("Image not found");
    return Buffer.from(await result.Body.transformToByteArray());
  }
  const { data, error } = await supabaseAdmin().storage.from(bucket).download(key);
  if (error || !data) throw new Error("Image not found");
  return Buffer.from(await data.arrayBuffer());
}

// Cloudflare R2 is the primary target (10GB free, zero egress) — used
// whenever its env vars are configured. Falls back to Supabase Storage (the
// original provider, 1GB free) so uploads keep working unchanged until R2
// credentials are added; nothing about existing files or URLs is touched.
function r2Configured(): boolean {
  return !!(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET && process.env.R2_PUBLIC_URL);
}

// ---------------------------------------------------------------------------
// Cloudflare R2 (S3-compatible)
// ---------------------------------------------------------------------------

let _r2: S3Client | null = null;
let _r2BucketEnsured = false;
let _r2CorsEnsured = false;

function r2Client(): S3Client {
  if (!_r2) {
    _r2 = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return _r2;
}

async function ensureR2Bucket(): Promise<void> {
  if (_r2BucketEnsured) return;
  const client = r2Client();
  const bucket = process.env.R2_BUCKET!;
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket })).catch(() => undefined);
  }
  _r2BucketEnsured = true;
}

async function ensureR2BrowserUploadCors(): Promise<void> {
  if (_r2CorsEnsured) return;
  const client = r2Client();
  const bucket = process.env.R2_BUCKET!;
  let existingRules: CORSRule[] = [];
  try {
    const result = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
    existingRules = result.CORSRules ?? [];
  } catch (error) {
    const name = (error as Error).name;
    if (name !== "NoSuchCORSConfiguration" && name !== "NotFound") {
      throw new Error("Could not check R2 browser-upload settings. Please allow bucket CORS configuration for the R2 API token.");
    }
  }

  const allowedOrigins = [
    "https://portal.primeroseandunicorn.com",
    "https://www.portal.primeroseandunicorn.com",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
    "http://localhost:3001",
  ].filter(Boolean);
  const browserUploadRule: CORSRule = {
    AllowedOrigins: allowedOrigins,
    AllowedMethods: ["PUT", "HEAD"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["ETag"],
    MaxAgeSeconds: 3600,
  };
  const alreadyAllowsUpload = existingRules.some((rule) =>
    rule.AllowedMethods?.includes("PUT") && rule.AllowedHeaders?.includes("*") &&
    allowedOrigins.every((origin) => rule.AllowedOrigins?.includes("*") || rule.AllowedOrigins?.includes(origin)),
  );
  if (!alreadyAllowsUpload) {
    await client.send(new PutBucketCorsCommand({ Bucket: bucket, CORSConfiguration: { CORSRules: [...existingRules, browserUploadRule] } }));
  }
  _r2CorsEnsured = true;
}

async function uploadToR2(opts: { folder: string; name: string; mime: string; buffer: Buffer }): Promise<{ url: string; key: string; bucket: string }> {
  await ensureR2Bucket();
  const bucket = process.env.R2_BUCKET!;
  const key = `${opts.folder}/${opts.name}`;
  await r2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: opts.buffer,
      ContentType: opts.mime,
    }),
  );
  const base = process.env.R2_PUBLIC_URL!.replace(/\/$/, "");
  return { url: `${base}/${key}`, key, bucket };
}

async function removeFromR2(key: string): Promise<void> {
  await r2Client().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key }));
}

// ---------------------------------------------------------------------------
// Supabase Storage (fallback / legacy)
// ---------------------------------------------------------------------------

let _admin: SupabaseClient | null = null;

function supabaseAdmin(): SupabaseClient {
  if (!_admin) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      const err = new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for uploads") as Error & { status?: number };
      err.status = 500;
      throw err;
    }
    _admin = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

async function ensureSupabaseBucket(requiredBytes?: number): Promise<void> {
  const sb = supabaseAdmin();
  const { data, error } = await sb.storage.getBucket(BUCKET);
  const desiredLimit = requiredBytes ?? 64 * 1024 * 1024;
  if (error || !data) {
    const created = await sb.storage.createBucket(BUCKET, { public: true, fileSizeLimit: desiredLimit });
    // Some Storage backends reject a fileSizeLimit at creation time; retry with
    // the bare minimum so the bucket still gets created.
    if (created.error) {
      if (requiredBytes) throw new Error("Could not prepare the PDF storage bucket. Check the storage configuration and file-size limit.");
      await sb.storage.createBucket(BUCKET, { public: true });
    }
    return;
  }
  const current = typeof data.file_size_limit === "number" ? data.file_size_limit : 0;
  if (current > 0 && current < desiredLimit) {
    const updated = await sb.storage.updateBucket(BUCKET, {
      public: data.public,
      allowedMimeTypes: data.allowed_mime_types ?? undefined,
      fileSizeLimit: desiredLimit,
    });
    if (requiredBytes && updated.error) {
      throw new Error("The storage bucket rejected this PDF size. Set the Supabase global file size limit to at least 25 MB and try again.");
    }
  }
}

async function uploadToSupabase(opts: { folder: string; name: string; mime: string; buffer: Buffer }): Promise<{ url: string; key: string; bucket: string }> {
  const sb = supabaseAdmin();
  await ensureSupabaseBucket();
  const key = `${opts.folder}/${opts.name}`;
  const { error } = await sb.storage.from(BUCKET).upload(key, opts.buffer, {
    contentType: opts.mime,
    upsert: false,
  });
  if (error) {
    const err = new Error(`Storage upload failed: ${error.message}`) as Error & { status?: number };
    err.status = 500;
    throw err;
  }
  const { data } = sb.storage.from(BUCKET).getPublicUrl(key);
  return { url: data.publicUrl, key, bucket: BUCKET };
}

async function removeFromSupabase(key: string): Promise<void> {
  const sb = supabaseAdmin();
  const { error } = await sb.storage.from(BUCKET).remove([key]);
  if (error) {
    const err = new Error(`Storage delete failed: ${error.message}`) as Error & { status?: number };
    err.status = 500;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Public API — unchanged signatures, callers don't need to know the provider.
// ---------------------------------------------------------------------------

const COMPRESSIBLE_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Resize/re-encode photos to WebP at upload time to keep storage and
 * bandwidth down. Leaves non-image files (PDFs, EPUBs, etc.) untouched.
 */
async function compressIfImage(mime: string, buffer: Buffer, news = false): Promise<{ mime: string; buffer: Buffer }> {
  if (!COMPRESSIBLE_IMAGE_MIME.has(mime)) return { mime, buffer };
  try {
    const sharp = (await import("sharp")).default;
    const out = await sharp(buffer)
      .rotate()
      .resize({ width: news ? 1440 : 1920, height: news ? 1440 : 1920, fit: "inside", withoutEnlargement: true })
      .webp({ quality: news ? 72 : 82 })
      .toBuffer();
    return { mime: "image/webp", buffer: out };
  } catch {
    // sharp couldn't decode this as a real image despite the claimed
    // image/* mime type — the client-supplied Content-Type is attacker-
    // controlled, so a decode failure means the bytes aren't actually what
    // they're claimed to be. Reject rather than silently storing an
    // unverified buffer under an image mime type.
    const err = new Error("This file could not be read as a valid image.") as Error & { status?: number };
    err.status = 400;
    throw err;
  }
}

/** Remove paper/shadows from signature photos, then crop and enlarge only the ink. */
async function makeSignatureTransparent(buffer: Buffer): Promise<{ mime: string; buffer: Buffer }> {
  try {
    const sharp = (await import("sharp")).default;
    const source = sharp(buffer)
      .rotate()
      .toColourspace("srgb")
      .resize({ width: 1400, height: 700, fit: "inside", withoutEnlargement: true });
    const [{ data, info }, background] = await Promise.all([
      source.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
      source.clone().flatten({ background: "#ffffff" }).blur(12).removeAlpha().toColourspace("srgb").raw().toBuffer(),
    ]);

    let left = info.width;
    let top = info.height;
    let right = -1;
    let bottom = -1;
    for (let i = 0; i < data.length; i += info.channels) {
      const red = data[i]!;
      const green = data[i + 1]!;
      const blue = data[i + 2]!;
      const bgRed = background[(i / info.channels) * 3]!;
      const bgGreen = background[(i / info.channels) * 3 + 1]!;
      const bgBlue = background[(i / info.channels) * 3 + 2]!;
      const contrast = Math.max(Math.abs(red - bgRed), Math.abs(green - bgGreen), Math.abs(blue - bgBlue));
      // Local contrast removes uneven lighting and paper texture as well as
      // plain white backgrounds; the soft ramp preserves antialiased ink.
      const opacity = Math.max(0, Math.min(255, Math.round(((contrast - 14) / 42) * 255)));
      data[i + 3] = Math.round(data[i + 3]! * opacity / 255);
      if (data[i + 3]! > 22) {
        const pixel = i / info.channels;
        const x = pixel % info.width;
        const y = Math.floor(pixel / info.width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left || bottom < top) throw new Error("No signature ink detected");

    const padding = Math.max(8, Math.round(Math.max(right - left + 1, bottom - top + 1) * 0.04));
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(info.width - 1, right + padding);
    bottom = Math.min(info.height - 1, bottom + padding);
    const cropped = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
      .resize({ width: 1680, height: 480, fit: "inside", withoutEnlargement: false })
      .png()
      .toBuffer({ resolveWithObject: true });
    const output = await sharp({
      create: { width: 1800, height: 540, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: cropped.data, left: Math.round((1800 - cropped.info.width) / 2), top: Math.round((540 - cropped.info.height) / 2) }])
      .webp({ quality: 94, alphaQuality: 100 })
      .toBuffer();
    return { mime: "image/webp", buffer: output };
  } catch (cause) {
    const message = cause instanceof Error && cause.message === "No signature ink detected"
      ? "We could not isolate a clear signature. Upload a closer, well-lit image of the signature on paper."
      : "This signature image could not be processed. Please upload a JPG, PNG, or WebP image.";
    const err = new Error(message) as Error & { status?: number };
    err.status = 400;
    throw err;
  }
}

function extForMime(mime: string, fallbackName: string): string {
  if (mime === "image/webp") return fallbackName.replace(/\.[^.]+$/, ".webp");
  return fallbackName;
}

export async function uploadPublicFile(opts: {
  folder: string;
  name: string;
  mime: string;
  buffer: Buffer;
}): Promise<{ url: string; key: string; bucket: string }> {
  const { mime, buffer } = opts.folder === "signatures"
    ? await makeSignatureTransparent(opts.buffer)
    : await compressIfImage(opts.mime, opts.buffer, opts.folder === "news");
  const name = extForMime(mime, opts.name);
  const input = { folder: opts.folder, name, mime, buffer };
  return r2Configured() ? uploadToR2(input) : uploadToSupabase(input);
}

// Create a short-lived direct-to-storage upload so large documents do not
// pass through a Vercel function (which rejects request bodies above 4.5 MB).
export async function createDirectUpload(opts: { folder: string; name: string; mime: string; requiredBytes: number }): Promise<{
  uploadUrl: string;
  publicUrl: string;
  key: string;
  bucket: string;
  provider: "r2" | "supabase";
}> {
  const key = `${opts.folder}/${opts.name}`;
  if (r2Configured()) {
    await ensureR2Bucket();
    await ensureR2BrowserUploadCors();
    const bucket = process.env.R2_BUCKET!;
    const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: opts.mime });
    const uploadUrl = await getSignedUrl(r2Client(), command, { expiresIn: 15 * 60 });
    const base = process.env.R2_PUBLIC_URL!.replace(/\/$/, "");
    return { uploadUrl, publicUrl: `${base}/${key}`, key, bucket, provider: "r2" };
  }

  const sb = supabaseAdmin();
  await ensureSupabaseBucket(opts.requiredBytes);
  const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(key, { upsert: false });
  if (error) throw new Error(`Could not prepare storage upload: ${error.message}`);
  const { data: publicData } = sb.storage.from(BUCKET).getPublicUrl(key);
  return { uploadUrl: data.signedUrl, publicUrl: publicData.publicUrl, key, bucket: BUCKET, provider: "supabase" };
}

export async function getDirectUploadSize(bucket: string, key: string, provider: "r2" | "supabase"): Promise<number | null> {
  if (provider === "r2") {
    const result = await r2Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return typeof result.ContentLength === "number" ? result.ContentLength : null;
  }
  const { data, error } = await supabaseAdmin().storage.from(bucket).info(key);
  if (error) return null;
  const size = data?.metadata?.size;
  return typeof size === "number" ? size : typeof size === "string" ? Number(size) : null;
}

export async function removeFile(key: string): Promise<void> {
  return r2Configured() ? removeFromR2(key) : removeFromSupabase(key);
}
