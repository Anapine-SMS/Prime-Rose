"use client";

// In-app camera scanner. Printed admission-number OCR and full-frame QR
// decoding run together so either ID format can be read immediately.
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

function admissionNumberFromText(text: string) {
  const candidates = new Map<string, boolean>();
  for (const line of text.toUpperCase().split(/\r?\n/)) {
    const compact = line.replace(/[^\S\n]/g, "").replace(/[|\\.-]/g, "/");
    const pattern = /(?<prefix>PRA|PR4|UCC|VCC)\/?(?:(?<legacy>PRI|SEC|JSS|SSS|NUR|PREP)\/)?(?<year>[2Z][0OQD][0-9OQDILGSBZ]{2})(?:\/(?<serial>[0-9OQDILGSBZ]{1,12})|(?<joinedSerial>[0-9OQDILGSBZ]{4,6}))(?![0-9OQDILGSBZ])/g;
    for (const match of compact.matchAll(pattern)) {
      const { prefix, legacy, year, serial, joinedSerial } = match.groups!;
      const normalizeDigits = (part: string) => part.replace(/[OQD]/g, "0").replace(/[IL]/g, "1").replace(/G/g, "6").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
      const normalizedPrefix = prefix === "PR4" ? "PRA" : prefix === "VCC" ? "UCC" : prefix;
      const id = [normalizedPrefix, legacy, normalizeDigits(year!), normalizeDigits((serial ?? joinedSerial)!)].filter(Boolean).join("/");
      candidates.set(id, (candidates.get(id) ?? false) || match[0] === id);
    }
  }
  if (candidates.size !== 1) return null;
  const [id, exact] = [...candidates][0]!;
  return { id, exact };
}

export function QrScanner({ active, paused = false, onDecode, cooldownMs = 2500 }: { active: boolean; paused?: boolean; onDecode: (text: string) => void; cooldownMs?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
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
    let guideMisses = 0;
    let scanVersion = 0;
    let lastOcrTime = -1;
    let ocrBusy = false;
    let numberReaderReady = false;
    let numberReaderFailed = false;
    let ocrWorker: import("tesseract.js").Worker | null = null;
    let pendingText = "";
    let pendingHits = 0;
    let pendingAt = 0;
    let latchedText = "";
    let lastValidAt = 0;
    const frameCanvas = document.createElement("canvas");
    const frameContext = frameCanvas.getContext("2d", { willReadFrequently: true });
    const ocrCanvas = document.createElement("canvas");
    const ocrContext = ocrCanvas.getContext("2d", { willReadFrequently: true });

    function observe(text: string, requiredHits = 2) {
      const now = performance.now();
      if (!text) return;
      // The API owns the current scan until it returns. Ignore camera output
      // during that request so stale frames cannot consume the next-card latch.
      if (pausedRef.current) return;
      if (text === latchedText) {
        lastValidAt = now;
        pendingText = "";
        pendingHits = 0;
        return;
      }
      if (text === pendingText && now - pendingAt < 2500) pendingHits += 1;
      else {
        pendingText = text;
        pendingHits = 1;
      }
      pendingAt = now;
      if (pendingHits >= requiredHits) {
        latchedText = text;
        lastValidAt = now;
        scanVersion += 1;
        pendingText = "";
        pendingHits = 0;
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
        const worker = ocrWorker;
        const guide = guideRef.current;
        if (worker && guide && !pausedRef.current && !ocrBusy && ocrContext && video.currentTime !== lastOcrTime) {
          ocrBusy = true;
          lastOcrTime = video.currentTime;
          const version = scanVersion;
          const width = video.videoWidth;
          const height = video.videoHeight;
          const preview = video.getBoundingClientRect();
          const box = guide.getBoundingClientRect();
          const coverScale = Math.max(preview.width / width, preview.height / height);
          const cropLeft = (width * coverScale - preview.width) / 2;
          const cropTop = (height * coverScale - preview.height) / 2;
          const fullFrame = guideMisses >= 4 && pendingHits === 0;
          const left = Math.max(0, (box.left - preview.left + cropLeft - 8) / coverScale);
          const top = Math.max(0, (box.top - preview.top + cropTop - 4) / coverScale);
          const sw = fullFrame ? width : Math.min(width - left, (box.width + 16) / coverScale);
          const sh = fullFrame ? height : Math.min(height - top, (box.height + 8) / coverScale);
          const outputScale = fullFrame ? Math.min(1, 960 / Math.max(sw, sh)) : Math.min(2, 760 / sw);
          ocrCanvas.width = Math.max(1, Math.round(sw * outputScale));
          ocrCanvas.height = Math.max(1, Math.round(sh * outputScale));
          // Crop directly from the camera's native pixels. Downsampling the
          // whole image first loses detail on small, lightly printed numbers.
          ocrContext.drawImage(video, fullFrame ? 0 : left, fullFrame ? 0 : top, sw, sh, 0, 0, ocrCanvas.width, ocrCanvas.height);
          const pixels = ocrContext.getImageData(0, 0, ocrCanvas.width, ocrCanvas.height);
          const histogram = new Uint32Array(256);
          for (let i = 0; i < pixels.data.length; i += 4) {
            const gray = (77 * pixels.data[i]! + 150 * pixels.data[i + 1]! + 29 * pixels.data[i + 2]!) >> 8;
            pixels.data[i] = gray;
            histogram[gray] = histogram[gray]! + 1;
          }
          // Ignore isolated dark/light pixels when stretching the contrast.
          const tail = pixels.data.length / 400;
          let dark = 0, light = 255, darkCount = 0, lightCount = 0;
          while (dark < 255 && (darkCount += histogram[dark]!) < tail) dark += 1;
          while (light > 0 && (lightCount += histogram[light]!) < tail) light -= 1;
          const gain = Math.min(3, 255 / Math.max(1, light - dark));
          for (let i = 0; i < pixels.data.length; i += 4) {
            const contrast = (pixels.data[i]! - (dark + light) / 2) * gain + 128;
            pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = contrast;
          }
          ocrContext.putImageData(pixels, 0, 0);
          const mode = (fullFrame ? "11" : "7") as import("tesseract.js").PSM;
          // The worker accepts Tesseract parameters alongside recognition options.
          const options = { tessedit_pageseg_mode: mode } as Partial<import("tesseract.js").RecognizeOptions>;
          void worker.recognize(ocrCanvas, options, { text: true }).then(({ data }) => {
            if (cancelled || pausedRef.current || scanVersion !== version) return;
            const candidate = admissionNumberFromText(data.text);
            if (candidate && data.confidence >= 40) {
              guideMisses = 0;
              observe(candidate.id, !fullFrame && candidate.exact && data.confidence >= 82 ? 1 : 2);
            } else {
              if (pendingHits && performance.now() - pendingAt >= 2500) pendingHits = 0;
              guideMisses = fullFrame ? 0 : guideMisses + 1;
              setReaderStatus("Hold the admission number inside the white guide");
            }
          }).catch(() => {
            if (!cancelled) setReaderStatus("Number reader could not read this frame");
          }).finally(() => {
            ocrBusy = false;
          });
        }
        // Scan QR on the entire camera image immediately and independently of
        // OCR readiness. This keeps QR recognition responsive and preserves
        // codes placed anywhere in view; the guide is only a visual aid.
        if (!pausedRef.current && !qrBusy && now - lastQrAt >= 400) {
          lastQrAt = now;
          qrBusy = true;
          const version = scanVersion;
          const scale = Math.min(1, 1280 / video.videoWidth);
          const width = Math.round(video.videoWidth * scale);
          const height = Math.round(video.videoHeight * scale);
          if (frameCanvas.width !== width || frameCanvas.height !== height) {
            frameCanvas.width = width;
            frameCanvas.height = height;
          }
          frameContext.drawImage(video, 0, 0, width, height);
          const frame = frameContext.getImageData(0, 0, width, height);
          // Yield briefly so OCR and painting do not get stuck behind repeated
          // synchronous QR passes on high-resolution mobile camera frames.
          window.setTimeout(() => {
            try {
              const code = jsQR(frame.data, width, height, { inversionAttempts: "dontInvert" });
              if (!cancelled && scanVersion === version && code?.data) observe(code.data);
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

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser.");
      return () => { cancelled = true; if (ocrWorker) void ocrWorker.terminate(); };
    }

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
        const capabilities = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { zoom?: number | { min: number; max: number; step: number }; focusMode?: string[] };
        if (capabilities.zoom && typeof capabilities.zoom === "object") {
          const range = capabilities.zoom;
          setZoomRange({ min: range.min, max: range.max, step: range.step || 0.1 });
          const initialZoom = Math.min(range.max, Math.max(range.min, (track.getSettings() as MediaTrackSettings & { zoom?: number }).zoom ?? 1));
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
        <div ref={guideRef} aria-hidden="true" style={{ position: "absolute", left: "23%", top: "51%", width: "54%", height: "12%", border: "2px solid rgba(255,255,255,0.96)", borderRadius: 6, boxSizing: "border-box", pointerEvents: "none", boxShadow: "0 0 0 1px rgba(17,24,39,0.35)" }} />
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
