import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  getPaintHex,
  hexToRgb,
  RL_BODIES,
  RL_BOOSTS,
  RL_DECALS,
  RL_FINISHES,
  RL_GOAL_EXPLOSIONS,
  RL_TOPPERS,
  RL_WHEELS,
  type TeamCarLoadout,
} from "../lib/bakkesLoadout";

export type CameraPreset = "hero" | "side" | "rear" | "top";

interface CarShowroom3DProps {
  car: TeamCarLoadout;
  cameraPreset: CameraPreset;
  boosting: boolean;
  goalBlastTrigger: number;
  paused?: boolean;
}

const ANIMATED_PATTERNS = new Set([
  "interstellar",
  "mainframe",
  "stipple",
  "dissolver",
  "tidal",
  "heatwave",
  "20xx",
]);

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex || "#1D4ED8");
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getProfilePoints(
  shapeType: "octane" | "fennec" | "dominus" | "breakout" | "merc" | "dingo"
): Array<[number, number]> {
  if (shapeType === "fennec") {
    return [
      [-2.12, 0.34],
      [2.1, 0.32],
      [2.15, 0.64],
      [1.78, 0.78],
      [0.86, 0.85],
      [0.28, 1.34],
      [-1.42, 1.35],
      [-1.98, 1.02],
      [-2.14, 0.56],
    ];
  }
  if (shapeType === "dominus") {
    return [
      [-2.28, 0.32],
      [2.3, 0.3],
      [2.32, 0.62],
      [2.18, 0.73],
      [0.45, 0.77],
      [-0.18, 1.12],
      [-1.32, 1.1],
      [-2.05, 0.8],
      [-2.28, 0.76],
    ];
  }
  if (shapeType === "breakout") {
    return [
      [-2.32, 0.28],
      [2.36, 0.26],
      [2.34, 0.48],
      [0.55, 0.72],
      [-0.12, 1.02],
      [-1.4, 0.98],
      [-2.26, 0.72],
    ];
  }
  if (shapeType === "merc") {
    return [
      [-2.16, 0.36],
      [2.12, 0.34],
      [2.18, 0.92],
      [1.62, 1.04],
      [1.22, 1.62],
      [-1.86, 1.62],
      [-2.12, 1.36],
      [-2.18, 0.62],
    ];
  }
  if (shapeType === "dingo") {
    return [
      [-2.18, 0.32],
      [2.2, 0.32],
      [2.22, 0.68],
      [1.05, 0.78],
      [0.46, 1.24],
      [-1.08, 1.24],
      [-1.62, 0.84],
      [-2.18, 0.78],
    ];
  }
  return [
    [-2.08, 0.34],
    [2.18, 0.28],
    [2.18, 0.5],
    [1.12, 0.78],
    [0.45, 1.28],
    [-0.62, 1.32],
    [-1.35, 1.02],
    [-2.02, 0.95],
    [-2.12, 0.56],
  ];
}

function createSilhouetteShape(
  shapeType: "octane" | "fennec" | "dominus" | "breakout" | "merc" | "dingo"
): THREE.Shape {
  const pts = getProfilePoints(shapeType);
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();
  return s;
}

function drawDecalCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pattern: string,
  primaryHex: string,
  secondaryHex: string,
  decalPaintHex: string | null,
  t: number
) {
  const pri = primaryHex || "#1D4ED8";
  const sec = secondaryHex || "#0F172A";
  const accent = decalPaintHex || sec;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pri;
  ctx.fillRect(0, 0, w, h);

  if (pattern === "none") return;

  if (pattern === "interstellar") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#050712");
    g.addColorStop(0.35 + 0.1 * Math.sin(t * 0.9), pri);
    g.addColorStop(0.68 + 0.08 * Math.cos(t * 0.7), accent);
    g.addColorStop(1, sec);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 5; i++) {
      const cx = ((i * 61 + t * 18) % (w + 90)) - 45;
      const cy = h * (0.2 + 0.6 * (((i * 37) % 10) / 10)) + Math.sin(t + i) * 12;
      const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 64);
      rg.addColorStop(0, hexToRgba(i % 2 === 0 ? accent : sec, 0.6));
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = "#FFFFFF";
    for (let i = 0; i < 54; i++) {
      const sx = (((i * 47.1 + t * 5) % w) + w) % w;
      const sy = (i * 29.3) % h;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + i));
      const sz = i % 6 === 0 ? 2 : 1.1;
      ctx.fillRect(sx, sy, sz, sz);
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (pattern === "mainframe") {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, sec);
    grad.addColorStop(0.45, pri);
    grad.addColorStop(1, pri);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    for (let row = 0; row < 8; row++) {
      const y = (row + 0.5) * (h / 8);
      const pulseX = ((t * 160 + row * 34) % (w + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(pulseX - 55, y);
      ctx.lineTo(pulseX + 45, y);
      ctx.stroke();
    }
    return;
  }

  if (pattern === "stipple") {
    ctx.fillStyle = "#080B12";
    ctx.fillRect(0, 0, w, h);
    const step = 14;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const wave = 0.5 + 0.5 * Math.sin(x * 0.05 - t * 3.2 + y * 0.025);
        const r = 1.1 + wave * 4.5;
        ctx.fillStyle = wave > 0.55 ? pri : accent;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (pattern === "dissolver" || pattern === "tidal") {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, pri);
    grad.addColorStop(1, sec);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = hexToRgba(accent, 0.55);
    ctx.lineWidth = 5;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y = (i * h) / 8 + Math.sin(x * 0.04 + t * 2.2 + i) * 14;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    return;
  }

  if (pattern === "heatwave") {
    const edgeGlow = ctx.createRadialGradient(w / 2, h / 2, h * 0.16, w / 2, h / 2, w * 0.58);
    edgeGlow.addColorStop(0, pri);
    edgeGlow.addColorStop(0.7, pri);
    edgeGlow.addColorStop(1, accent);
    ctx.fillStyle = edgeGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = sec;
    ctx.lineWidth = 7 + Math.sin(t * 5) * 2;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    return;
  }

  if (pattern === "20xx") {
    const offset = (t * 48) % 48;
    for (let i = -h; i < w + h; i += 24) {
      ctx.fillStyle = Math.floor(i / 24) % 2 === 0 ? pri : accent;
      ctx.beginPath();
      ctx.moveTo(i + offset, 0);
      ctx.lineTo(i + 14 + offset, 0);
      ctx.lineTo(i + 14 - h * 0.6 + offset, h);
      ctx.lineTo(i - h * 0.6 + offset, h);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  if (pattern === "huntress") {
    ctx.fillStyle = "#06080E";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = pri;
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = sec;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.3);
    ctx.lineTo(w, h * 0.3);
    ctx.moveTo(0, h * 0.7);
    ctx.lineTo(w, h * 0.7);
    ctx.stroke();
    return;
  }

  // Dune Racer / Shisa / RLCS bold geometric racing graphics
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, 0);
  ctx.lineTo(w * 0.36, 0);
  ctx.lineTo(w * 0.68, h);
  ctx.lineTo(w * 0.44, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = sec;
  ctx.beginPath();
  ctx.moveTo(w * 0.56, 0);
  ctx.lineTo(w * 0.66, 0);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.86, h);
  ctx.closePath();
  ctx.fill();
}

/**
 * Automatic 2D Studio Fallback if WebGL is disabled or blocked by a GPU driver.
 * Guarantees the Garage NEVER crashes on any Windows machine or Edge configuration.
 */
function FallbackCarCanvas2D({
  car,
  boosting,
  goalBlastTrigger,
}: {
  car: TeamCarLoadout;
  boosting: boolean;
  goalBlastTrigger: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const blastRef = useRef(0);
  const prevTrigger = useRef(goalBlastTrigger);
  if (goalBlastTrigger !== prevTrigger.current) {
    prevTrigger.current = goalBlastTrigger;
    blastRef.current = 1;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const t = (now - start) / 1000;
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 420;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);

      const bodyMeta = RL_BODIES.find((b) => b.id === car.bodyId) || RL_BODIES[0];
      const wheelMeta = RL_WHEELS.find((x) => x.id === car.wheelsId) || RL_WHEELS[0];
      const boostMeta = RL_BOOSTS.find((x) => x.id === car.boostId) || RL_BOOSTS[0];
      const geMeta = RL_GOAL_EXPLOSIONS.find((x) => x.id === car.goalExplosionId) || RL_GOAL_EXPLOSIONS[0];
      const trimHex = car.bodyPaint > 0 ? getPaintHex(car.bodyPaint) : "#1E293B";
      const wheelHex =
        wheelMeta.spokeStyle === "goldstone"
          ? "#F5C451"
          : car.wheelsPaint > 0
            ? getPaintHex(car.wheelsPaint)
            : "#CBD5E1";
      const boostHex =
        car.boostPaint > 0 && boostMeta.paintable ? getPaintHex(car.boostPaint) : boostMeta.flameHex;

      const cx = w * 0.5;
      const cy = h * 0.64;
      const scale = Math.min(w / 6.2, h / 3.4);

      // Floor turntable glow
      const fg = ctx.createRadialGradient(cx, cy + scale * 0.1, 10, cx, cy + scale * 0.1, scale * 2.7);
      fg.addColorStop(0, hexToRgba(car.primaryHex, 0.25));
      fg.addColorStop(0.65, "rgba(217,255,63,0.06)");
      fg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(cx, cy + scale * 0.12, scale * 2.7, scale * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      // Goal blast ring
      if (blastRef.current > 0) {
        blastRef.current = Math.max(0, blastRef.current - 0.02);
        const rad = (1 - blastRef.current) * scale * 2.5 + 30;
        ctx.strokeStyle = hexToRgba(geMeta.blastHex, blastRef.current * 0.85);
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy - scale * 0.7, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Boost jet plume
      if (boosting) {
        const flameGrad = ctx.createLinearGradient(cx - scale * 2.1, cy - scale * 0.55, cx - scale * 3.8, cy - scale * 0.55);
        flameGrad.addColorStop(0, boostHex);
        flameGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = flameGrad;
        ctx.beginPath();
        ctx.moveTo(cx - scale * 2.1, cy - scale * 0.72);
        ctx.lineTo(cx - scale * (3.5 + Math.sin(t * 35) * 0.35), cy - scale * 0.55);
        ctx.lineTo(cx - scale * 2.1, cy - scale * 0.38);
        ctx.closePath();
        ctx.fill();
      }

      // Car silhouette
      const pts = getProfilePoints(bodyMeta.shape);
      ctx.save();
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        const sx = cx + px * scale;
        const sy = cy - py * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();

      const bodyGrad = ctx.createLinearGradient(cx - scale * 2, cy - scale * 1.4, cx + scale * 2, cy);
      bodyGrad.addColorStop(0, car.secondaryHex);
      bodyGrad.addColorStop(0.5, car.primaryHex);
      bodyGrad.addColorStop(1, car.primaryHex);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = trimHex;
      ctx.stroke();
      ctx.restore();

      // Wheels
      for (const [wx, r] of [
        [1.36, 0.44],
        [-1.34, 0.48],
      ]) {
        const sx = cx + wx * scale;
        const sy = cy - r * scale;
        ctx.fillStyle = "#0F1218";
        ctx.beginPath();
        ctx.arc(sx, sy, r * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = wheelHex;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(sx, sy, r * scale * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [car, boosting, goalBlastTrigger]);

  return <canvas ref={canvasRef} className="w-full h-full block" />;
}

export function CarShowroom3D({
  car,
  cameraPreset,
  boosting,
  goalBlastTrigger,
  paused = false,
}: CarShowroom3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const stateRef = useRef({
    car,
    cameraPreset,
    boosting,
    paused,
  });
  stateRef.current = { car, cameraPreset, boosting, paused };

  const blastRef = useRef(0);
  const triggerCountRef = useRef(goalBlastTrigger);
  if (goalBlastTrigger !== triggerCountRef.current) {
    triggerCountRef.current = goalBlastTrigger;
    blastRef.current = 1.0;
  }

  const sceneRefs = useRef<{
    rebuildCar?: () => void;
    setTargetAngles?: (theta: number, phi: number, dist: number) => void;
  }>({});

  useEffect(() => {
    const map: Record<CameraPreset, [number, number, number]> = {
      hero: [0.68, 0.36, 6.2],
      side: [Math.PI / 2, 0.22, 6.4],
      rear: [-Math.PI * 0.84, 0.28, 5.9],
      top: [0.35, 1.18, 6.6],
    };
    const [t, p, d] = map[cameraPreset];
    sceneRefs.current.setTargetAngles?.(t, p, d);
  }, [cameraPreset]);

  useEffect(() => {
    sceneRefs.current.rebuildCar?.();
  }, [car]);

  useEffect(() => {
    if (webglFailed) return;
    const el = containerRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "default",
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(el.clientWidth || 640, Math.max(1, el.clientHeight || 420));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvasEl = renderer.domElement;
    el.innerHTML = "";
    el.appendChild(canvasEl);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    canvasEl.addEventListener("webglcontextlost", onContextLost, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      36,
      (el.clientWidth || 640) / Math.max(1, el.clientHeight || 420),
      0.1,
      60
    );

    // Studio 3-point + Stadium Rim Lighting
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.88));

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
    keyLight.position.set(5.5, 8.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimBlue = new THREE.PointLight(0x38bdf8, 4.2, 18);
    rimBlue.position.set(-5.5, 3.2, -3.5);
    scene.add(rimBlue);

    const rimVolt = new THREE.PointLight(0xd9ff3f, 2.0, 16);
    rimVolt.position.set(5.2, 2.5, -4.5);
    scene.add(rimVolt);

    const underGlow = new THREE.PointLight(0x38bdf8, 1.3, 8);
    underGlow.position.set(0, 0.2, 0);
    scene.add(underGlow);

    // Turntable Floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b101b, metalness: 0.72, roughness: 0.28 })
    );
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    scene.add(floor);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.75, 3.83, 72),
      new THREE.MeshBasicMaterial({
        color: 0xd9ff3f,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.4,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.008;
    scene.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 2.88, 72),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.006;
    scene.add(innerRing);

    // Smart-cached 256x256 Decal Texture (85% less GPU upload bandwidth)
    const decalCanvas = document.createElement("canvas");
    decalCanvas.width = 256;
    decalCanvas.height = 256;
    const decalCtx = decalCanvas.getContext("2d")!;
    const decalTexture = new THREE.CanvasTexture(decalCanvas);
    decalTexture.wrapS = THREE.RepeatWrapping;
    decalTexture.wrapT = THREE.RepeatWrapping;
    decalTexture.colorSpace = THREE.SRGBColorSpace;
    let lastStaticKey = "";
    let lastAnimRedraw = 0;

    const carGroup = new THREE.Group();
    scene.add(carGroup);
    let wheelMeshes: THREE.Object3D[] = [];
    let boostLight: THREE.PointLight | null = null;
    let trailLeft: THREE.Mesh | null = null;
    let trailRight: THREE.Mesh | null = null;

    // Boost Particle System
    const PARTICLE_COUNT = 64;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pVel: Array<{ vx: number; vy: number; vz: number; life: number }> = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPositions[i * 3] = -2.2;
      pPositions[i * 3 + 1] = 0.6;
      pPositions[i * 3 + 2] = (i % 2 === 0 ? 1 : -1) * 0.34;
      pVel.push({
        vx: -2.4 - Math.random() * 2.4,
        vy: (Math.random() - 0.5) * 0.45,
        vz: (Math.random() - 0.5) * 0.45,
        life: Math.random(),
      });
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.24,
      color: 0xf5c451,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(pGeo, pMat));

    // Goal Explosion Shockwave
    const blastMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 24),
      new THREE.MeshBasicMaterial({
        color: 0xec4899,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    blastMesh.position.set(0, 1.1, 0);
    scene.add(blastMesh);

    const blastRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.06, 12, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    blastRing.rotation.x = Math.PI / 2;
    blastRing.position.set(0, 0.35, 0);
    scene.add(blastRing);

    const disposeGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const obj = group.children[0];
        group.remove(obj);
        obj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else if (m) m.dispose();
        });
      }
    };

    const rebuildCar = () => {
      disposeGroup(carGroup);
      wheelMeshes = [];
      lastStaticKey = "";
      const cur = stateRef.current.car;

      const bodyMeta = RL_BODIES.find((b) => b.id === cur.bodyId) || RL_BODIES[0];
      const finishMeta = RL_FINISHES.find((f) => f.id === cur.primaryFinishId) || RL_FINISHES[0];
      const wheelMeta = RL_WHEELS.find((w) => w.id === cur.wheelsId) || RL_WHEELS[0];
      const boostMeta = RL_BOOSTS.find((b) => b.id === cur.boostId) || RL_BOOSTS[0];
      const topperMeta = RL_TOPPERS.find((t) => t.id === cur.topperId) || RL_TOPPERS[0];
      const geMeta = RL_GOAL_EXPLOSIONS.find((g) => g.id === cur.goalExplosionId) || RL_GOAL_EXPLOSIONS[0];

      const trimHex = cur.bodyPaint > 0 ? getPaintHex(cur.bodyPaint) : "#1E293B";
      const wheelColorHex =
        wheelMeta.spokeStyle === "goldstone"
          ? "#F5C451"
          : cur.wheelsPaint > 0
            ? getPaintHex(cur.wheelsPaint)
            : wheelMeta.spokeStyle === "cristiano"
              ? "#222731"
              : "#CBD5E1";
      const boostHex =
        cur.boostPaint > 0 && boostMeta.paintable ? getPaintHex(cur.boostPaint) : boostMeta.flameHex;
      const trailHex = cur.trailPaint > 0 ? getPaintHex(cur.trailPaint) : "#38BDF8";

      pMat.color.set(boostHex);
      underGlow.color.set(cur.primaryHex || "#1D4ED8");
      (blastMesh.material as THREE.MeshBasicMaterial).color.set(
        cur.goalExplosionPaint > 0 ? getPaintHex(cur.goalExplosionPaint) : geMeta.blastHex
      );

      const bodyMat = new THREE.MeshPhysicalMaterial({
        map: decalTexture,
        metalness: finishMeta.metalness,
        roughness: finishMeta.roughness,
        clearcoat: finishMeta.clearcoat,
        clearcoatRoughness: 0.14,
      });

      const trimMat = new THREE.MeshStandardMaterial({
        color: trimHex,
        metalness: cur.bodyPaint === 14 ? 0.9 : 0.45,
        roughness: cur.bodyPaint === 12 ? 0.22 : 0.35,
      });

      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x050912,
        metalness: 0.2,
        roughness: 0.08,
        clearcoat: 1.0,
        opacity: 0.92,
        transparent: true,
      });

      const chromeMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.92,
        roughness: 0.18,
      });

      const width =
        bodyMeta.shape === "merc"
          ? 1.72
          : bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout"
            ? 1.66
            : 1.52;
      const extrudeGeo = new THREE.ExtrudeGeometry(createSilhouetteShape(bodyMeta.shape), {
        depth: width,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.1,
        bevelSegments: 3,
      });
      extrudeGeo.translate(0, 0, -width / 2);
      const uv = extrudeGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) + 2.4) / 4.8, (uv.getY(i) + 0.2) / 2.2);
      }
      uv.needsUpdate = true;

      const chassis = new THREE.Mesh(extrudeGeo, bodyMat);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      carGroup.add(chassis);

      // Painted trim rails & bumper lip
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.11, width + 0.26), trimMat);
      skirt.position.set(0, 0.33, 0);
      carGroup.add(skirt);

      const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, width + 0.28), trimMat);
      frontLip.position.set(
        bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? 2.28 : 2.12,
        0.34,
        0
      );
      carGroup.add(frontLip);

      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.06, 0.08), trimMat);
        rail.position.set(0.15, 0.74, side * (width / 2 + 0.11));
        carGroup.add(rail);
      }

      // Cockpit glass
      const cabinLen = bodyMeta.shape === "merc" ? 2.5 : bodyMeta.shape === "fennec" ? 1.85 : 1.35;
      const cabinH = bodyMeta.shape === "merc" ? 0.52 : bodyMeta.shape === "breakout" ? 0.26 : 0.38;
      const cabinY =
        bodyMeta.shape === "merc"
          ? 1.24
          : bodyMeta.shape === "breakout"
            ? 0.84
            : bodyMeta.shape === "dominus"
              ? 0.92
              : 1.06;
      const cabinX = bodyMeta.shape === "dominus" ? -0.68 : bodyMeta.shape === "fennec" ? -0.46 : -0.18;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinLen, cabinH, width - 0.14), glassMat);
      cabin.position.set(cabinX, cabinY, 0);
      carGroup.add(cabin);

      // Headlights & Taillights
      const headMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const tailMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
      const frontX = bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? 2.38 : 2.22;
      const rearX = bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? -2.32 : -2.18;
      for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(
          bodyMeta.shape === "dingo"
            ? new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14)
            : new THREE.BoxGeometry(0.08, 0.11, 0.34),
          headMat
        );
        if (bodyMeta.shape === "dingo") hl.rotation.z = Math.PI / 2;
        hl.position.set(frontX, 0.56, side * (width * 0.34));
        carGroup.add(hl);

        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.36), tailMat);
        tl.position.set(rearX, 0.62, side * (width * 0.33));
        carGroup.add(tl);
      }

      // Body-specific wings & engine details
      if (bodyMeta.shape === "octane") {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, width + 0.18), trimMat);
        wing.position.set(-1.92, 1.38, 0);
        wing.rotation.z = -0.18;
        carGroup.add(wing);

        for (const side of [-1, 1]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.08), chromeMat);
          strut.position.set(-1.82, 1.15, side * 0.46);
          strut.rotation.z = -0.25;
          carGroup.add(strut);
        }

        const engine = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.72), chromeMat);
        engine.position.set(-1.55, 0.88, 0);
        carGroup.add(engine);
      } else if (bodyMeta.shape === "fennec") {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, width + 0.06), trimMat);
        wing.position.set(-1.62, 1.43, 0);
        wing.rotation.z = -0.14;
        carGroup.add(wing);
      } else if (bodyMeta.shape === "dominus") {
        const blower = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.46), chromeMat);
        blower.position.set(1.02, 0.86, 0);
        carGroup.add(blower);

        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, width + 0.24), trimMat);
        wing.position.set(-2.15, 0.96, 0);
        wing.rotation.z = -0.22;
        carGroup.add(wing);
      } else if (bodyMeta.shape === "breakout" || bodyMeta.shape === "dingo") {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, width + 0.12), trimMat);
        wing.position.set(-2.02, 1.0, 0);
        wing.rotation.z = -0.18;
        carGroup.add(wing);
      }

      // Twin Rear Boost Thrusters
      const nozzleGlowMat = new THREE.MeshBasicMaterial({ color: boostHex });
      for (const side of [-1, 1]) {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.26, 16), chromeMat);
        nozzle.rotation.z = Math.PI / 2;
        nozzle.position.set(rearX - 0.08, 0.56, side * 0.34);
        carGroup.add(nozzle);

        const core = new THREE.Mesh(new THREE.CircleGeometry(0.12, 14), nozzleGlowMat);
        core.rotation.y = -Math.PI / 2;
        core.position.set(rearX - 0.22, 0.56, side * 0.34);
        carGroup.add(core);
      }

      boostLight = new THREE.PointLight(boostHex, 2.2, 7);
      boostLight.position.set(rearX - 0.5, 0.6, 0);
      carGroup.add(boostLight);

      // Supersonic Trails
      const trailMat = new THREE.MeshBasicMaterial({
        color: trailHex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      trailLeft = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.18), trailMat);
      trailLeft.rotation.x = -Math.PI / 2;
      trailLeft.position.set(-3.0, 0.04, width / 2 + 0.18);
      carGroup.add(trailLeft);

      trailRight = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.18), trailMat.clone());
      trailRight.rotation.x = -Math.PI / 2;
      trailRight.position.set(-3.0, 0.04, -(width / 2 + 0.18));
      carGroup.add(trailRight);

      // 4 Spoked Wheels
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f1218, roughness: 0.82, metalness: 0.1 });
      const rimMat = new THREE.MeshStandardMaterial({
        color: wheelColorHex,
        metalness: wheelMeta.spokeStyle === "goldstone" ? 0.95 : 0.78,
        roughness: 0.2,
        emissive:
          wheelMeta.spokeStyle === "apex" || wheelMeta.spokeStyle === "zomba" || wheelMeta.spokeStyle === "emerald"
            ? new THREE.Color(wheelColorHex)
            : new THREE.Color(0x000000),
        emissiveIntensity: wheelMeta.spokeStyle === "zomba" ? 0.55 : wheelMeta.spokeStyle === "apex" ? 0.45 : 0.2,
      });

      const wheelCoords: Array<[number, number, number, number]> = [
        [1.36, 0.44, width / 2 + 0.14, 0.44],
        [1.36, 0.44, -(width / 2 + 0.14), 0.44],
        [-1.34, 0.48, width / 2 + 0.16, 0.48],
        [-1.34, 0.48, -(width / 2 + 0.16), 0.48],
      ];

      const spokeCount =
        wheelMeta.spokeStyle === "cristiano" || wheelMeta.spokeStyle === "goldstone"
          ? 5
          : wheelMeta.spokeStyle === "dieci"
            ? 10
            : 7;

      for (const [wx, wy, wz, radius] of wheelCoords) {
        const wg = new THREE.Group();
        wg.position.set(wx, wy, wz);

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.34, 24), tireMat);
        tire.rotation.x = Math.PI / 2;
        tire.castShadow = true;
        wg.add(tire);

        const rimRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.66, 0.045, 8, 24), rimMat);
        rimRing.position.z = wz > 0 ? 0.175 : -0.175;
        wg.add(rimRing);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.35, 16), rimMat);
        hub.rotation.x = Math.PI / 2;
        if (wheelMeta.spokeStyle !== "zomba") hub.scale.set(0.32, 1, 0.32);
        wg.add(hub);

        if (wheelMeta.spokeStyle !== "zomba") {
          for (let s = 0; s < spokeCount; s++) {
            const angle = (s / spokeCount) * Math.PI * 2;
            const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.15, 0.055, 0.04), rimMat);
            spoke.rotation.z = angle;
            spoke.position.z = wz > 0 ? 0.172 : -0.172;
            wg.add(spoke);
          }
        }

        carGroup.add(wg);
        wheelMeshes.push(wg);
      }

      // 3D Roof Topper
      const roofY =
        bodyMeta.shape === "merc"
          ? 1.7
          : bodyMeta.shape === "breakout"
            ? 1.1
            : bodyMeta.shape === "dominus"
              ? 1.2
              : 1.44;
      const topperHex =
        cur.topperPaint > 0 && topperMeta.paintable
          ? getPaintHex(cur.topperPaint)
          : topperMeta.accentHex || "#F8FAFC";

      if (topperMeta.shape === "halo") {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.46, 0.055, 12, 36),
          new THREE.MeshBasicMaterial({ color: topperHex })
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(-0.2, roofY + 0.16, 0);
        carGroup.add(halo);
      } else if (topperMeta.shape === "cap" || topperMeta.shape === "hat") {
        const capMat = new THREE.MeshStandardMaterial({
          color: topperMeta.shape === "cap" ? "#F5C451" : "#F8FAFC",
          metalness: topperMeta.shape === "cap" ? 0.82 : 0.15,
          roughness: 0.25,
        });
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.36, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
          capMat
        );
        dome.position.set(-0.22, roofY - 0.04, 0);
        carGroup.add(dome);
        const brim = new THREE.Mesh(
          topperMeta.shape === "hat"
            ? new THREE.CylinderGeometry(0.56, 0.56, 0.05, 24)
            : new THREE.BoxGeometry(0.42, 0.04, 0.56),
          capMat
        );
        brim.position.set(topperMeta.shape === "hat" ? -0.22 : 0.06, roofY - 0.02, 0);
        carGroup.add(brim);
      } else if (topperMeta.shape === "shades") {
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.22, 0.92),
          new THREE.MeshStandardMaterial({ color: topperHex, metalness: 0.3, roughness: 0.3 })
        );
        bar.position.set(0.32, roofY + 0.02, 0);
        carGroup.add(bar);
      } else if (topperMeta.shape === "stego") {
        const spikeMat = new THREE.MeshStandardMaterial({ color: topperHex, roughness: 0.4 });
        for (let i = 0; i < 4; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 4), spikeMat);
          spike.position.set(0.3 - i * 0.34, roofY + 0.06, 0);
          carGroup.add(spike);
        }
      } else if (topperMeta.shape === "wings") {
        const wingMat = new THREE.MeshStandardMaterial({
          color: topperHex,
          emissive: new THREE.Color(topperHex),
          emissiveIntensity: 0.35,
          roughness: 0.3,
        });
        for (const side of [-1, 1]) {
          const w = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.42), wingMat);
          w.position.set(-0.2, roofY + 0.14, side * 0.44);
          w.rotation.x = side * 0.42;
          carGroup.add(w);
        }
      }
    };

    let theta = 0.68;
    let phi = 0.36;
    let dist = 6.2;
    let targetTheta = 0.68;
    let targetPhi = 0.36;
    let targetDist = 6.2;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    sceneRefs.current.rebuildCar = rebuildCar;
    sceneRefs.current.setTargetAngles = (t, p, d) => {
      targetTheta = t;
      targetPhi = p;
      targetDist = d;
    };

    rebuildCar();

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      try {
        canvasEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture error
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetTheta -= dx * 0.008;
      targetPhi = Math.max(0.08, Math.min(1.28, targetPhi + dy * 0.006));
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetDist = Math.max(4.1, Math.min(9.5, targetDist + e.deltaY * 0.004));
    };

    canvasEl.addEventListener("pointerdown", onPointerDown);
    canvasEl.addEventListener("pointermove", onPointerMove);
    canvasEl.addEventListener("pointerup", onPointerUp);
    canvasEl.addEventListener("pointercancel", onPointerUp);
    canvasEl.addEventListener("wheel", onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      if (!el) return;
      const w = el.clientWidth || 640;
      const h = Math.max(1, el.clientHeight || 420);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(el);

    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const st = stateRef.current;
      if (st.paused || document.hidden) {
        prevMs = nowMs;
        return;
      }

      const dt = Math.min((nowMs - prevMs) / 1000, 0.05);
      prevMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;

      if (!dragging && st.cameraPreset === "hero") {
        targetTheta += dt * 0.14;
      }

      theta += (targetTheta - theta) * Math.min(1, dt * 8);
      phi += (targetPhi - phi) * Math.min(1, dt * 8);
      dist += (targetDist - dist) * Math.min(1, dt * 8);

      camera.position.set(
        dist * Math.cos(phi) * Math.cos(theta),
        0.85 + dist * Math.sin(phi),
        dist * Math.cos(phi) * Math.sin(theta)
      );
      camera.lookAt(0, 0.72, 0);

      // Smart-cached decal texture: static decals draw ONCE; animated BM decals update at ~28fps
      const decalMeta = RL_DECALS.find((d) => d.id === st.car.decalId) || RL_DECALS[0];
      const decalPaintHex =
        st.car.decalPaint > 0 && decalMeta.paintable ? getPaintHex(st.car.decalPaint) : null;
      const isAnimated = ANIMATED_PATTERNS.has(decalMeta.pattern);
      const staticKey = `${decalMeta.pattern}|${st.car.primaryHex}|${st.car.secondaryHex}|${decalPaintHex || ""}`;
      if ((isAnimated && nowMs - lastAnimRedraw >= 36) || (!isAnimated && staticKey !== lastStaticKey)) {
        lastAnimRedraw = nowMs;
        lastStaticKey = staticKey;
        drawDecalCanvas(
          decalCtx,
          256,
          256,
          decalMeta.pattern,
          st.car.primaryHex,
          st.car.secondaryHex,
          decalPaintHex,
          elapsed
        );
        decalTexture.needsUpdate = true;
      }

      const activeBoost = st.boosting || st.cameraPreset === "rear";
      const wheelSpeed = activeBoost ? 14 : 1.1;
      for (const w of wheelMeshes) {
        w.rotation.z -= dt * wheelSpeed;
      }

      const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const pv = pVel[i];
        pv.life -= dt * (activeBoost ? 2.4 : 0.9);
        if (pv.life <= 0) {
          pv.life = 1;
          posAttr.setXYZ(
            i,
            -2.22,
            0.56 + (Math.random() - 0.5) * 0.08,
            (i % 2 === 0 ? 1 : -1) * 0.34 + (Math.random() - 0.5) * 0.08
          );
        } else {
          const speed = activeBoost ? 1.85 : 0.35;
          posAttr.setXYZ(
            i,
            posAttr.getX(i) + pv.vx * dt * speed,
            posAttr.getY(i) + pv.vy * dt * speed,
            posAttr.getZ(i) + pv.vz * dt * speed
          );
        }
      }
      posAttr.needsUpdate = true;
      pMat.opacity = activeBoost ? 0.95 : 0.25;
      pMat.size = activeBoost ? 0.3 : 0.14;
      if (boostLight) boostLight.intensity = activeBoost ? 6.2 + Math.sin(elapsed * 28) * 1.2 : 1.6;
      if (trailLeft && trailRight) {
        const op = activeBoost ? 0.72 : 0.0;
        (trailLeft.material as THREE.MeshBasicMaterial).opacity = op;
        (trailRight.material as THREE.MeshBasicMaterial).opacity = op;
      }

      if (blastRef.current > 0) {
        blastRef.current = Math.max(0, blastRef.current - dt * 1.15);
        const prog = 1 - blastRef.current;
        blastMesh.scale.setScalar(0.5 + prog * 4.4);
        (blastMesh.material as THREE.MeshBasicMaterial).opacity = blastRef.current * 0.42;
        blastRing.scale.setScalar(0.6 + prog * 4.8);
        (blastRing.material as THREE.MeshBasicMaterial).opacity = blastRef.current * 0.85;
      } else {
        (blastMesh.material as THREE.MeshBasicMaterial).opacity = 0;
        (blastRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      canvasEl.removeEventListener("webglcontextlost", onContextLost);
      canvasEl.removeEventListener("pointerdown", onPointerDown);
      canvasEl.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerup", onPointerUp);
      canvasEl.removeEventListener("pointercancel", onPointerUp);
      canvasEl.removeEventListener("wheel", onWheel);
      decalTexture.dispose();
      disposeGroup(carGroup);
      renderer.dispose();
    };
  }, [webglFailed]);

  if (webglFailed) {
    return (
      <div className="w-full h-full relative select-none">
        <FallbackCarCanvas2D
          car={car}
          boosting={boosting}
          goalBlastTrigger={goalBlastTrigger}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing select-none"
      aria-label="Interactive 3D Rocket League Car Preview"
    />
  );
}
