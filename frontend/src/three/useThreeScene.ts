import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import type { Three } from "./kit";

export interface SceneHandle {
  /** Called every frame while visible. t = seconds since start, dt = seconds since last frame. */
  frame(t: number, dt: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export type SceneSetup = (T: Three, canvas: HTMLCanvasElement) => SceneHandle;

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Mounts a three.js scene on a canvas, but only pays for it when it matters:
 * three.js is loaded lazily after first paint, the loop runs only while the canvas is on screen,
 * and with prefers-reduced-motion a single still frame is drawn.
 */
export function useThreeScene(setup: SceneSetup) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !webglAvailable()) return;

    let handle: SceneHandle | undefined;
    let raf = 0;
    let visible = false;
    let cancelled = false;
    let last = performance.now();
    let elapsed = 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      handle?.frame(elapsed, dt);
      if (visible && !still) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    const fit = () => {
      const { width, height } = canvas.getBoundingClientRect();
      if (width && height) handle?.resize(width, height);
    };
    const ro = new ResizeObserver(() => {
      fit();
      if (still) handle?.frame(elapsed, 0);
    });
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && handle) start();
    });

    import("three").then((T) => {
      if (cancelled) return;
      handle = setup(T as unknown as typeof THREE, canvas);
      fit();
      setReady(true);
      ro.observe(canvas);
      io.observe(canvas);
      handle.frame(0, 0);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      handle?.dispose();
    };
    // setup is a stable module-level function per component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { canvasRef, ready };
}
