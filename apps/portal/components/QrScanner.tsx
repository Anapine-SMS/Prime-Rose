"use client";

// In-app camera scanner. Printed admission-number OCR and full-frame QR
// decoding run together so either ID format can be read immediately.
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

export function QrScanner({ active, paused = false, onDecode, cooldownMs = 2500 }: { active: boolean; paused?: boolean; onDecode: (text: string) => void; cooldownMs?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const cooldownRef = useRef(cooldownMs);
  cooldownRef.current = cooldownMs;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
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
    let qrBusy = false;
    let ocrMisses = 0;
    let ocrBusy = false;
    let numberReaderReady = false;
    let numberReaderFailed = false;
    let ocrWorker: import("tesseract.js").Worker | null = null;
    let pendingText = "";
    let pendingHits = 0;
    let latchedText = "";
    let lastValidAt = 0;
    const frameCanvas = document.createElement("canvas");
    const frameContext = frameCanvas.getContext("2d", { willReadFrequently: true });
    const ocrCanvas = document.createElement("canvas");
    const ocrContext = ocrCanvas.getContext("2d", { willReadFrequently: true });

    function observe(text: string, requiredHits = 2) {
      const now = Date.now();
      if (!text) return;
      // The API owns the current scan until it returns. Ignore camera output
      // during that request so stale frames cannot consume the next-card latch.
      if (pausedRef.current) return;
      if (latchedText) {
        if (text === latchedText) {
          lastValidAt = now;
          pendingText = "";
          pendingHits = 0;
          return;
        }
        // A different card can replace the previous one without the camera
        // ever seeing an empty frame. Require two matching reads of the new
        // ID, then re-arm immediately instead of waiting for a timeout.
        if (text === pendingText) pendingHits += 1;
        else { pendingText = text; pendingHits = 1; }
        if (pendingHits < 2) return;
        latchedText = "";
      }
      if (text === pendingText) pendingHits += 1;
      else {
        pendingText = text;
        pendingHits = 1;
      }
      // Require two matching reads before submitting. This filters transient
      // OCR/QR hits from an adjacent card or a single blurry frame.
      if (pendingHits >= requiredHits) {
        latchedText = text;
        lastValidAt = now;
        setReaderStatus("ID found — recording attendance…");
        onDecodeRef.current(text);
      }
    }

    function tick(now: number) {
      const video = videoRef.current;
      if (now - lastFrameAt >= 100 && video && frameContext && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
        lastFrameAt = now;
        if (latchedText && now - lastValidAt > Math.max(500, Math.min(cooldownRef.current, 1500))) {
          latchedText = "";
          pendingText = "";
          pendingHits = 0;
          setReaderStatus("Ready — place the next ID in the guide");
        }
        // Keep pixel work bounded on high-resolution phones while retaining
        // enough detail for small printed QR modules.
        const scale = Math.min(1, 1280 / video.videoWidth);
        const width = Math.round(video.videoWidth * scale);
        const height = Math.round(video.videoHeight * scale);
        if (frameCanvas.width !== width || frameCanvas.height !== height) {
          frameCanvas.width = width;
          frameCanvas.height = height;
        }
        frameContext.drawImage(video, 0, 0, width, height);
        // The printed admission number is a single horizontal line between
        // the student's name and QR code. Reading the whole card with sparse
        // text detection is slow and lets the name/photo compete with the ID.
        // Recognition covers the full image; the on-screen guide only helps
        // position the card and does not limit where its number can be read.
        if (ocrWorker && !ocrBusy && ocrContext) {
          ocrBusy = true;
          // First OCR only the framed ID band for a fast, clean read. If it
          // misses, search the full frame so cards outside the guide remain
          // supported. QR decoding below always uses the unmodified full frame.
          const isId = (text: string) => admissionNumberFromText(text);
          const runOcr = async (sx: number, sy: number, sw: number, sh: number, maxWidth: number, pageMode: import("tesseract.js").PSM) => {
            await ocrWorker!.setParameters({ tessedit_pageseg_mode: pageMode });
            const scale = Math.min(1, maxWidth / sw, 1280 / sh);
            const outWidth = Math.max(1, Math.round(sw * scale));
            const outHeight = Math.max(1, Math.round(sh * scale));
            ocrCanvas.width = outWidth;
            ocrCanvas.height = outHeight;
            ocrContext.imageSmoothingEnabled = true;
            ocrContext.imageSmoothingQuality = "high";
            ocrContext.drawImage(frameCanvas, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
            const pixels = ocrContext.getImageData(0, 0, outWidth, outHeight);
            for (let i = 0; i < pixels.data.length; i += 4) {
              const gray = Math.round(0.299 * pixels.data[i]! + 0.587 * pixels.data[i + 1]! + 0.114 * pixels.data[i + 2]!);
              const contrast = Math.max(0, Math.min(255, Math.round((gray - 128) * 1.7 + 128)));
              pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = contrast;
            }
            ocrContext.putImageData(pixels, 0, 0);
            return ocrWorker!.recognize(ocrCanvas, {}, { text: true });
          };
          setReaderStatus("Reading admission number…");
          const bandX = Math.floor(width * 0.1);
          const bandY = Math.floor(height * 0.4);
          const bandWidth = Math.max(1, Math.floor(width * 0.8));
          const bandHeight = Math.max(1, Math.floor(height * 0.3));
          void runOcr(bandX, bandY, bandWidth, bandHeight, 1280, "7" as import("tesseract.js").PSM).then(async (first) => {
            if (isId(first.data.text)) return first;
            return runOcr(0, 0, width, height, 1280, "11" as import("tesseract.js").PSM);
          }).then(({ data }) => {
            if (!cancelled) {
              const admissionNumber = admissionNumberFromText(data.text);
              if (admissionNumber && data.confidence >= 25) {
                ocrMisses = 0;
                // A very clear ID is enough on one pass. Fuzzier captures need
                // a second matching frame to guard against OCR cross-reads.
                observe(admissionNumber, data.confidence >= 82 ? 1 : 2);
              } else {
                ocrMisses += 1;
                if (admissionNumber) {
                  pendingText = "";
                  pendingHits = 0;
                }
                setReaderStatus(ocrMisses >= 2 ? "ID not clear — checking QR backup…" : "ID not read yet — hold the card in the guide…");
              }
            }
          }).catch(() => {
            ocrMisses += 1;
            if (!cancelled) setReaderStatus(ocrMisses >= 2 ? "ID not clear — checking QR backup…" : "ID not read yet — hold the card in the guide…");
          }).finally(() => {
            ocrBusy = false;
          });
        }
        // Scan QR on the entire camera image immediately and independently of
        // OCR readiness. This keeps QR recognition responsive and preserves
        // codes placed anywhere in view; the guide is only a visual aid.
        if (!qrBusy && now - lastQrAt >= 400) {
          lastQrAt = now;
          qrBusy = true;
          const frame = frameContext.getImageData(0, 0, width, height);
          // Yield briefly so OCR and painting do not get stuck behind repeated
          // synchronous QR passes on high-resolution mobile camera frames.
          window.setTimeout(() => {
            try {
              const code = jsQR(frame.data, width, height, { inversionAttempts: "dontInvert" });
              if (!cancelled && code?.data) observe(code.data);
            } finally {
              qrBusy = false;
            }
          }, 0);
        }
      }
      raf = requestAnimationFrame(tick);
    }

    setCameraError(null);
    setReaderStatus("Starting camera and ID reader…");
    setZoom(1);

    // Warm the local OCR worker while the camera starts. A focused, single-line
    // pass avoids a network/AI round trip and should return much faster than
    // asking a cloud model to inspect every camera frame.
    void (async () => {
      try {
        const { createWorker, PSM } = await import("tesseract.js");
        const worker = await createWorker("eng", 1, { cacheMethod: "write" });
        await worker.setParameters({
          tessedit_char_whitelist: "PRAUCCV/0123456789OQDILGSBZ|\\.-",
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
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
          setReaderStatus("Ready — show the card anywhere in the camera view");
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
        try {
          await video.play();
        } catch (error) {
          if (!cancelled) setCameraError(`Camera preview did not start: ${(error as Error).message}`);
          return;
        }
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
  }, [active, cameraAttempt]);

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
        <div aria-hidden="true" style={{ position: "absolute", left: "23%", top: "51%", width: "54%", height: "12%", border: "2px solid rgba(255,255,255,0.96)", borderRadius: 6, boxSizing: "border-box", pointerEvents: "none", boxShadow: "0 0 0 1px rgba(17,24,39,0.35)" }} />
        <div aria-hidden="true" style={{ position: "absolute", left: "23%", top: "47%", borderRadius: 999, padding: "3px 7px", background: "rgba(17,24,39,0.78)", color: "#fff", fontSize: 9, fontWeight: 700, letterSpacing: 0.4, pointerEvents: "none" }}>ID NUMBER</div>
        <div role="status" aria-live="polite" style={{ position: "absolute", left: 8, bottom: 8, margin: 0, width: "fit-content", maxWidth: "calc(100% - 16px)", borderRadius: 999, padding: "6px 10px", background: "rgba(17,24,39,0.82)", color: "#fff", fontSize: 11, textAlign: "center" }}>
          {readerStatus}
        </div>
        {cameraError && <div style={{ position: "absolute", inset: 0, background: "rgba(17,24,39,0.92)", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: 16, fontSize: 13, textAlign: "center" }}><span>Camera error: {cameraError}. You can still use the admission number field below.</span><button type="button" onClick={() => setCameraAttempt((attempt) => attempt + 1)} style={{ border: "1px solid rgba(255,255,255,.8)", background: "transparent", color: "#fff", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}>Retry camera</button></div>}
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
