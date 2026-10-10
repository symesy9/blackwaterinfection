/** Public URLs for demo reveal artwork (not live metadata). */

/** Pre-reveal placeholder — 1000×1000 (JPEG data, .png path in public). */
export const REVEAL_SEALED_ART = "/assets/reveal/bw-unrevealed.png";
export const REVEAL_SEALED_ART_SIZE = { width: 1000, height: 1000 } as const;

/** Practice revealed portraits — 1024×1024 JPEG. */
export const REVEAL_PRACTICE_ART = {
  subject09: "/assets/reveal/practice/subject-09.jpg",
  subject10: "/assets/reveal/practice/subject-10.jpg",
  subject11: "/assets/reveal/practice/subject-11.jpg",
  subject12: "/assets/reveal/practice/subject-12.jpg",
  subject13: "/assets/reveal/practice/subject-13.jpg",
  subject14: "/assets/reveal/practice/subject-14.jpg",
  subject15: "/assets/reveal/practice/subject-15.jpg",
  subject16: "/assets/reveal/practice/subject-16.jpg",
  subject17: "/assets/reveal/practice/subject-17.jpg",
} as const;

export const REVEAL_PRACTICE_ART_SIZE = { width: 1024, height: 1024 } as const;
