// App home URLs. We ignore localhost/127.0.0.1 overrides so a stale dev value
// left in a deployment's env vars can never leak into the production links.
// The env vars are read as literal process.env.NEXT_PUBLIC_… expressions:
// Next.js only inlines those into browser code — a dynamic process.env[key]
// is empty in the browser, which silently sent every client-side request and
// portal link to the fallback address instead.
function appUrl(raw: string | undefined, fallback: string): string {
  const clean = (u: string) => u.replace(/\/+$/, "");
  const value = raw?.trim() ?? "";
  if (!value) return clean(fallback);
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+|\/)?/i.test(value)) return clean(fallback);
  return clean(value);
}

const configuredPortalUrl = appUrl(process.env.NEXT_PUBLIC_PORTAL_URL, "https://www.portal.primeroseandunicorn.com/");
// The portal project redirects its canonical host to www. Normalize an
// existing no-www env value too, so the website button skips the redirect.
export const portalUrl = configuredPortalUrl.replace(
  /^https:\/\/(?:www\.)?portal\.primeroseandun(?:i)?corn\.com(?=\/|$)/i,
  "https://www.portal.primeroseandunicorn.com",
);
export const siteUrl = appUrl(process.env.NEXT_PUBLIC_SITE_URL, "https://primeroseandunicorn.com");

export const school = {
  name: "Prime Rose Academy and Unicorn Cosmopolitan College",
  shortName: "PRUCA",
  motto: "To raise and to nurture the prime of our generation",
  founded: 2009,
  address: "53, Road 4, Omolayo Estate, Akobo, Ibadan",
  phone: "07069676936",
  phone2: "08165703262",
  email: "primeroseandunicorn@gmail.com",
};
