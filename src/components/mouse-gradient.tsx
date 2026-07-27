import { type CSSProperties, useEffect, useRef } from "react";

export function MouseGradient() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Skip on touch / coarse pointer devices
    if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) {
      el.style.setProperty("--x", "50%");
      el.style.setProperty("--y", "30%");
      return;
    }

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let currentX = targetX;
    let currentY = targetY;
    let raf = 0;
    let running = false;

    const tick = () => {
      // easing
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      el.style.setProperty("--x", `${currentX}px`);
      el.style.setProperty("--y", `${currentY}px`);
      if (Math.abs(targetX - currentX) > 0.5 || Math.abs(targetY - currentY) > 0.5) {
        raf = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[60] mix-blend-screen"
      style={
        {
          "--x": "50%",
          "--y": "30%",
          background: [
            "radial-gradient(600px circle at var(--x) var(--y), oklch(0.75 0.28 330 / 0.45), transparent 60%)",
            "radial-gradient(800px circle at calc(var(--x) - 250px) calc(var(--y) + 150px), oklch(0.70 0.22 260 / 0.40), transparent 65%)",
            "radial-gradient(700px circle at calc(var(--x) + 300px) calc(var(--y) - 100px), oklch(0.78 0.20 220 / 0.38), transparent 65%)",
          ].join(", "),
          filter: "blur(70px)",
          willChange: "background",
        } as CSSProperties
      }
    />
  );
}
