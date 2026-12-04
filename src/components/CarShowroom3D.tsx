import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  getPaintHex,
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

function createSilhouetteShape(shapeType: "octane" | "fennec" | "dominus" | "breakout" | "merc" | "dingo"): THREE.Shape {
  const s = new THREE.Shape();
  if (shapeType === "fennec") {
    // Iconic boxy hatchback Fennec profile (X = length -2.15..+2.15, Y = height 0.25..1.38)
    s.moveTo(-2.12, 0.34);
    s.lineTo(2.1, 0.32);
    s.lineTo(2.15, 0.64);
    s.lineTo(1.78, 0.78);
    s.lineTo(0.86, 0.85);
    s.lineTo(0.28, 1.34);
    s.lineTo(-1.42, 1.35);
    s.lineTo(-1.98, 1.02);
    s.lineTo(-2.14, 0.56);
    s.closePath();
    return s;
  }
  if (shapeType === "dominus") {
    // Long low flat American muscle Dominus silhouette
    s.moveTo(-2.28, 0.32);
    s.lineTo(2.3, 0.3);
    s.lineTo(2.32, 0.62);
    s.lineTo(2.18, 0.73);
    s.lineTo(0.45, 0.77);
    s.lineTo(-0.18, 1.12);
    s.lineTo(-1.32, 1.1);
    s.lineTo(-2.05, 0.8);
    s.lineTo(-2.28, 0.76);
    s.closePath();
    return s;
  }
  if (shapeType === "breakout") {
    // Sleek ultra-low supercar wedge Breakout silhouette
    s.moveTo(-2.32, 0.28);
    s.lineTo(2.36, 0.26);
    s.lineTo(2.34, 0.48);
    s.lineTo(0.55, 0.72);
    s.lineTo(-0.12, 1.02);
    s.lineTo(-1.4, 0.98);
    s.lineTo(-2.26, 0.72);
    s.closePath();
    return s;
  }
  if (shapeType === "merc") {
    // Tall Battle-Bus Merc van silhouette
    s.moveTo(-2.16, 0.36);
    s.lineTo(2.12, 0.34);
    s.lineTo(2.18, 0.92);
    s.lineTo(1.62, 1.04);
    s.lineTo(1.22, 1.62);
    s.lineTo(-1.86, 1.62);
    s.lineTo(-2.12, 1.36);
    s.lineTo(-2.18, 0.62);
    s.closePath();
    return s;
  }
  if (shapeType === "dingo") {
    // Classic sharp coupe rally Dingo silhouette
    s.moveTo(-2.18, 0.32);
    s.lineTo(2.2, 0.32);
    s.lineTo(2.22, 0.68);
    s.lineTo(1.05, 0.78);
    s.lineTo(0.46, 1.24);
    s.lineTo(-1.08, 1.24);
    s.lineTo(-1.62, 0.84);
    s.lineTo(-2.18, 0.78);
    s.closePath();
    return s;
  }
  // Default: Iconic Octane wedge nose + curved cabin + stepped rear engine deck
  s.moveTo(-2.08, 0.34);
  s.lineTo(2.18, 0.28);
  s.lineTo(2.18, 0.5);
  s.lineTo(1.12, 0.78);
  s.lineTo(0.45, 1.28);
  s.lineTo(-0.62, 1.32);
  s.lineTo(-1.35, 1.02);
  s.lineTo(-2.02, 0.95);
  s.lineTo(-2.12, 0.56);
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
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, w, h);

  const accent = decalPaintHex || secondaryHex;

  if (pattern === "none") return;

  if (pattern === "interstellar") {
    // Deep animated cosmic nebula + drifting stars
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#050712");
    g.addColorStop(0.35 + 0.12 * Math.sin(t * 0.9), primaryHex);
    g.addColorStop(0.68 + 0.1 * Math.cos(t * 0.7), accent);
    g.addColorStop(1, secondaryHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Nebula cloud swirls
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 97 + t * 28) % (w + 140)) - 70;
      const cy = h * (0.2 + 0.6 * ((i * 37) % 10) / 10) + Math.sin(t + i) * 18;
      const rg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 110);
      rg.addColorStop(0, i % 2 === 0 ? accent + "99" : secondaryHex + "88");
      rg.addColorStop(1, "transparent");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }
    // Twinkling stars
    ctx.fillStyle = "#FFFFFF";
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 73.1 + t * 8) % w + w) % w;
      const sy = (i * 41.7) % h;
      const alpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.2 + i));
      ctx.globalAlpha = alpha;
      const sz = i % 7 === 0 ? 2.4 : 1.3;
      ctx.fillRect(sx, sy, sz, sz);
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (pattern === "mainframe") {
    // Dark rear fade into primary + glowing animated traveling circuit lines
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, secondaryHex);
    grad.addColorStop(0.45, primaryHex);
    grad.addColorStop(1, primaryHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    for (let row = 0; row < 10; row++) {
      const y = (row + 0.5) * (h / 10);
      const pulseX = ((t * 260 + row * 48) % (w + 180)) - 90;
      ctx.beginPath();
      ctx.moveTo(pulseX - 90, y);
      ctx.lineTo(pulseX + 70, y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    return;
  }

  if (pattern === "stipple") {
    ctx.fillStyle = "#080B12";
    ctx.fillRect(0, 0, w, h);
    const step = 18;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const wave = 0.5 + 0.5 * Math.sin(x * 0.03 - t * 3.5 + y * 0.015);
        const r = 1.5 + wave * 6.5;
        ctx.fillStyle = wave > 0.55 ? primaryHex : accent;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (pattern === "dissolver" || pattern === "tidal") {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, primaryHex);
    grad.addColorStop(1, secondaryHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y =
          (i * h) / 10 +
          Math.sin(x * 0.025 + t * 2.4 + i) * 24 +
          Math.cos(x * 0.015 - t * 1.8) * 14;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (pattern === "heatwave") {
    // Glowing flame trim around panel borders
    const edgeGlow = ctx.createRadialGradient(w / 2, h / 2, h * 0.16, w / 2, h / 2, w * 0.58);
    edgeGlow.addColorStop(0, primaryHex);
    edgeGlow.addColorStop(0.7, primaryHex);
    edgeGlow.addColorStop(1, accent);
    ctx.fillStyle = edgeGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = secondaryHex;
    ctx.lineWidth = 10 + Math.sin(t * 5) * 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    return;
  }

  if (pattern === "20xx") {
    const offset = (t * 80) % 64;
    for (let i = -h; i < w + h; i += 32) {
      ctx.fillStyle = (Math.floor(i / 32) % 2 === 0) ? primaryHex : accent;
      ctx.beginPath();
      ctx.moveTo(i + offset, 0);
      ctx.lineTo(i + 20 + offset, 0);
      ctx.lineTo(i + 20 - h * 0.6 + offset, h);
      ctx.lineTo(i - h * 0.6 + offset, h);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  if (pattern === "huntress") {
    ctx.fillStyle = "#06080E";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = 5;
    ctx.shadowColor = primaryHex;
    ctx.shadowBlur = 16;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = secondaryHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.3);
    ctx.lineTo(w, h * 0.3);
    ctx.moveTo(0, h * 0.7);
    ctx.lineTo(w, h * 0.7);
    ctx.stroke();
    ctx.shadowBlur = 0;
    return;
  }

  // Dune Racer / Shisa / RLCS bold geometric racing stripes
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, 0);
  ctx.lineTo(w * 0.36, 0);
  ctx.lineTo(w * 0.68, h);
  ctx.lineTo(w * 0.44, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = secondaryHex;
  ctx.beginPath();
  ctx.moveTo(w * 0.56, 0);
  ctx.lineTo(w * 0.66, 0);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.86, h);
  ctx.closePath();
  ctx.fill();
}

export function CarShowroom3D({
  car,
  cameraPreset,
  boosting,
  goalBlastTrigger,
  paused = false,
}: CarShowroom3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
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

  // Refs to live Three.js objects so prop changes update seamlessly without tearing down WebGL
  const sceneRefs = useRef<{
    rebuildCar?: () => void;
    setTargetAngles?: (theta: number, phi: number, dist: number) => void;
  }>({});

  // Sync camera preset smoothly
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

  // Rebuild car geometry/materials whenever loadout changes
  useEffect(() => {
    sceneRefs.current.rebuildCar?.();
  }, [car]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 640, el.clientHeight || 420);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      36,
      (el.clientWidth || 640) / Math.max(1, el.clientHeight || 420),
      0.1,
      60
    );

    // Studio 3-point + Stadium Rim Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5.5, 8.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimBlue = new THREE.PointLight(0x38bdf8, 4.5, 18);
    rimBlue.position.set(-5.5, 3.2, -3.5);
    scene.add(rimBlue);

    const rimVolt = new THREE.PointLight(0xd9ff3f, 2.2, 16);
    rimVolt.position.set(5.2, 2.5, -4.5);
    scene.add(rimVolt);

    const underGlow = new THREE.PointLight(0x38bdf8, 1.4, 8);
    underGlow.position.set(0, 0.2, 0);
    scene.add(underGlow);

    // Minimalist Studio Turntable Floor
    const floorGeo = new THREE.CylinderGeometry(4.4, 4.6, 0.12, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b101b,
      metalness: 0.72,
      roughness: 0.28,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(3.75, 3.83, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd9ff3f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.008;
    scene.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 2.88, 96),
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

    // Decal dynamic canvas texture
    const decalCanvas = document.createElement("canvas");
    decalCanvas.width = 512;
    decalCanvas.height = 512;
    const decalCtx = decalCanvas.getContext("2d")!;
    const decalTexture = new THREE.CanvasTexture(decalCanvas);
    decalTexture.wrapS = THREE.RepeatWrapping;
    decalTexture.wrapT = THREE.RepeatWrapping;
    decalTexture.colorSpace = THREE.SRGBColorSpace;

    // Car Root Group
    const carGroup = new THREE.Group();
    scene.add(carGroup);
    let wheelMeshes: THREE.Object3D[] = [];
    let boostLight: THREE.PointLight | null = null;
    let trailLeft: THREE.Mesh | null = null;
    let trailRight: THREE.Mesh | null = null;

    // Boost Particle System (twin rear exhaust plumes)
    const PARTICLE_COUNT = 72;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pVel: Array<{ vx: number; vy: number; vz: number; life: number }> = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPositions[i * 3] = -2.2;
      pPositions[i * 3 + 1] = 0.65;
      pPositions[i * 3 + 2] = (i % 2 === 0 ? 1 : -1) * 0.34;
      pVel.push({
        vx: -2.4 - Math.random() * 2.5,
        vy: (Math.random() - 0.5) * 0.5,
        vz: (Math.random() - 0.5) * 0.5,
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
    const boostPoints = new THREE.Points(pGeo, pMat);
    scene.add(boostPoints);

    // Goal Explosion Shockwave Sphere
    const blastMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 32),
      new THREE.MeshBasicMaterial({
        color: 0xec4899,
        transparent: true,
        opacity: 0,
        wireframe: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    blastMesh.position.set(0, 1.1, 0);
    scene.add(blastMesh);

    const blastRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.06, 16, 64),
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
          if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
          const m = (child as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else if (m) m.dispose();
        });
      }
    };

    const rebuildCar = () => {
      disposeGroup(carGroup);
      wheelMeshes = [];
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
      const boostHex = cur.boostPaint > 0 && boostMeta.paintable ? getPaintHex(cur.boostPaint) : boostMeta.flameHex;
      const trailHex = cur.trailPaint > 0 ? getPaintHex(cur.trailPaint) : "#38BDF8";

      pMat.color.set(boostHex);
      underGlow.color.set(cur.primaryHex);
      (blastMesh.material as THREE.MeshBasicMaterial).color.set(
        cur.goalExplosionPaint > 0 ? getPaintHex(cur.goalExplosionPaint) : geMeta.blastHex
      );

      // Materials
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

      // 1. Sculpted 3D Chassis Silhouette (ExtrudeGeometry centered on Z)
      const width =
        bodyMeta.shape === "merc"
          ? 1.72
          : bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout"
            ? 1.66
            : 1.52;
      const shape = createSilhouetteShape(bodyMeta.shape);
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.1,
        bevelSegments: 4,
      });
      extrudeGeo.translate(0, 0, -width / 2);
      // Scale UVs cleanly so decals wrap across hood & flanks nicely
      const uv = extrudeGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) + 2.4) / 4.8, (uv.getY(i) + 0.2) / 2.2);
      }
      uv.needsUpdate = true;

      const chassis = new THREE.Mesh(extrudeGeo, bodyMat);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      carGroup.add(chassis);

      // 2. Painted Body Trim (side skirts, front lip, fender rails — exact RL painted body look!)
      const skirtGeo = new THREE.BoxGeometry(3.9, 0.11, width + 0.26);
      const skirt = new THREE.Mesh(skirtGeo, trimMat);
      skirt.position.set(0, 0.33, 0);
      skirt.castShadow = true;
      carGroup.add(skirt);

      const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, width + 0.28), trimMat);
      frontLip.position.set(bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? 2.28 : 2.12, 0.34, 0);
      carGroup.add(frontLip);

      // Painted roof & fender trim bars
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.06, 0.08), trimMat);
        rail.position.set(0.15, 0.74, side * (width / 2 + 0.11));
        carGroup.add(rail);
      }

      // 3. Tinted Cockpit Windshield & Side Windows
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

      // 4. Headlights & Glowing Taillights
      const headMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const tailMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
      const frontX = bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? 2.38 : 2.22;
      const rearX = bodyMeta.shape === "dominus" || bodyMeta.shape === "breakout" ? -2.32 : -2.18;
      for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(
          bodyMeta.shape === "dingo"
            ? new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16)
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

      // 5. Iconic Body-Specific Spoilers & Engine Details
      if (bodyMeta.shape === "octane") {
        // Curved Octane Spoiler + Twin Struts + Exposed Engine Block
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
        // Fennec Roof Edge Wing
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, width + 0.06), trimMat);
        wing.position.set(-1.62, 1.43, 0);
        wing.rotation.z = -0.14;
        carGroup.add(wing);
      } else if (bodyMeta.shape === "dominus") {
        // Dominus Dual Hood Blowers + Wide Rear Lip Spoiler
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

      // 6. Twin Rear Rocket Boost Thruster Nozzles
      const nozzleGlowMat = new THREE.MeshBasicMaterial({ color: boostHex });
      for (const side of [-1, 1]) {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.26, 20), chromeMat);
        nozzle.rotation.z = Math.PI / 2;
        nozzle.position.set(rearX - 0.08, 0.56, side * 0.34);
        carGroup.add(nozzle);

        const core = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), nozzleGlowMat);
        core.rotation.y = -Math.PI / 2;
        core.position.set(rearX - 0.22, 0.56, side * 0.34);
        carGroup.add(core);
      }

      boostLight = new THREE.PointLight(boostHex, 2.2, 7);
      boostLight.position.set(rearX - 0.5, 0.6, 0);
      carGroup.add(boostLight);

      // Supersonic Trails behind rear tires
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

      // 7. 4 Detailed Rocket League Wheels (Tire + Painted Rim + Spokes)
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

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.34, 28), tireMat);
        tire.rotation.x = Math.PI / 2;
        tire.castShadow = true;
        wg.add(tire);

        const rimRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.66, 0.045, 10, 28), rimMat);
        rimRing.position.z = wz > 0 ? 0.175 : -0.175;
        wg.add(rimRing);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.35, 20), rimMat);
        hub.rotation.x = Math.PI / 2;
        if (wheelMeta.spokeStyle !== "zomba") {
          hub.scale.set(0.32, 1, 0.32);
        }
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

      // 8. 3D Topper on Roof
      const roofY =
        bodyMeta.shape === "merc"
          ? 1.7
          : bodyMeta.shape === "breakout"
            ? 1.1
            : bodyMeta.shape === "dominus"
              ? 1.2
              : 1.44;
      const topperHex = cur.topperPaint > 0 && topperMeta.paintable ? getPaintHex(cur.topperPaint) : topperMeta.accentHex || "#F8FAFC";

      if (topperMeta.shape === "halo") {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.46, 0.055, 16, 48),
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
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
        dome.position.set(-0.22, roofY - 0.04, 0);
        carGroup.add(dome);
        const brim = new THREE.Mesh(
          topperMeta.shape === "hat"
            ? new THREE.CylinderGeometry(0.56, 0.56, 0.05, 28)
            : new THREE.BoxGeometry(0.42, 0.04, 0.56),
          capMat
        );
        brim.position.set(topperMeta.shape === "hat" ? -0.22 : 0.06, roofY - 0.02, 0);
        carGroup.add(brim);
      } else if (topperMeta.shape === "shades") {
        const shadeMat = new THREE.MeshStandardMaterial({ color: topperHex, metalness: 0.3, roughness: 0.3 });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.92), shadeMat);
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

    // Orbit Camera Controls with silky spring inertia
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
      renderer.domElement.setPointerCapture(e.pointerId);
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

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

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
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const st = stateRef.current;
      if (st.paused || document.hidden) return;

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // Gentle turntable drift when not dragging
      if (!dragging && st.cameraPreset === "hero") {
        targetTheta += dt * 0.14;
      }

      // Smooth damped camera orbit
      theta += (targetTheta - theta) * Math.min(1, dt * 8);
      phi += (targetPhi - phi) * Math.min(1, dt * 8);
      dist += (targetDist - dist) * Math.min(1, dt * 8);

      camera.position.set(
        dist * Math.cos(phi) * Math.cos(theta),
        0.85 + dist * Math.sin(phi),
        dist * Math.cos(phi) * Math.sin(theta)
      );
      camera.lookAt(0, 0.72, 0);

      // Update animated decal canvas
      const decalMeta = RL_DECALS.find((d) => d.id === st.car.decalId) || RL_DECALS[0];
      const decalPaintHex = st.car.decalPaint > 0 && decalMeta.paintable ? getPaintHex(st.car.decalPaint) : null;
      drawDecalCanvas(
        decalCtx,
        512,
        512,
        decalMeta.pattern,
        st.car.primaryHex,
        st.car.secondaryHex,
        decalPaintHex,
        elapsed
      );
      decalTexture.needsUpdate = true;

      // Spin wheels + animate boost jet particles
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
      if (boostLight) boostLight.intensity = activeBoost ? 6.5 + Math.sin(elapsed * 28) * 1.4 : 1.6;
      if (trailLeft && trailRight) {
        const op = activeBoost ? 0.72 : 0.0;
        (trailLeft.material as THREE.MeshBasicMaterial).opacity = op;
        (trailRight.material as THREE.MeshBasicMaterial).opacity = op;
      }

      // Goal Explosion Shockwave Animation
      if (blastRef.current > 0) {
        blastRef.current = Math.max(0, blastRef.current - dt * 1.15);
        const prog = 1 - blastRef.current;
        const sc = 0.5 + prog * 4.4;
        blastMesh.scale.setScalar(sc);
        (blastMesh.material as THREE.MeshBasicMaterial).opacity = blastRef.current * 0.42;
        blastRing.scale.setScalar(0.6 + prog * 4.8);
        (blastRing.material as THREE.MeshBasicMaterial).opacity = blastRef.current * 0.85;
      } else {
        (blastMesh.material as THREE.MeshBasicMaterial).opacity = 0;
        (blastRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      decalTexture.dispose();
      disposeGroup(carGroup);
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing select-none"
      aria-label="Interactive 3D Rocket League Car Preview"
    />
  );
}
