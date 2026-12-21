// Prepare both old and new signature images for report sheets.
export async function cleanSignatureImage(buffer: Buffer): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(buffer).rotate().toColourspace("srgb")
    .resize({ width: 1400, height: 700, fit: "inside", withoutEnlargement: true })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 248) transparent++;
  const hasTransparency = transparent > info.width * info.height * 0.02;
  const background = hasTransparency ? null : await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  }).flatten({ background: "#ffffff" }).blur(Math.max(5, Math.min(info.width, info.height) * 0.025))
    .removeAlpha().raw().toBuffer();
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let pixel = 0; pixel < info.width * info.height; pixel++) {
    const i = pixel * 4;
    const contrast = background ? Math.max(
      Math.abs(data[i]! - background[pixel * 3]!),
      Math.abs(data[i + 1]! - background[pixel * 3 + 1]!),
      Math.abs(data[i + 2]! - background[pixel * 3 + 2]!),
    ) : 255;
    const opacity = hasTransparency ? 255 : Math.max(0, Math.min(255, Math.round((contrast - 14) / 42 * 255)));
    const alpha = Math.round(data[i + 3]! * opacity / 255);
    data[i] = data[i + 1] = data[i + 2] = 0;
    data[i + 3] = alpha < 28 ? 0 : alpha;
    if (data[i + 3]! >= 52) {
      const x = pixel % info.width, y = Math.floor(pixel / info.width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left || bottom < top) throw new Error("No signature ink detected");
  const pad = Math.max(6, Math.round(Math.max(right - left + 1, bottom - top + 1) * 0.04));
  left = Math.max(0, left - pad); top = Math.max(0, top - pad);
  right = Math.min(info.width - 1, right + pad); bottom = Math.min(info.height - 1, bottom + pad);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toBuffer();
}
