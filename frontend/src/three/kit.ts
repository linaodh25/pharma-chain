import type * as THREE from "three";

export type Three = typeof THREE;

export function makeRenderer(T: Three, canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = T.SRGBColorSpace;
  return renderer;
}

/** Soft studio lighting baked into an environment map: gives glossy, "product shot" reflections. */
export function addStudioLight(T: Three, renderer: THREE.WebGLRenderer, scene: THREE.Scene, tint = "#dfeedd") {
  const env = new T.Scene();
  env.add(new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: tint, side: T.BackSide })));
  const panel = (w: number, h: number, x: number, y: number, z: number, k: number, col = "#ffffff") => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
    m.material.color.multiplyScalar(k);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(8, 4, 0, 8, 2, 5);
  panel(4, 8, -8, 2, 3, 3);
  panel(4, 6, 8, -1, 4, 2.5, "#e8ffd8");
  panel(10, 3, 0, -8, 0, 1.2, "#cfeec0");
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();

  const key = new T.DirectionalLight("#ffffff", 1.4);
  key.position.set(4, 6, 8);
  scene.add(key, new T.HemisphereLight("#ffffff", "#b6f09c", 0.6));
}

export function makeMaterials(T: Three) {
  return {
    glass: new T.MeshPhysicalMaterial({
      color: "#ffffff",
      transmission: 1,
      roughness: 0.05,
      thickness: 1.2,
      ior: 1.5,
      attenuationColor: new T.Color("#8fdc6a"),
      attenuationDistance: 3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      side: T.DoubleSide,
    }),
    lime: new T.MeshPhysicalMaterial({ color: "#c4f5a8", roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }),
    white: new T.MeshPhysicalMaterial({ color: "#fbfdf9", roughness: 0.4, clearcoat: 0.6 }),
    ink: new T.MeshPhysicalMaterial({ color: "#123826", roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 }),
    granule: new T.MeshPhysicalMaterial({ color: "#7fd65a", roughness: 0.5 }),
  };
}

/** One half of a capsule: a hemisphere on a short cylinder, as a lathe. */
function halfCapsule(T: Three, r: number, L: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = -Math.PI / 2 + (i / 24) * (Math.PI / 2);
    pts.push(new T.Vector2(Math.max(0.001, r * Math.cos(a)), -L + r * Math.sin(a)));
  }
  pts.push(new T.Vector2(r, 0));
  return new T.LatheGeometry(pts, 72);
}

/** Two-tone medicine capsule; optional granules visible through the glass half. */
export function makeCapsule(T: Three, top: THREE.Material, bottom: THREE.Material, granuleMat?: THREE.Material) {
  const g = new T.Group();
  const r = 0.6;
  const L = 0.9;
  g.add(new T.Mesh(halfCapsule(T, r, L), bottom));
  const cap = new T.Mesh(halfCapsule(T, r * 1.035, L * 1.08), top);
  cap.rotation.x = Math.PI;
  cap.position.y = -0.22;
  g.add(cap);

  if (granuleMat) {
    const count = 80;
    const im = new T.InstancedMesh(new T.IcosahedronGeometry(0.075, 1), granuleMat, count);
    const d = new T.Object3D();
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * 0.46;
      d.position.set(Math.cos(a) * rr, 0.05 + rand() * 1.05, Math.sin(a) * rr);
      d.scale.setScalar(0.6 + rand() * 0.8);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    g.add(im);
  }
  // centre the pill on its own origin
  g.children.forEach((c) => (c.position.y -= 0.1));
  return g;
}

/** Rounded cube used for blockchain blocks. */
export function makeBlockGeometry(T: Three, s = 0.7, rr = 0.16) {
  const sh = new T.Shape();
  const x = -s / 2;
  const y = -s / 2;
  sh.moveTo(x + rr, y);
  sh.lineTo(x + s - rr, y);
  sh.quadraticCurveTo(x + s, y, x + s, y + rr);
  sh.lineTo(x + s, y + s - rr);
  sh.quadraticCurveTo(x + s, y + s, x + s - rr, y + s);
  sh.lineTo(x + rr, y + s);
  sh.quadraticCurveTo(x, y + s, x, y + s - rr);
  sh.lineTo(x, y + rr);
  sh.quadraticCurveTo(x, y, x + rr, y);
  const geo = new T.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 6, curveSegments: 10 });
  geo.center();
  return geo;
}

export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
  scene.environment?.dispose();
}
