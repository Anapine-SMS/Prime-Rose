"use client";

// In-app camera QR scanner — grabs frames from the device camera, decodes
// them client-side with jsQR, and reports each newly-seen code to the
// caller. Nothing leaves the app; there is no external scanner integration.
// A short cooldown per code prevents one steady frame from firing the same
// scan repeatedly while the badge is still in view.

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

export function QrScanner({ active, onDecode, cooldownMs = 2500 }: { active: boolean; onDecode: (text: string) => void; cooldownMs?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const cooldownRef = useRef(cooldownMs);
  cooldownRef.current = cooldownMs;
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let raf: number;
    let lastFrameAt = 0;
    let lastEnhancedAt = 0;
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
    };
  }, [active]);

  if (!active) return null;

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 420, margin: "0 auto", borderRadius: 12, overflow: "hidden", background: "#111827", aspectRatio: "4 / 3" }}>
      <video ref={videoRef} playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      <canvas ref={canvasRef} style={{ display: "none" }} />
      <div style={{ position: "absolute", inset: 24, border: "3px solid rgba(255,255,255,0.55)", borderRadius: 12, pointerEvents: "none" }} />
      {cameraError && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(17,24,39,0.92)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontSize: 13, textAlign: "center" }}>
          Camera error: {cameraError}. You can still use the admission number field below.
        </div>
      )}
    </div>
  );
}
