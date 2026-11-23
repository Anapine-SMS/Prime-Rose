// Shared environment access with sane defaults for development.

export function env(key: string, fallback?: string): string | undefined {
  const value = process.env[key];
  if (value === undefined || value === "") return fallback;
  return value;
}

export const envInt = (key: string, fallback: number): number => {
  const raw = env(key);
  if (!raw) return fallback;
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

export const envFloat = (key: string, fallback: number): number => {
  const raw = env(key);
  if (!raw) return fallback;
  const parsed = parseFloat(raw);
  return Number.isNaN(parsed) ? fallback : parsed;
};

export const envBool = (key: string, fallback = false): boolean => {
  const raw = env(key);
  if (!raw) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
};

// App home URLs. We ignore localhost/127.0.0.1 overrides so a stale dev value
// left in a deployment's env vars can never leak into the production links.
// Callers pass the literal process.env.NEXT_PUBLIC_… value so Next.js can
// inline it into browser bundles (a dynamic process.env[key] is empty there).
function appUrl(raw: string | undefined, fallback: string): string {
  const value = raw?.trim() ?? "";
  if (!value) return fallback;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+|\/)?/i.test(value)) return fallback;
  return value;
}

export const schoolConfig = {
  get name() {
    return env("NEXT_PUBLIC_SCHOOL_NAME", "Prime Rose Academy and Unicorn Cosmopolitan College");
  },
  get shortName() {
    return env("NEXT_PUBLIC_SCHOOL_SHORT_NAME", "PRUCA");
  },
  get phone() {
    return env("NEXT_PUBLIC_SCHOOL_PHONE", "");
  },
  get phone2() {
    return env("NEXT_PUBLIC_SCHOOL_PHONE_2", "");
  },
  get email() {
    return env("NEXT_PUBLIC_SCHOOL_EMAIL", "");
  },
  get address() {
    return env("NEXT_PUBLIC_SCHOOL_ADDRESS", "53, Road 4, Omolayo Estate, Akobo, Ibadan");
  },
  get lat() {
    return envFloat("NEXT_PUBLIC_SCHOOL_LAT", envFloat("SCHOOL_GPS_LAT", 7.427));
  },
  get lng() {
    return envFloat("NEXT_PUBLIC_SCHOOL_LNG", envFloat("SCHOOL_GPS_LNG", 3.947));
  },
  get attendanceRadiusMeters() {
    return envInt("ATTENDANCE_RADIUS_METERS", 30);
  },
  get portalUrl() {
    return appUrl(process.env.NEXT_PUBLIC_PORTAL_URL, "https://portal.primeroseandunicorn.com");
  },
  get siteUrl() {
    return appUrl(process.env.NEXT_PUBLIC_SITE_URL, "https://primeroseandunicorn.com");
  },
};
