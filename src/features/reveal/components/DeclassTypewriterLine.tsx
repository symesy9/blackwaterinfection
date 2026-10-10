import { useEffect, useState } from "react";

type DeclassTypewriterLineProps = {
  text: string;
  active: boolean;
  delayMs?: number;
  charMs?: number;
  showCursor?: boolean;
};

export default function DeclassTypewriterLine({
  text,
  active,
  delayMs = 0,
  charMs = 26,
  showCursor = true,
}: DeclassTypewriterLineProps) {
  const [shown, setShown] = useState("");

  useEffect(() => {
    if (!active) {
      setShown("");
      return;
    }

    setShown("");
    let charIndex = 0;
    let intervalId = 0;
    const delayId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        charIndex += 1;
        setShown(text.slice(0, charIndex));
        if (charIndex >= text.length) {
          window.clearInterval(intervalId);
        }
      }, charMs);
    }, delayMs);

    return () => {
      window.clearTimeout(delayId);
      window.clearInterval(intervalId);
    };
  }, [active, charMs, delayMs, text]);

  if (!active && !shown) {
    return null;
  }

  const complete = shown.length >= text.length;

  return (
    <p className="rv-declass__line" aria-live="polite">
      {shown}
      {showCursor && !complete ? (
        <span className="rv-declass__cursor" aria-hidden="true">
          █
        </span>
      ) : null}
    </p>
  );
}
