"use client";

import { useState } from "react";
import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { useSiteContent, type SiteGalleryItem } from "@/lib/use-site";
import { useBrand } from "@/lib/brand-context";

const CATEGORIES = ["All", "Students", "Campus", "Facilities", "Events", "Hostel"];

// Local fallback photos so the gallery is never empty, even before any
// images are uploaded through the portal admin. These live in /public/images.
const FALLBACK_IMAGES: Array<{ src: string; title: string; category: string; section: string; alt: string }> = [
  // Prime Rose Academy — light blue on dark blue uniform
  { src: "/images/prime-rose/hands-up-paint.jpg", title: "Hands up for art", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils raising paint-covered hands in class" },
  { src: "/images/prime-rose/handprint-joy.jpg", title: "Handprint fun", category: "Students", section: "PRIMARY", alt: "Laughing Prime Rose pupils showing off their handprint art" },
  { src: "/images/prime-rose/art-class-teacher.jpg", title: "Art class", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher guiding pupils through a painting activity" },
  { src: "/images/prime-rose/hands-up-class.jpg", title: "Eager learners", category: "Students", section: "PRIMARY", alt: "Smiling Prime Rose pupils waving at their desks" },
  { src: "/images/prime-rose/colouring-fun.jpg", title: "Colouring time", category: "Students", section: "PRIMARY", alt: "Prime Rose nursery pupils colouring in their workbooks" },
  { src: "/images/prime-rose/pupil-portrait.jpg", title: "Ready to learn", category: "Students", section: "PRIMARY", alt: "A smiling Prime Rose pupil at her desk" },
  { src: "/images/prime-rose/classroom-clapping.jpg", title: "Morning prayer", category: "Students", section: "PRIMARY", alt: "A Prime Rose class saying a prayer together" },
  { src: "/images/prime-rose/teacher-guiding.jpg", title: "Guided learning", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher helping pupils with their classwork" },
  { src: "/images/prime-rose/teacher-helping.jpg", title: "One-to-one support", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher checking a pupil's work" },
  { src: "/images/prime-rose/writing-class.jpg", title: "Writing practice", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils writing in their exercise books" },
  { src: "/images/prime-rose/reading-class.jpg", title: "Reading together", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils reading at their desks" },
  { src: "/images/prime-rose/group-study.jpg", title: "Group study", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils studying together in class" },
  { src: "/images/prime-rose/study-time.jpg", title: "Study time", category: "Facilities", section: "PRIMARY", alt: "A bright Prime Rose classroom during a lesson" },
  { src: "/images/prime-rose/music-ensemble.jpg", title: "Music ensemble", category: "Facilities", section: "PRIMARY", alt: "Prime Rose pupils with violins, recorders and keyboards" },
  { src: "/images/prime-rose/music-lesson.jpg", title: "Music lesson", category: "Facilities", section: "PRIMARY", alt: "A music teacher leading Prime Rose pupils on violin, recorder and keyboard" },
  { src: "/images/prime-rose/music-room.jpg", title: "The music room", category: "Facilities", section: "PRIMARY", alt: "Pupils rehearsing in the school music room" },
  { src: "/images/prime-rose/music-room-2.jpg", title: "Rehearsal", category: "Facilities", section: "PRIMARY", alt: "Pupils rehearsing with their music teacher" },
  // Unicorn Cosmopolitan — white shirt, grey, red tie
  { src: "/images/unicorn/students-laughing.jpg", title: "Friends for life", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students laughing together" },
  { src: "/images/unicorn/students-chatting.jpg", title: "Student life", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students chatting and smiling" },
  { src: "/images/unicorn/student-portrait.jpg", title: "Confident & ready", category: "Students", section: "SECONDARY", alt: "A smiling Unicorn Cosmopolitan student in uniform" },
  { src: "/images/unicorn/classroom.jpg", title: "In the classroom", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students at their desks during a lesson" },
  { src: "/images/unicorn/computer-lab.jpg", title: "Computer studies", category: "Facilities", section: "SECONDARY", alt: "Unicorn Cosmopolitan students working on laptops with their teacher" },
  { src: "/images/unicorn/computer-lab-2.jpg", title: "ICT lesson", category: "Facilities", section: "SECONDARY", alt: "A teacher guiding Unicorn Cosmopolitan students in the computer lab" },
  { src: "/images/unicorn/assembly.jpg", title: "Morning assembly", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students lined up for assembly" },
  { src: "/images/unicorn/playground.jpg", title: "Break time", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students on the playground swings" },
  { src: "/images/unicorn/playground-2.jpg", title: "On the playground", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students relaxing at break" },
  { src: "/images/unicorn/flying-colours.jpg", title: "Flying colours", category: "Events", section: "SECONDARY", alt: "Unicorn Cosmopolitan students at the Flying Colours event" },
  { src: "/images/unicorn/spelling-bee-champion.jpg", title: "Spelling Bee medallist", category: "Events", section: "SECONDARY", alt: "A Unicorn Cosmopolitan student with her Nigeria Spelling Bee medal and certificate" },
  { src: "/images/unicorn/spelling-bee-medal.jpg", title: "Nigeria Spelling Bee 2026", category: "Events", section: "SECONDARY", alt: "A Unicorn Cosmopolitan student at the Nigeria Spelling Bee state level" },
  // Both schools together
  { src: "/images/shared/spelling-bee-team.jpg", title: "Spelling Bee team", category: "Events", section: "BOTH", alt: "Our pupils and students with their Nigeria Spelling Bee 2026 certificates" },
];

export default function GalleryGrid() {
  const { gallery, loading } = useSiteContent();
  const { brand, config } = useBrand();
  const [cat, setCat] = useState("All");

  const bySection = <T extends { section: string }>(list: T[]) => list.filter((g) => g.section === "BOTH" || g.section === brand);

  const items: SiteGalleryItem[] =
    gallery.length > 0
      ? bySection(cat === "All" ? gallery : gallery.filter((g) => g.category === cat))
      : bySection(cat === "All" ? FALLBACK_IMAGES : FALLBACK_IMAGES.filter((f) => f.category === cat)).map((f, i) => ({
          id: `local-${i}`,
          title: f.title,
          category: f.category,
          section: f.section,
          url: f.src,
          alt: f.alt,
          createdAt: "",
        }));

  return (
    <>
      <Reveal>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 40 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              style={{
                background: cat === c ? "var(--duga-primary)" : "#fff",
                color: cat === c ? "#fff" : "var(--duga-ink-2)",
                border: "1px solid var(--duga-border)",
                borderRadius: 999,
                padding: "9px 18px",
                fontSize: 13.5,
                fontWeight: 600,
                cursor: "pointer",
                transition: "background 0.2s ease, color 0.2s ease, transform 0.2s ease",
              }}
              onMouseEnter={(e) => {
                if (cat !== c) e.currentTarget.style.transform = "translateY(-2px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </Reveal>

      {loading && gallery.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--duga-ink-2)", padding: "40px 0" }}>
          Loading photos…
        </p>
      ) : items.length === 0 ? (
        <Reveal>
          <div style={{ textAlign: "center", padding: "60px 20px", border: "1px dashed var(--duga-border-strong)", borderRadius: 22, background: "var(--duga-surface)" }}>
            <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 24, fontWeight: 640, color: "var(--duga-primary-ink)", marginBottom: 10 }}>
              Photos coming soon
            </h3>
            <p style={{ color: "var(--duga-ink-2)", maxWidth: 420, margin: "0 auto", lineHeight: 1.7 }}>
              We are busy capturing school life at {config.name}. Photos from campus,
              events and classrooms will appear here as soon as they are ready.
            </p>
          </div>
        </Reveal>
      ) : (
        <div className="mkt-grid mkt-gallery-grid">
          {items.map((g, i) => (
            <Reveal key={g.id} delay={(i % 3) * 80} style={{ gridRow: i % 3 === 1 ? "span 2" : undefined }} variant="zoom">
              <Photo src={g.url} alt={g.alt ?? g.title} ratio="wide" caption={g.title} className="mkt-photo--hover-caption" />
            </Reveal>
          ))}
        </div>
      )}

      <Reveal>
        <p style={{ color: "var(--duga-ink-2)", fontSize: 13, textAlign: "center", marginTop: 32 }}>
          New photos are added regularly. Follow us on social media for the latest.
        </p>
      </Reveal>
    </>
  );
}
