"use client";

// In-app camera scanner. Printed admission-number OCR is the fast primary
// path; QR decoding remains as a fallback when the number cannot be read.
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

function admissionNumberFromText(text: string): string | null {
  const compact = text.toUpperCase().replace(/\s+/g, "").replace(/[|\\]/g, "/").replace(/[.-]/g, "/").replace(/PR4/g, "PRA").replace(/VCC/g, "UCC");
  // OCR commonly confuses O/Q/D with zero and I/L with one on small prints.
  const candidate = compact.match(/(?:PRA|UCC)\/?20[0-9OQDILGSBZ]{2}\/?[0-9OQDILGSBZ]{4}(?![0-9OQDILGSBZ])/)?.[0];
  if (!candidate) return null;
  const normalized = candidate.replace(/[OQD]/g, "0").replace(/[IL|]/g, "1").replace(/G/g, "6").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
  const parts = normalized.match(/^(PRA|UCC)\/?(20\d{2})\/?(\d{4})$/);
  return parts ? `${parts[1]}/${parts[2]}/${parts[3]}` : null;
}

export function QrScanner({ active, onDecode, cooldownMs = 2500 }: { active: boolean; onDecode: (text: string) => void; cooldownMs?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const cooldownRef = useRef(cooldownMs);
  cooldownRef.current = cooldownMs;
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [readerStatus, setReaderStatus] = useState("Starting camera and ID reader…");
  const [zoom, setZoom] = useState(1);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const zoomTrackRef = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let lastFrameAt = 0;
    let lastQrAt = 0;
    let ocrMisses = 0;
    let ocrBusy = false;
    let numberReaderReady = false;
    let numberReaderFailed = false;
    let ocrWorker: import("tesseract.js").Worker | null = null;
    const lastSeen = { text: "", at: 0 };
    const frameCanvas = document.createElement("canvas");
    const frameContext = frameCanvas.getContext("2d", { willReadFrequently: true });
    const ocrCanvas = document.createElement("canvas");
    const ocrContext = ocrCanvas.getContext("2d", { willReadFrequently: true });

    function deliver(text: string) {
      const now = Date.now();
      if (text && (text !== lastSeen.text || now - lastSeen.at > cooldownRef.current)) {
        lastSeen.text = text;
        lastSeen.at = now;
        onDecodeRef.current(text);
      }
    }

    function tick(now: number) {
      const video = videoRef.current;
      if (now - lastFrameAt >= 100 && video && frameContext && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
        lastFrameAt = now;
        // Keep pixel work bounded on high-resolution phones while retaining
        // enough detail for small printed QR modules.
        const scale = Math.min(1, 960 / video.videoWidth);
        const width = Math.round(video.videoWidth * scale);
        const height = Math.round(video.videoHeight * scale);
        if (frameCanvas.width !== width || frameCanvas.height !== height) {
          frameCanvas.width = width;
          frameCanvas.height = height;
        }
        frameContext.drawImage(video, 0, 0, width, height);
        // OCR reads the printed ID first. Put several likely ID-line heights
        // into one image and recognize them in one pass, rather than making
        // staff wait through separate OCR attempts while moving the card.
        if (ocrWorker && !ocrBusy && ocrContext) {
          ocrBusy = true;
          const side = Math.floor(Math.min(width, height) * 0.76);
          const sx = Math.floor((width - side) / 2);
          const sy = Math.floor((height - side) / 2);
          const outWidth = 720;
          const stripHeight = 190;
          const stripGap = 12;
          const bandHeight = Math.floor(side * 0.28);
          const bandCenters = [0.18, 0.52, 0.84];
          const outHeight = stripHeight * bandCenters.length + stripGap * (bandCenters.length - 1);
          ocrCanvas.width = outWidth;
          ocrCanvas.height = outHeight;
          ocrContext.fillStyle = "#fff";
          ocrContext.fillRect(0, 0, outWidth, outHeight);
          ocrContext.imageSmoothingEnabled = true;
          ocrContext.imageSmoothingQuality = "high";
          bandCenters.forEach((center, index) => {
            const bandY = Math.max(0, Math.min(side - bandHeight, Math.floor(side * center - bandHeight / 2)));
            ocrContext.drawImage(frameCanvas, sx, sy + bandY, side, bandHeight, 0, index * (stripHeight + stripGap), outWidth, stripHeight);
          });
          const pixels = ocrContext.getImageData(0, 0, outWidth, outHeight);
          for (let i = 0; i < pixels.data.length; i += 4) {
            const gray = Math.round(0.299 * pixels.data[i]! + 0.587 * pixels.data[i + 1]! + 0.114 * pixels.data[i + 2]!);
            const contrast = Math.max(0, Math.min(255, Math.round((gray - 128) * 1.7 + 128)));
            pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = contrast;
          }
          ocrContext.putImageData(pixels, 0, 0);
          setReaderStatus("Reading printed ID…");
          void ocrWorker.recognize(ocrCanvas).then(({ data }) => {
            if (!cancelled) {
              const admissionNumber = admissionNumberFromText(data.text);
              if (admissionNumber) {
                ocrMisses = 0;
                deliver(admissionNumber);
                setReaderStatus("ID found — recording attendance…");
              } else {
                ocrMisses += 1;
                setReaderStatus(ocrMisses >= 2 ? "ID not clear — checking QR backup…" : "ID not read yet — scanning again…");
              }
            }
          }).catch(() => {
            ocrMisses += 1;
            if (!cancelled) setReaderStatus(ocrMisses >= 2 ? "ID not clear — checking QR backup…" : "ID not read yet — scanning again…");
          }).finally(() => {
            ocrBusy = false;
          });
        }
        // Give the printed number first chance. Fall back to the QR after the
        // number reader has checked more than one likely text position.
        const qrFallbackReady = !ocrWorker || ocrMisses >= 2;
        if (qrFallbackReady && now - lastQrAt >= 500) {
          lastQrAt = now;
          const frame = frameContext.getImageData(0, 0, width, height);
          const code = jsQR(frame.data, width, height, { inversionAttempts: "dontInvert" });
          if (code?.data) deliver(code.data);
        }
      }
      raf = requestAnimationFrame(tick);
    }

    setCameraError(null);
    setReaderStatus("Starting camera and ID reader…");
    setZoom(1);

    // Start OCR in parallel with camera startup so it is ready before the ID
    // card enters the frame. Restricting characters/pagesegmentation helps.
    void (async () => {
      try {
        const { createWorker, PSM } = await import("tesseract.js");
        const worker = await createWorker("eng", 1, { cacheMethod: "write" });
        await worker.setParameters({
          tessedit_char_whitelist: "PRAUCCV/0123456789OQDILGSBZ|\\.-",
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          load_system_dawg: "0",
          load_freq_dawg: "0",
          load_unambig_dawg: "0",
          load_punc_dawg: "0",
          load_number_dawg: "0",
          load_bigram_dawg: "0",
          preserve_interword_spaces: "0",
        });
        if (cancelled) await worker.terminate();
        else {
          ocrWorker = worker;
          numberReaderReady = true;
          setReaderStatus("Ready — center the QR or printed PRA/UCC ID");
        }
      } catch {
        numberReaderFailed = true;
        if (!cancelled) setReaderStatus("QR reader ready — ID number reading unavailable");
      }
    })();

    navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30, max: 30 },
      },
    }).then(async (media) => {
      if (cancelled) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      const track = media.getVideoTracks()[0];
      zoomTrackRef.current = track ?? null;
      if (track) {
        const capabilities = track.getCapabilities() as MediaTrackCapabilities & { zoom?: number | { min: number; max: number; step: number }; focusMode?: string[] };
        if (capabilities.zoom && typeof capabilities.zoom === "object") {
          const range = capabilities.zoom;
          setZoomRange({ min: range.min, max: range.max, step: range.step || 0.1 });
          const initialZoom = Math.min(range.max, Math.max(range.min, 2));
          setZoom(initialZoom);
          void track.applyConstraints({ advanced: [{ zoom: initialZoom } as MediaTrackConstraintSet] }).catch(() => undefined);
        } else setZoomRange(null);
        if (capabilities.focusMode?.includes("continuous")) {
          void track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        }
      }
      const video = videoRef.current;
      if (video) {
        video.srcObject = media;
        await video.play().catch(() => undefined);
      }
      if (!numberReaderReady && !numberReaderFailed) setReaderStatus("Camera ready — preparing the printed ID reader…");
      raf = requestAnimationFrame(tick);
    }).catch((error: unknown) => {
      setCameraError(error instanceof Error ? error.message : "Could not access the camera");
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      zoomTrackRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (ocrWorker) void ocrWorker.terminate();
    };
  }, [active]);

  async function updateZoom(value: number) {
    setZoom(value);
    const track = zoomTrackRef.current;
    if (track) await track.applyConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] }).catch(() => undefined);
  }

  if (!active) return null;

  return (
    <div style={{ width: "100%", maxWidth: 420, margin: "0 auto" }}>
      <div style={{ position: "relative", width: "100%", borderRadius: 12, overflow: "hidden", background: "#111827", aspectRatio: "4 / 3" }}>
        <video ref={videoRef} playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        <div aria-hidden="true" style={{ position: "absolute", inset: 24, border: "3px solid rgba(255,255,255,0.68)", borderRadius: 12, pointerEvents: "none", boxShadow: "0 0 0 999px rgba(0,0,0,0.12)" }} />
        <div role="status" aria-live="polite" style={{ position: "absolute", left: 8, right: 8, bottom: 8, margin: "auto", width: "fit-content", maxWidth: "calc(100% - 16px)", borderRadius: 999, padding: "6px 10px", background: "rgba(17,24,39,0.82)", color: "#fff", fontSize: 11, textAlign: "center" }}>
          {readerStatus}
        </div>
        {cameraError && <div style={{ position: "absolute", inset: 0, background: "rgba(17,24,39,0.92)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontSize: 13, textAlign: "center" }}>Camera error: {cameraError}. You can still use the admission number field below.</div>}
      </div>
      {zoomRange && (
        <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, fontSize: 12.5, color: "var(--duga-muted)" }}>
          <span>Zoom</span>
          <input aria-label="Camera zoom" type="range" min={zoomRange.min} max={zoomRange.max} step={zoomRange.step} value={zoom} onChange={(event) => void updateZoom(Number(event.target.value))} style={{ flex: 1, accentColor: "var(--duga-primary)" }} />
          <span>{zoom.toFixed(1)}×</span>
        </label>
      )}
    </div>
  );
}
