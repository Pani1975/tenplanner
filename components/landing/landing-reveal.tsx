"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Aparición suave al entrar en pantalla, solo con CSS (clases `tp-reveal*`
 * de globals.css) y un IntersectionObserver. Antes usaba la librería
 * `motion`, que añadía ~55 KB comprimidos a la portada.
 * Con «reducir movimiento» del sistema se ve todo sin animación.
 */
function useShownOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      // Umbral 0 con margen: también sirve para bloques más altos que la pantalla.
      { threshold: 0, rootMargin: "0px 0px -12% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return [ref, shown] as const;
}

export function Reveal({
  children,
  className,
  delay = 0,
  y = 22,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const [ref, shown] = useShownOnce<HTMLDivElement>();
  return (
    <div
      ref={ref}
      data-shown={shown || undefined}
      className={className ? `tp-reveal ${className}` : "tp-reveal"}
      style={
        {
          "--tp-y": `${y}px`,
          transitionDelay: delay ? `${delay}s` : undefined,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}

export function RevealStagger({
  children,
  className,
  stagger = 0.08,
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
}) {
  const [ref, shown] = useShownOnce<HTMLDivElement>();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(".tp-reveal-item").forEach((item, i) => {
      item.style.transitionDelay = `${0.05 + i * stagger}s`;
    });
  }, [ref, stagger]);
  return (
    <div
      ref={ref}
      data-shown={shown || undefined}
      className={className ? `tp-stagger ${className}` : "tp-stagger"}
    >
      {children}
    </div>
  );
}

export function RevealItem({
  children,
  className,
  y = 22,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
}) {
  return (
    <div
      className={className ? `tp-reveal-item ${className}` : "tp-reveal-item"}
      style={{ "--tp-y": `${y}px` } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
