"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";

/**
 * Número que sube desde 0 al entrar en pantalla. El HTML del servidor ya
 * lleva el valor final (para buscadores y sin JavaScript). Sin librerías:
 * IntersectionObserver + requestAnimationFrame.
 */
export function CountUp({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const intlLocale = useLocale() === "en" ? "en-GB" : "es-ES";
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const start = performance.now();
        const duration = 1800;
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          // Curva parecida a cubic-bezier(0.16, 1, 0.3, 1): rápida y frena.
          const eased = 1 - Math.pow(1 - t, 4);
          setShown(Math.round(value * eased));
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);

  return (
    <span ref={ref} className={className}>
      {shown.toLocaleString(intlLocale)}
    </span>
  );
}
