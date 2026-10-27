"use client";

// In-app camera QR scanner — grabs frames from the device camera, decodes
// them client-side with jsQR, and reports each newly-seen code to the
// caller. Nothing leaves the app; there is no external scanner integration.
// A short cooldown per code prevents one steady frame from firing the same
// scan repeatedly while the badge is still in view.

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

function admissionNumberFromText(text: string): string | null {
  // Printed codes use PRA/YYYY/NNNN or UCC/YYYY/NNNN. OCR may insert spaces,
  // confuse O with 0, or read a slash as a bar/backslash; normalize only those
  // harmless variations, then require a complete code before submitting it.
  const compact = text
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[|\\]/g, "/")
    .replace(/[.-]/g, "/");
  const candidate = compact.match(/(?:PRA|UCC)\/?20[0-9O]{2}\/?[0-9O]{4}(?![0-9O])/)?.[0];
  if (!candidate) return null;
  const normalized = candidate.replace(/O/g, "0");
  const parts = normalized.match(/^(PRA|UCC)\/?(20\d{2})\/?(\d{4})$/);
  return parts ? `${parts[1]}/${parts[2]}/${parts[3]}` : null;
}

export function QrScanner({ active, onDecode, cooldownMs = 2500 }: { active: boolean; onDecode: (text: string) => void; cooldownMs?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const cooldownRef = useRef(cooldownMs);
  cooldownRef.current = cooldownMs;
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [numberReaderStatus, setNumberReaderStatus] = useState("Preparing ID number reader…");

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let raf: number;
    let lastFrameAt = 0;
    let lastEnhancedAt = 0;
    let lastOcrAt = 0;
    let ocrBusy = false;
    let ocrWorker: import("tesseract.js").Worker | null = null;
    const lastSeen = { text: "", at: 0 };
    const enhancedCanvas = document.createElement("canvas");
    const enhancedContext = enhancedCanvas.getContext("2d", { willReadFrequently: true });

    function tick(now: number) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      // Decoding every animation frame is wasteful on phones. A clear,
      // high-resolution frame every 250ms is easier for the decoder and
      // still feels immediate at the gate.
      if (now - lastFrameAt >= 250 && video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        lastFrameAt = now;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          // First try the untouched camera frame. If the printed code is
          // small or slightly soft, retry a contrast-enhanced version.
          let code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "attemptBoth" });
          if (!code && enhancedContext && now - lastEnhancedAt >= 650) {
            lastEnhancedAt = now;
            // The scanner guide is centered. Cropping that area and scaling
            // it up gives jsQR more room to locate small modules in soft
            // camera frames; contrast adjustment helps with light print.
            const cropSize = Math.floor(Math.min(frame.width, frame.height) * 0.86);
            const cropX = Math.floor((frame.width - cropSize) / 2);
            const cropY = Math.floor((frame.height - cropSize) / 2);
            const enlargedSize = Math.min(960, Math.round(cropSize * 1.5));
            enhancedCanvas.width = enlargedSize;
            enhancedCanvas.height = enlargedSize;
            enhancedContext.imageSmoothingEnabled = false;
            enhancedContext.drawImage(canvas, cropX, cropY, cropSize, cropSize, 0, 0, enlargedSize, enlargedSize);
            const enhanced = enhancedContext.getImageData(0, 0, enlargedSize, enlargedSize);
            for (let i = 0; i < enhanced.data.length; i += 4) {
              const gray = Math.round(0.299 * enhanced.data[i]! + 0.587 * enhanced.data[i + 1]! + 0.114 * enhanced.data[i + 2]!);
              const contrast = Math.max(0, Math.min(255, Math.round((gray - 128) * 1.45 + 128)));
              enhanced.data[i] = contrast;
              enhanced.data[i + 1] = contrast;
              enhanced.data[i + 2] = contrast;
            }
            enhancedContext.putImageData(enhanced, 0, 0);
            code = jsQR(enhanced.data, enhanced.width, enhanced.height, { inversionAttempts: "attemptBoth" });

            // QR remains the first and fastest path. If neither QR attempt
            // succeeds, read the nearby printed ID from the same centered
            // crop. The OCR worker stays on-device and only submits a strict,
            // full PRA/UCC admission number to the existing gate endpoint.
            if (!code && ocrWorker && !ocrBusy && now - lastOcrAt >= 500) {
              lastOcrAt = now;
              ocrBusy = true;
              const image = enhancedCanvas.toDataURL("image/jpeg", 0.92);
              void ocrWorker.recognize(image)
                .then(({ data }) => {
                  if (cancelled) return;
                  const admissionNumber = admissionNumberFromText(data.text);
                  if (!admissionNumber) return;
                  const detectedAt = Date.now();
                  if (admissionNumber !== lastSeen.text || detectedAt - lastSeen.at > cooldownRef.current) {
                    lastSeen.text = admissionNumber;
                    lastSeen.at = detectedAt;
                    onDecodeRef.current(admissionNumber);
                  }
                })
                .catch(() => undefined)
                .finally(() => { ocrBusy = false; });
            }
          }
          if (code?.data) {
            const now = Date.now();
            if (code.data !== lastSeen.text || now - lastSeen.at > cooldownRef.current) {
              lastSeen.text = code.data;
              lastSeen.at = now;
              onDecodeRef.current(code.data);
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    }

    setCameraError(null);
    setNumberReaderStatus("Preparing ID number reader…");
    void (async () => {
      try {
        const { createWorker, PSM } = await import("tesseract.js");
        const worker = await createWorker("eng", 1, { cacheMethod: "write" });
        await worker.setParameters({
          tessedit_char_whitelist: "PRAUCC/0123456789O|\\.-",
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
          preserve_interword_spaces: "0",
        });
        if (cancelled) {
          await worker.terminate();
          return;
        }
        ocrWorker = worker;
        setNumberReaderStatus("QR and ID number reader ready");
      } catch {
        if (!cancelled) setNumberReaderStatus("Number reading unavailable — use QR or type the ID");
      }
    })();

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 24, max: 30 } } })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoRef.current;
        if (video) {
          video.srcObject = s;
          video.play().catch(() => undefined);
        }
        raf = requestAnimationFrame(tick);
      })
      .catch((e) => setCameraError((e as Error).message || "Could not access the camera"));

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      if (ocrWorker) void ocrWorker.terminate();
    };
  }, [active]);

  if (!active) return null;

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 420, margin: "0 auto", borderRadius: 12, overflow: "hidden", background: "#111827", aspectRatio: "4 / 3" }}>
      <video ref={videoRef} playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      <canvas ref={canvasRef} style={{ display: "none" }} />
      <div style={{ position: "absolute", inset: 24, border: "3px solid rgba(255,255,255,0.55)", borderRadius: 12, pointerEvents: "none" }} />
      <div role="status" aria-live="polite" style={{ position: "absolute", left: 8, right: 8, bottom: 8, margin: "auto", width: "fit-content", maxWidth: "calc(100% - 16px)", borderRadius: 999, padding: "5px 10px", background: "rgba(17,24,39,0.78)", color: "#fff", fontSize: 11, textAlign: "center" }}>
        {numberReaderStatus}
      </div>
      {cameraError && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(17,24,39,0.92)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontSize: 13, textAlign: "center" }}>
          Camera error: {cameraError}. You can still use the admission number field below.
        </div>
      )}
    </div>
  );
}
