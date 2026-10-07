"use client";

import { useEffect, useState } from "react";

/** Advances an index every `interval` ms; pauses while the tab is hidden. */
export function useAutoCycle(count: number, interval = 3500) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (count < 2) return;
    const id = setInterval(() => {
      if (!document.hidden) setIndex((v) => (v + 1) % count);
    }, interval);
    return () => clearInterval(id);
  }, [count, interval]);

  return [index % Math.max(count, 1), setIndex] as const;
}

/**
 * Cross-fading stack of photos filling its positioned parent. The active photo
 * drifts slowly (Ken Burns) so the background always feels alive.
 */
export default function PhotoCarousel({
  images,
  active,
  className = "",
  alt = "",
}: {
  images: string[];
  active: number;
  className?: string;
  alt?: string;
}) {
  return (
    <div className={`photo-carousel ${className}`} aria-hidden={alt ? undefined : true}>
      {images.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${i}-${src}`}
          src={src}
          alt={i === active ? alt : ""}
          className={i === active ? "is-active" : ""}
          loading={i === 0 ? "eager" : "lazy"}
          decoding="async"
        />
      ))}
    </div>
  );
}

/** Self-driving variant for simple backgrounds. */
export function AutoPhotoCarousel({ images, interval = 3500, className = "" }: { images: string[]; interval?: number; className?: string }) {
  const [active] = useAutoCycle(images.length, interval);
  return <PhotoCarousel images={images} active={active} className={className} />;
}
