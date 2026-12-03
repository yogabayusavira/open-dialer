import { useEffect, useRef, useState } from "react";

// Hacker theme background: columns of 0s and 1s drifting upward, drawn on one canvas under the app.
// About 20 frames a second; the browser pauses it in hidden tabs. With reduced motion it draws one still frame.
const cell = 16;
export function MatrixRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let heads: number[] = [];
    let frame = 0;
    let last = 0;
    const size = () => {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.font = `600 ${cell - 2}px ui-monospace, Consolas, monospace`;
      const rows = Math.ceil(window.innerHeight / cell);
      heads = Array.from({ length: Math.ceil(window.innerWidth / cell) }, () => Math.floor(Math.random() * rows * 1.2));
      context.fillStyle = "#040805";
      context.fillRect(0, 0, window.innerWidth, window.innerHeight);
    };
    const draw = () => {
      const rows = Math.ceil(window.innerHeight / cell);
      context.fillStyle = "rgb(4 8 5 / 7%)"; // fades older digits into a trail below each head
      context.fillRect(0, 0, window.innerWidth, window.innerHeight);
      heads.forEach((row, column) => {
        if (row < rows) {
          context.fillStyle = Math.random() < 0.1 ? "#c8ffd6" : "#22c55e";
          context.fillText(Math.random() < 0.5 ? "0" : "1", column * cell + 2, row * cell + cell - 2);
        }
        heads[column] = row < -2 && Math.random() < 0.08 ? rows + Math.floor(Math.random() * rows * 0.3) : row - 1;
      });
    };
    const tick = (time: number) => {
      if (time - last > 50) { last = time; draw(); }
      frame = requestAnimationFrame(tick);
    };
    size();
    if (still) for (let i = 0; i < 60; i++) draw();
    else frame = requestAnimationFrame(tick);
    const onResize = () => { size(); if (still) for (let i = 0; i < 60; i++) draw(); };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", onResize); };
  }, []);
  return <canvas ref={ref} className="matrix-rain" aria-hidden="true" />;
}

// Easter-egg Hacker theme: every few minutes there's a small chance a visitor flashes over the workspace twice, like a
// double take (0.5 s, a 0.15 s blink, 0.3 s), then fades away. Pressing ; outside a text box brings it at once (for
// testing); ?visitor shows it two seconds after load.
export function HackerVisitor() {
  const [phase, setPhase] = useState<"off" | "on" | "blink">("off");
  useEffect(() => {
    let timer = 0;
    const later = (min: number, max: number, next: () => void) => { timer = window.setTimeout(next, (min + Math.random() * (max - min)) * 1000); };
    const show = () => { setPhase("on"); later(0.5, 0.5, () => { setPhase("blink"); later(0.15, 0.15, () => { setPhase("on"); later(0.3, 0.3, hide); }); }); };
    const hide = () => { setPhase("off"); wait(); };
    const wait = () => later(120, 300, () => (Math.random() < 0.3 ? show() : wait()));
    if (new URLSearchParams(window.location.search).has("visitor")) later(2, 2, show);
    else wait();
    const onKey = (event: KeyboardEvent) => { if (event.key === ";" && !event.repeat && !(event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) { window.clearTimeout(timer); show(); } };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, []);
  return <div className={`hacker-visitor${phase === "on" ? " is-showing" : phase === "blink" ? " is-blink" : ""}`} aria-hidden="true" />;
}
