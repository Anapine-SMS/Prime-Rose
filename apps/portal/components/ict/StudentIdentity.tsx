"use client";
import { useState } from "react";
import type { ExamActor } from "./IctPortal";
import styles from "./IctExam.module.css";

export default function StudentIdentity({ actor, compact = false }: { actor: ExamActor; compact?: boolean }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const photo = actor.photoUrl && actor.photoUrl !== failedPhoto ? actor.photoUrl : null;
  const initials = actor.name.split(/\s+/).filter(Boolean).map(part => part[0]).slice(0, 2).join("");
  return <div className={`${styles.identity} ${compact ? styles.identityCompact : ""}`}>
    {photo ? <img className={styles.studentPhoto} src={photo} alt={`${actor.name}'s student photo`} onError={() => setFailedPhoto(photo)}/> : <div className={styles.studentPhotoFallback} role="img" aria-label="No student photo available">{initials}</div>}
    <div className={styles.identityDetails}><strong>{actor.name}</strong><span>Admission number: {actor.admissionNumber || "Not recorded"}</span>{actor.className && <span>Class: {actor.className}</span>}{!compact && actor.academicSession && <span>Session: {actor.academicSession}</span>}{!compact && !photo && <small>No student photo available. Ask the school to update your portal photo.</small>}</div>
  </div>;
}
