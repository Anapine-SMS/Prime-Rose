"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postForm } from "@/lib/client/api";
import { ArrowRight } from "@/components/icons";
import { PasswordInput } from "@/components/PasswordInput";
import ScallopDefs from "@/components/ScallopDefs";
import LoginCarousel from "@/components/LoginCarousel";

export interface RoleLoginConfig {
  /** Auth role sent to the API */
  role: "STUDENT" | "PARENT" | "TEACHER";
  /** Section for students (primary / secondary) */
  section?: "PRIMARY" | "SECONDARY";
  /** Carousel set to show (strictly matches this role) — kept for prop
   * compatibility with the login routes; no longer rendered. */
  carouselType: "PRIMARY" | "SECONDARY" | "PARENT" | "TEACHER";
  /** Card heading */
  title: string;
  /** Breadcrumb-ish label on top of the panel */
  tag: string;
  /** Headline on the hero band */
  kicker: string;
}

const DEFAULTS: RoleLoginConfig = {
  role: "STUDENT",
  section: "PRIMARY",
  carouselType: "PRIMARY",
  title: "Student Portal",
  tag: "Student · Primary",
  kicker: "Primary Portal",
};

export default function RoleLogin({ config = DEFAULTS }: { config?: Partial<RoleLoginConfig> }) {
  const cfg: RoleLoginConfig = { ...DEFAULTS, ...config };
  // A parent/teacher login isn't tied to one section, so it defaults to
  // Prime Rose — only the two student logins know their section for sure.
  const brand = cfg.section === "SECONDARY" ? "secondary" : "primary";
  const schoolName = brand === "secondary" ? "Unicorn Cosmopolitan College" : "Prime Rose Academy";
  const logo = brand === "secondary" ? "/images/logo-unicorn.png" : "/images/logo-prime-rose.png";

  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    let res;
    try {
      res = await postForm("/api/auth/login", { email: identifier, identifier, password, portal: "family", role: cfg.role });
    } catch (e) {
      setError((e as Error).message || "Could not connect. Please try again.");
      setLoading(false);
      return;
    }
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "Login failed");
      return;
    }
    if (res.user?.mustChangePassword) {
      router.push("/portal/set-password");
      router.refresh();
      return;
    }
    const home = res.user?.role === "PARENT" ? "/portal/parent" : res.user?.role === "STUDENT" ? "/portal/student" : "/portal/dashboard";
    router.push(home);
    router.refresh();
  }

  return (
    <div className="login-page" data-brand={brand}>
      <ScallopDefs />

      <section className="login-hero-band">
        <div className="login-hero-band__pattern" aria-hidden="true" />

        <span className="login-hero-band__corner-badge">{schoolName.split(" ")[0]} Portal</span>

        {/* Scattered decorative stars — kept still, not part of the carousel */}
        <span className="login-hero-band__mini-star login-hero-band__mini-star--1" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--2" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--3" aria-hidden="true">✧</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--4" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--5" aria-hidden="true">✧</span>

        <div className="login-hero-band__content">
          <span className="login-hero-band__eyebrow">Welcome back</span>

          <div className="login-hero-band__frame">
            <LoginCarousel type={cfg.carouselType} />
          </div>

          <h1>{cfg.kicker}</h1>
          <p>Sign in to view results, fees, attendance, timetables, assignments and school messages.</p>
        </div>
      </section>

      <div className="login-form-zone">
        <div className="login-card">
          <div className="login-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={`${schoolName} logo`} />
            <h1>{schoolName}</h1>
            <p>{cfg.tag} &middot; sign in to continue</p>
          </div>

          <form onSubmit={submit} autoComplete="off">
            <label className="duga-field__label" htmlFor="role-email">{cfg.role === "PARENT" ? "Email or phone number" : cfg.role === "TEACHER" ? "Staff ID, email or phone number" : "Student admission number"}</label>
            <input
              className="duga-input"
              id="role-email"
              name="identifier"
              type="text"
              inputMode="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={cfg.role === "PARENT" ? "Enter your email or phone" : cfg.role === "TEACHER" ? "Enter your staff ID, email or phone" : "Enter your admission number"}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              required
            />

            <label className="duga-field__label login-field-gap" htmlFor="role-password">Password</label>
            <PasswordInput
              id="role-password"
              value={password}
              onChange={setPassword}
              placeholder="••••••••"
              autoComplete="off"
              name="password"
            />

            {error && (
              <div className="duga-alert login-field-gap" style={{ background: "var(--duga-danger-soft)", color: "var(--duga-danger)" }}>
                {error}
              </div>
            )}

            <button
              className="duga-btn duga-btn--primary duga-btn--lg duga-btn--arrow login-submit"
              type="submit"
              disabled={loading}
              style={{ width: "100%", justifyContent: "center" }}
            >
              {loading ? "Signing in…" : <>Sign in <ArrowRight size={16} className="mkt-arrow" /></>}
            </button>
          </form>

          <p className="login-back-row">
            <Link href="/" className="login-back-link">
              Choose a different role
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
