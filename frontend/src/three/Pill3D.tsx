import { useRef } from "react";
import { addStudioLight, disposeScene, makeCapsule, makeMaterials, makeRenderer, type Three } from "./kit";
import { useThreeScene } from "./useThreeScene";

/** Glossy glass-and-green capsule that floats, turns toward the pointer, and spins up while `busy`. */
export function Pill3D({ busy = false, className = "" }: { busy?: boolean; className?: string }) {
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const { canvasRef, ready } = useThreeScene((T: Three, canvas: HTMLCanvasElement) => {
    const renderer = makeRenderer(T, canvas);
    const scene = new T.Scene();
    addStudioLight(T, renderer, scene);
    const camera = new T.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.z = 7.2;

    const M = makeMaterials(T);
    const pill = makeCapsule(T, M.glass, M.ink, M.granule);
    const tilt = new T.Group(); // fixed diagonal pose; the pill spins inside it
    tilt.rotation.z = -0.65;
    tilt.add(pill);
    scene.add(tilt);

    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;
    let speed = 0.45;
    let spin = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    return {
      frame(t: number, dt: number) {
        const k = 1 - Math.pow(0.001, dt); // frame-rate independent easing
        mx += (tx - mx) * k;
        my += (ty - my) * k;
        speed += ((busyRef.current ? 6 : 0.45) - speed) * k;
        spin += speed * dt;
        pill.rotation.y = spin + mx * 0.6;
        tilt.rotation.x = my * 0.25;
        tilt.rotation.z = -0.65 + mx * 0.08;
        tilt.position.y = Math.sin(t * 1.1) * 0.1;
        renderer.render(scene, camera);
      },
      resize(w: number, h: number) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      },
      dispose() {
        window.removeEventListener("pointermove", onMove);
        disposeScene(scene);
        renderer.dispose();
      },
    };
  });

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`drop-shadow-[0_28px_32px_rgba(11,31,21,0.28)] transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"} ${className}`}
    />
  );
}
