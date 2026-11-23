"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "@/components/icons";
import ScallopDefs from "@/components/ScallopDefs";
import LoginCarousel from "@/components/LoginCarousel";

interface RoleOption {
  role: string;
  section?: string;
  label: string;
  desc: string;
}

// Family portal: students (primary/secondary), parents and teachers.
// This page is a gate — picking a role leads to the email/password login.
const OPTIONS: RoleOption[] = [
  { role: "STUDENT", section: "PRIMARY", label: "Student — Primary", desc: "Results, timetable, assignments & learning" },
  { role: "STUDENT", section: "SECONDARY", label: "Student — Secondary", desc: "Results, timetable, assignments & learning" },
  { role: "PARENT", label: "Parent", desc: "Fees, results & communication" },
  { role: "TEACHER", label: "Teacher", desc: "Scores, classes & learning content" },
];

export default function PortalLandingPage() {
  const router = useRouter();
  const [selected, setSelected] = useState<RoleOption | null>(null);

  function onSelect(value: string) {
    const opt = OPTIONS.find((o) => `${o.role}:${o.section ?? ""}` === value);
    setSelected(opt ?? null);
  }

  const PORTAL_PATHS: Record<string, string> = {
    "STUDENT:PRIMARY": "/login/student/primary",
    "STUDENT:SECONDARY": "/login/student/secondary",
    "PARENT:": "/login/parent",
    "TEACHER:": "/login/teacher",
  };

  function choose() {
    if (!selected) return;
    const key = `${selected.role}:${selected.section ?? ""}`;
    router.push(PORTAL_PATHS[key] ?? `/login?role=${selected.role}&section=${selected.section ?? ""}`);
  }

  return (
    <div className="login-page" data-brand="primary">
      <ScallopDefs />

      <section className="login-hero-band">
        <div className="login-hero-band__pattern" aria-hidden="true" />
        <span className="login-hero-band__corner-badge">School Portal</span>

        <span className="login-hero-band__mini-star login-hero-band__mini-star--1" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--2" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--3" aria-hidden="true">✧</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--4" aria-hidden="true">✦</span>
        <span className="login-hero-band__mini-star login-hero-band__mini-star--5" aria-hidden="true">✧</span>

        <div className="login-hero-band__content">
          <span className="login-hero-band__eyebrow">Welcome</span>

          <div className="login-hero-band__frame">
            <LoginCarousel type="PRIMARY" />
          </div>

          <h1>For students, teachers &amp; parents</h1>
          <p>Choose who you are to open the student &amp; family portal.</p>
        </div>
      </section>

      <div className="login-form-zone">
        <div className="login-card">
          <div className="login-brand">
            <div className="login-brand__logos">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-prime-rose.png" alt="Prime Rose Academy logo" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-unicorn.png" alt="Unicorn Cosmopolitan College logo" />
            </div>
            <h1>Prime Rose Academy and Unicorn Cosmopolitan College</h1>
            <p>Select your role to continue</p>
          </div>

          <div className="role-drop-field">
            <select
              className="role-drop-select"
              onChange={(e) => onSelect(e.target.value)}
              value={selected ? `${selected.role}:${selected.section ?? ""}` : ""}
            >
              <option value="" disabled>
                Select your role…
              </option>
              <optgroup label="Students">
                <option value="STUDENT:PRIMARY">Student — Primary</option>
                <option value="STUDENT:SECONDARY">Student — Secondary</option>
              </optgroup>
              <option value="PARENT:">Parent</option>
              <option value="TEACHER:">Teacher</option>
            </select>
          </div>

          {selected && (
            <div className="role-card-selected">
              <strong>{selected.label}</strong>
              <span>{selected.desc}</span>
              <button type="button" className="duga-btn duga-btn--primary duga-btn--lg duga-btn--arrow login-submit" style={{ width: "100%", justifyContent: "center" }} onClick={choose}>
                Continue to sign in <ArrowRight size={16} className="mkt-arrow" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
