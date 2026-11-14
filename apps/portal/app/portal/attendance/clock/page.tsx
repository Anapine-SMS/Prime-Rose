"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader, Card, Button, Select, Field, Alert, Spinner, Badge, Icon } from "@duga/ui";
import { api } from "@/lib/client/api";

interface StaffTarget {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  teacher?: { staffNumber: string | null } | null;
  admin?: { designation: string | null } | null;
}

interface TodayRecord {
  checkInAt: string | null;
  checkInDistanceM: number | null;
  checkInWithinRadius: boolean | null;
  checkInPhotoUrl: string | null;
  checkOutAt: string | null;
  checkOutDistanceM: number | null;
  checkOutWithinRadius: boolean | null;
  checkOutPhotoUrl: string | null;
}

interface ClockStatus {
  userId: string;
  radius: number;
  schoolLat: number;
  schoolLng: number;
  today: TodayRecord | null;
}

interface Loc {
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  error: string | null;
  supported: boolean;
}

// A small square capture is plenty to verify a face is present and keeps the
// upload tiny — this is a live snapshot for admin review, not a portrait.
const CAPTURE_SIZE = 240;

export default function StaffClockPage() {
  const [targets, setTargets] = useState<StaffTarget[]>([]);
  const [targetUserId, setTargetUserId] = useState("");
  const [status, setStatus] = useState<ClockStatus | null>(null);
  const [loc, setLoc] = useState<Loc>({ lat: null, lng: null, accuracyM: null, error: null, supported: true });
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const statusRequestRef = useRef(0);
  const cameraRequestRef = useRef(0);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLoc({ lat: null, lng: null, accuracyM: null, error: "Location isn't supported by this browser. Use a phone or allow location access in your browser.", supported: false });
      return;
    }
    setLocating(true);
    setLoc({ lat: null, lng: null, accuracyM: null, error: null, supported: true });
    const onPosition = (pos: GeolocationPosition) => {
      setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy, error: null, supported: true });
      setLocating(false);
    };
    navigator.geolocation.getCurrentPosition(
      onPosition,
      (err) => {
        // A cold GPS fix often times out indoors or on older Android phones.
        // Retry with the most recent network/cached fix before giving up.
        if (err.code === err.PERMISSION_DENIED) {
          setLoc((current) => ({ ...current, error: "Location permission is blocked. Allow location access for this site, then tap Get my location again.", supported: true }));
          setLocating(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          onPosition,
          (fallbackError) => {
            setLoc((current) => ({ ...current, error: `Couldn't get your location (${fallbackError.message}). Turn on Location/GPS and tap Get my location again.`, supported: true }));
            setLocating(false);
          },
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
        );
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
    );
  }, []);

  // The camera starts live as soon as the page opens (like location) so a
  // fresh frame is always available the instant Clock In/Out is pressed —
  // there is deliberately no "upload a photo" fallback anywhere in this flow.
  const startCamera = useCallback(async () => {
    const requestId = ++cameraRequestRef.current;
    setCameraError(null);
    setCameraReady(false);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraStream(null);
    try {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access isn't supported by this browser. Use a phone or a browser with camera access.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraStream(stream);
    } catch (e) {
      if (requestId === cameraRequestRef.current) setCameraError(`Camera unavailable: ${(e as Error).message}. Allow camera access, then tap Retry camera.`);
    }
  }, []);

  // The initial API load renders a spinner before the <video> node exists.
  // Attach the already-open camera stream when the clocking panel is mounted.
  useEffect(() => {
    if (!cameraStream) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    video.srcObject = cameraStream;
    void video.play().then(() => {
      if (!cancelled) setCameraReady(true);
    }).catch((e: unknown) => {
      if (!cancelled) {
        setCameraReady(false);
        setCameraError(`Camera preview could not start: ${(e as Error).message}. Tap Retry camera.`);
      }
    });
    return () => {
      cancelled = true;
      video.pause();
      if (video.srcObject === cameraStream) video.srcObject = null;
    };
  }, [cameraStream]);

  const load = useCallback(async () => {
    const request = ++statusRequestRef.current;
    setStatus(null);
    setLoading(true);
    setError(null);
    const body = { targetUserId: targetUserId || undefined };
    try {
      const nextStatus = await api<ClockStatus>("attendance/staffStatus", { method: "POST", body, loading: false });
      if (request === statusRequestRef.current) setStatus(nextStatus);
    } catch (e) {
      if (request === statusRequestRef.current) setError((e as Error).message);
    } finally {
      if (request === statusRequestRef.current) setLoading(false);
    }
  }, [targetUserId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void api<{ items: StaffTarget[] }>("attendance/staffClockTargets", { method: "POST", loading: false })
      .then((data) => { if (!cancelled) setTargets(data.items); })
      .catch((e) => { if (!cancelled) setError("Could not load other staff: " + (e as Error).message); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    locate();
    startCamera();
    return () => {
      cameraRequestRef.current += 1;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Snaps the current live video frame — never a file picker — compresses it
  // to a small JPEG, and uploads it. Returns null (with cameraError set) if
  // the camera isn't actually live, so the caller can refuse to clock in/out.
  async function captureAndUploadPhoto(): Promise<{ url: string; key: string } | null> {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraReady || video.readyState < 2) {
      setCameraError("Camera isn't ready yet — wait a moment for the live preview, then try again.");
      return null;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    canvas.width = CAPTURE_SIZE;
    canvas.height = CAPTURE_SIZE;
    // Center-crop the video frame to a square so the capture matches the
    // preview regardless of the camera's native aspect ratio.
    const side = Math.min(video.videoWidth, video.videoHeight);
    const sx = (video.videoWidth - side) / 2;
    const sy = (video.videoHeight - side) / 2;
    ctx.drawImage(video, sx, sy, side, side, 0, 0, CAPTURE_SIZE, CAPTURE_SIZE);
    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.6));
    if (!blob) return null;
    const fd = new FormData();
    fd.append("file", blob, "clock.jpg");
    const res = await fetch("/api/upload?purpose=clock-photo", { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok || !json.ok) throw new Error(json.error || "Photo upload failed");
    return { url: json.data.url as string, key: json.data.key as string };
  }

  async function clock(kind: "in" | "out") {
    if (loc.lat === null || loc.lng === null) {
      setMessage(null);
      setError("Get your current location first (use the \"Get my location\" button).");
      return;
    }
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const photo = await captureAndUploadPhoto();
      if (!photo) {
        setError(cameraError ?? "Couldn't capture a live photo — check camera access and try again.");
        return;
      }
      const action = kind === "in" ? "staffClockIn" : "staffClockOut";
      const res = await api<{ withinRadius: boolean; distanceMeters: number; proxyByUserId: string | null }>(
        `attendance/${action}`,
        { method: "POST", body: { lat: loc.lat, lng: loc.lng, accuracyMeters: loc.accuracyM, photoUrl: photo.url, photoKey: photo.key, targetUserId: targetUserId || undefined, deviceInfo: navigator.userAgent } },
      );
      const who = targetUserId && targetUserId !== status?.userId ? " that staff member" : "";
      setMessage(`Clocked ${kind}${who} successfully (${res.distanceMeters} m from school).`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const time = (v: string | null) => (v ? new Date(v).toLocaleTimeString() : "—");

  return (
    <div>
      <PageHeader title="Staff Clock In / Out" subtitle="Geofenced staff attendance with a live photo check — clock in when you arrive, clock out when you leave." />

      {error && <Alert tone="danger">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 18 }}>
        <Card title="Clock in / out">
          <div style={{ display: "grid", gap: 14 }}>
            <Field label="Clock for">
              <Select value={targetUserId} disabled={busy} onChange={(e) => { setStatus(null); setTargetUserId(e.target.value); }}>
                <option value="">Myself</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.firstName} {t.lastName} ({t.role.toLowerCase()})
                  </option>
                ))}
              </Select>
            </Field>

            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Live camera check</div>
              <div style={{ position: "relative", width: "100%", maxWidth: 280, aspectRatio: "1 / 1", borderRadius: 12, overflow: "hidden", background: "#111", border: "1px solid var(--duga-border)" }}>
                <video ref={videoRef} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
                {!cameraReady && !cameraError && (
                  <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#fff", fontSize: 12.5 }}>Starting camera…</div>
                )}
              </div>
              <canvas ref={canvasRef} style={{ display: "none" }} />
              {cameraError && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 12.5, color: "var(--duga-danger)" }}>{cameraError}</div>
                  <Button variant="outline" size="sm" style={{ marginTop: 6 }} onClick={startCamera}>Retry camera</Button>
                </div>
              )}
              {cameraReady && (
                <div style={{ marginTop: 6, fontSize: 12, color: "var(--duga-muted)" }}>
                  A fresh photo is captured automatically the moment you clock in or out — this is never an uploaded file.
                </div>
              )}
            </div>

            <div>
              <Button variant="outline" onClick={locate} loading={locating}>
                <Icon name="attendance" size={16} /> Get my location
              </Button>
              {loc.lat !== null && loc.lng !== null && (
                <div style={{ marginTop: 8, fontSize: 12.5, color: "var(--duga-muted)" }}>
                  Current: {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}{loc.accuracyM !== null ? ` (GPS accuracy ±${Math.round(loc.accuracyM)} m)` : ""}
                </div>
              )}
              {loc.error && <div style={{ marginTop: 8, fontSize: 12.5, color: "var(--duga-danger)" }}>{loc.error}</div>}
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Button variant="accent" onClick={() => clock("in")} loading={busy} disabled={loading || !status || !cameraReady || locating || loc.lat === null}>
                <Icon name="check" size={16} /> Clock in
              </Button>
              <Button variant="danger" onClick={() => clock("out")} loading={busy} disabled={loading || !status || !cameraReady || locating || loc.lat === null}>
                <Icon name="logout" size={16} /> Clock out
              </Button>
            </div>
          </div>
        </Card>

        <Card title="Today's status">
          {loading ? <Spinner size={20} /> : !status && <Button variant="outline" onClick={load}>Retry loading status</Button>}
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>Geofence radius</span>
              <Badge tone="info">{status?.radius ?? 150} m</Badge>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>School location</span>
              <Badge tone="neutral">
                {status?.schoolLat.toFixed(4)}, {status?.schoolLng.toFixed(4)}
              </Badge>
            </div>
            <hr style={{ border: "none", borderTop: "1px solid var(--duga-border)", margin: "4px 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>Clock in</span>
              <span style={{ fontWeight: 600 }}>{time(status?.today?.checkInAt ?? null)}</span>
            </div>
            {status?.today?.checkInDistanceM != null && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12.5, color: "var(--duga-muted)" }}>Distance at check-in</span>
                <Badge tone={status.today.checkInWithinRadius ? "success" : "danger"}>{status.today.checkInDistanceM} m</Badge>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>Clock out</span>
              <span style={{ fontWeight: 600 }}>{time(status?.today?.checkOutAt ?? null)}</span>
            </div>
            {status?.today?.checkOutDistanceM != null && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12.5, color: "var(--duga-muted)" }}>Distance at check-out</span>
                <Badge tone={status.today.checkOutWithinRadius ? "success" : "danger"}>{status.today.checkOutDistanceM} m</Badge>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
