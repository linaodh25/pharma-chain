import { useRef } from "react";
import type * as THREE from "three";
import { addStudioLight, disposeScene, makeBlockGeometry, makeMaterials, makeRenderer, type Three } from "./kit";
import { useThreeScene } from "./useThreeScene";

const N = 10;
const RADIUS = 2.1;
const TAMPERED = 6;

/** A slowly turning ring of linked blocks. When `tampered`, one block turns red and breaks out of the chain. */
export function BlockRing3D({ tampered, className = "" }: { tampered: boolean; className?: string }) {
  const tamperedRef = useRef(tampered);
  tamperedRef.current = tampered;

  const { canvasRef, ready } = useThreeScene((T: Three, canvas: HTMLCanvasElement) => {
    const renderer = makeRenderer(T, canvas);
    const scene = new T.Scene();
    addStudioLight(T, renderer, scene, "#cfe3cc");
    const camera = new T.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 0, 9.2);

    const M = makeMaterials(T);
    const mint = new T.MeshPhysicalMaterial({ color: "#e6f2e1", roughness: 0.3, clearcoat: 1 });
    const red = new T.Color("#ff6b55");
    const geo = makeBlockGeometry(T);

    const ring = new T.Group();
    ring.rotation.x = 0.5;
    scene.add(ring);

    const blocks: { mesh: THREE.Mesh; angle: number; mat: THREE.MeshPhysicalMaterial; base: THREE.Color }[] = [];
    for (let i = 0; i < N; i++) {
      const mat = (i % 3 === 0 ? M.lime : i % 3 === 1 ? M.white : mint).clone();
      const mesh = new T.Mesh(geo, mat);
      const angle = (i / N) * Math.PI * 2;
      mesh.position.set(Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS);
      mesh.rotation.y = -angle;
      ring.add(mesh);
      blocks.push({ mesh, angle, mat, base: mat.color.clone() });
    }

    const links: { mat: THREE.MeshPhysicalMaterial; broken: boolean }[] = [];
    for (let i = 0; i < N; i++) {
      const a1 = (i / N) * Math.PI * 2;
      const a2 = ((i + 1) / N) * Math.PI * 2;
      const p1 = new T.Vector3(Math.cos(a1) * RADIUS, 0, Math.sin(a1) * RADIUS);
      const p2 = new T.Vector3(Math.cos(a2) * RADIUS, 0, Math.sin(a2) * RADIUS);
      const mat = new T.MeshPhysicalMaterial({ color: "#9fc49a", roughness: 0.3, clearcoat: 1 });
      const link = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, p1.distanceTo(p2) - 0.9, 16), mat);
      link.position.copy(p1.clone().add(p2).multiplyScalar(0.5));
      link.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
      ring.add(link);
      links.push({ mat, broken: i === TAMPERED - 1 || i === TAMPERED });
    }

    let amount = 0; // 0 = intact, 1 = fully tampered
    const linkBase = new T.Color("#9fc49a");

    return {
      frame(t: number, dt: number) {
        const k = 1 - Math.pow(0.0005, dt);
        amount += ((tamperedRef.current ? 1 : 0) - amount) * (dt ? k : 1);
        ring.rotation.y = t * 0.22;

        const b = blocks[TAMPERED];
        const out = RADIUS + amount * (0.55 + Math.sin(t * 3) * 0.05);
        b.mesh.position.set(Math.cos(b.angle) * out, amount * Math.sin(t * 2.4) * 0.12, Math.sin(b.angle) * out);
        b.mesh.rotation.z = amount * Math.sin(t * 2) * 0.25;
        b.mat.color.copy(b.base).lerp(red, amount);
        b.mat.emissive.copy(red).multiplyScalar(amount * 0.25);
        links.forEach((l) => {
          if (!l.broken) return;
          l.mat.color.copy(linkBase).lerp(red, amount);
          l.mat.opacity = 1 - amount * 0.6;
          l.mat.transparent = amount > 0.01;
        });
        renderer.render(scene, camera);
      },
      resize(w: number, h: number) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      },
      dispose() {
        disposeScene(scene);
        renderer.dispose();
      },
    };
  });

  return <canvas ref={canvasRef} aria-hidden className={`transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"} ${className}`} />;
}
