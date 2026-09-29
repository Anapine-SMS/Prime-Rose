"use client";

import { useEffect, useRef, useState } from "react";

interface CarouselItem {
  type: "video" | "image";
  src: string;
}

const CAROUSEL_DATA: Record<string, CarouselItem[]> = {
  PRIMARY: [
    { type: "image", src: "/images/prime-rose/hands-up-class.jpg" },
    { type: "image", src: "/images/prime-rose/handprint-joy.jpg" },
    { type: "image", src: "/images/prime-rose/colouring-fun.jpg" },
    { type: "image", src: "/images/prime-rose/classroom-clapping.jpg" },
    { type: "image", src: "/images/prime-rose/music-ensemble.jpg" },
  ],
  SECONDARY: [
    { type: "image", src: "/images/unicorn/students-laughing.jpg" },
    { type: "image", src: "/images/unicorn/classroom.jpg" },
    { type: "image", src: "/images/unicorn/computer-lab.jpg" },
    { type: "image", src: "/images/unicorn/flying-colours.jpg" },
    { type: "image", src: "/images/unicorn/students-chatting.jpg" },
  ],
  PARENT: [
    { type: "image", src: "/images/prime-rose/hands-up-paint.jpg" },
    { type: "image", src: "/images/unicorn/students-laughing.jpg" },
    { type: "image", src: "/images/shared/spelling-bee-team.jpg" },
  ],
  TEACHER: [
    { type: "image", src: "/images/prime-rose/teacher-guiding.jpg" },
    { type: "image", src: "/images/unicorn/computer-lab-2.jpg" },
    { type: "image", src: "/images/prime-rose/art-class-teacher.jpg" },
    { type: "image", src: "/images/prime-rose/music-lesson.jpg" },
  ],
  ADMIN: [
    { type: "image", src: "/images/logo.png" },
  ],
};

interface LoginCarouselProps {
  type: "PRIMARY" | "SECONDARY" | "PARENT" | "TEACHER" | "ADMIN";
}

export default function LoginCarousel({ type }: LoginCarouselProps) {
  const items = CAROUSEL_DATA[type] || [];
  const [active, setActive] = useState(0);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Reset active state when type changes
  useEffect(() => {
    setActive(0);
  }, [type]);

  // Handle active video playback
  useEffect(() => {
    videoRefs.current.forEach((v, idx) => {
      if (!v) return;
      if (items[idx]?.type === "video" && idx === active) {
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    });
  }, [active, items]);

  // Cycle slides if there is more than 1 item
  useEffect(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    if (items.length <= 1) return;

    intervalRef.current = setInterval(() => {
      setActive((a) => (a + 1) % items.length);
    }, 4000); // 4 seconds per slide

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="login-carousel-container">
      {items.map((item, idx) => {
        const isActive = idx === active;
        const isLogo = type === "ADMIN" || item.src.includes("logo.png");

        if (item.type === "video") {
          return (
            <video
              key={item.src}
              ref={(el) => {
                videoRefs.current[idx] = el;
              }}
              src={item.src}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              className={`login-carousel-media ${isActive ? "active" : ""} ${isLogo ? "is-logo" : ""}`}
            />
          );
        }

        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={item.src}
            src={item.src}
            alt=""
            className={`login-carousel-media ${isActive ? "active" : ""} ${isLogo ? "is-logo" : ""}`}
          />
        );
      })}
    </div>
  );
}