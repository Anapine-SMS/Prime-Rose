import { api } from "./api";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

// True once the portal is running as an installed app rather than a plain
// browser tab — the only context browsers reliably deliver push to
// (Safari/iOS in particular ignores web push entirely from a regular tab).
// The manifest declares display:"standalone", but a browser is free to
// actually render an installed PWA as "minimal-ui" or "fullscreen" instead
// (some Android launchers/WebViews do) — checking only "standalone" left
// those installs stuck forever thinking Step 1 was never done, since none
// of the exit conditions below would ever become true. Any non-"browser"
// display mode means it's genuinely installed.
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (!window.matchMedia) return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches
  );
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent;
  // Android tablets and desktop-mode browsers can report a generic Android
  // or "Mobile" user agent on laptops/large screens. Only require installation
  // for phone-class browsers, plus iPads (including iPadOS desktop mode).
  if (/iphone|ipod|windows phone|iemobile/i.test(userAgent)) return true;
  if (/ipad/i.test(userAgent)) return true;
  if (/android/i.test(userAgent)) return /\bmobile\b/i.test(userAgent);
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function pushConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && vapidKey);
}

// Belt-and-suspenders alongside the live Notification.permission read: on
// some Android WebAPK launches that read has come back stale/"default"
// immediately after the OS dialog was genuinely accepted, which sent the
// install gate right back to "Step 2" on the very next open despite the
// user having already granted it. This flag records a confirmed grant so
// the gate can trust it over a transient misread. It never overrides an
// explicit "denied" — a real revoke (checked live) still re-shows the gate.
const GRANTED_FLAG_KEY = "duga:push:granted";

export function markPushGranted(): void {
  try {
    localStorage.setItem(GRANTED_FLAG_KEY, "1");
  } catch {
    // Storage unavailable (private browsing, quota) — nothing to persist.
  }
}

export function wasPushGranted(): boolean {
  try {
    return localStorage.getItem(GRANTED_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

type MessagingSdk = typeof import("firebase/messaging");

interface Loaded {
  messaging: import("firebase/messaging").Messaging;
  registration: ServiceWorkerRegistration;
  sdk: MessagingSdk;
}

let loaderPromise: Promise<Loaded | null> | null = null;

// Downloads the Firebase SDK chunk and registers the service worker ahead of
// time, cached so it only ever happens once. Call this as early as possible
// (as soon as the install gate is showing, well before "Turn on alerts" is
// actually tapped) so that button only has to wait on the permission prompt
// + token exchange, not a cold network fetch of the SDK on top of it.
function loadMessaging(): Promise<Loaded | null> {
  if (!loaderPromise) {
    const pending = (async () => {
      if (!pushConfigured() || typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
      const [{ initializeApp, getApps }, sdk, registration] = await Promise.all([
        import("firebase/app"),
        import("firebase/messaging"),
        navigator.serviceWorker.register("/firebase-messaging-sw.js"),
      ]);
      const app = getApps()[0] ?? initializeApp(firebaseConfig);
      return { messaging: sdk.getMessaging(app), registration, sdk };
    })();
    loaderPromise = pending;
    // A transient chunk/SW/network failure should not poison this app session.
    void pending.catch(() => {
      if (loaderPromise === pending) loaderPromise = null;
    });
  }
  return loaderPromise;
}

// Fire-and-forget — call as soon as it's known push will likely be needed
// (the install gate mounting) so loadMessaging()'s work is already done, or
// well underway, by the time the user actually taps "Turn on alerts".
export function preloadMessaging(): void {
  void loadMessaging();
}

let tokenRegistration: Promise<boolean> | null = null;

async function registerCurrentDevice(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted" || !pushConfigured()) return false;
  if (!tokenRegistration) {
    const pending = (async () => {
      const loaded = await loadMessaging();
      if (!loaded) return false;
      const token = await loaded.sdk.getToken(loaded.messaging, { vapidKey, serviceWorkerRegistration: loaded.registration });
      if (!token) return false;
      await api("push/register", { method: "POST", body: { token, userAgent: navigator.userAgent }, loading: false });
      markPushGranted();
      return true;
    })();
    tokenRegistration = pending;
    void pending.finally(() => {
      if (tokenRegistration === pending) tokenRegistration = null;
    }).catch(() => undefined);
  }
  try {
    return await tokenRegistration;
  } catch (error) {
    console.error("push registration failed:", error);
    return false;
  }
}

// Refresh on foreground/resume so Android token rotations and temporary
// registration failures are repaired without making the parent reinstall.
export async function refreshPushRegistration(): Promise<boolean> {
  return registerCurrentDevice();
}

// Requests notification permission (if not already decided), then reuses
// the preloaded SDK/service worker to fetch a device token and hand it to
// the backend. Returns "granted" | "denied" | "unsupported".
export async function requestPermissionAndRegister(): Promise<"granted" | "denied" | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    return "unsupported";
  }
  if (!pushConfigured()) return "unsupported";

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  return await registerCurrentDevice() ? "granted" : "denied";
}

// FCM only routes a push through the service worker's background handler
// when the app/tab is NOT focused — a message that arrives while the portal
// is actively open and in the foreground is delivered straight to the page
// instead, and nothing shows it unless something here listens for it. Call
// once permission is already granted, e.g. right after the install gate
// finishes — matches the same title/body/link shape and icon the background
// handler in firebase-messaging-sw.js uses, so a clock-in alert looks and
// behaves the same regardless of whether the app happened to be open.
export async function startForegroundPushListener(): Promise<void> {
  const loaded = await loadMessaging();
  if (!loaded || Notification.permission !== "granted") return;
  loaded.sdk.onMessage(loaded.messaging, (payload) => {
    // Data-only message (see push.ts server-side) — title/body/link all
    // live under data, not the (unused) notification field.
    const data = payload.data as Record<string, string> | undefined;
    const title = data?.title || "PRA Portal";
    const body = data?.body || "";
    const link = data?.link || "/portal";
    // vibrate on the Notification options only takes effect on platforms
    // that support it (mainly Android Chrome); navigator.vibrate() is the
    // direct fallback, and only works because the tab is in the foreground
    // here (background tabs can't trigger it).
    // Mobile browsers generally require notifications to be displayed by a
    // service worker; `new Notification()` can throw on Android/iOS PWAs.
    // Use the same path as background delivery so Android applies its normal
    // notification sound and vibration settings consistently.
    void loaded.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      silent: false,
      vibrate: [200, 100, 200],
      data: { link },
    } as NotificationOptions).catch((error) => {
      console.error("foreground notification display failed:", error);
    });
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      // Vibration API not available — nothing to do.
    }
  });
}
