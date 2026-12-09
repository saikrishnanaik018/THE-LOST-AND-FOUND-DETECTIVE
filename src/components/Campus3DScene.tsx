import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Navigation,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { CAMPUS_ZONES, findNearestZone, type CampusZone } from '../data/campusZones';
import { gpsToWorldXZ, worldXZToGps } from '../agents/locationLogic';
import type { DetectiveItem, DetectiveMatch, LiveLocationState } from '../types';

type CameraPreset = 'overview' | 'isometric' | 'top';

interface Campus3DSceneProps {
  mode: 'explore' | 'pin-drop';
  items?: DetectiveItem[];
  matches?: DetectiveMatch[];
  selectedZoneId?: string | null;
  onSelectZone?: (zone: CampusZone) => void;
  pinCoords?: { latitude: number; longitude: number } | null;
  onDropPin?: (coords: { latitude: number; longitude: number; zone: CampusZone }) => void;
  liveLocation?: LiveLocationState;
  onToggleLiveLocation?: () => void;
  compact?: boolean;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [0, 19.5, 24], target: [0, 1.2, 0] },
  isometric: { pos: [20, 16, 20], target: [0, 1.0, 0] },
  top: { pos: [0, 32, 0.01], target: [0, 0, 0] },
};

// Preallocated reusable scratch math objects (zero-GC in animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function createGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian honed basalt base
  ctx.fillStyle = '#0c0d12';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural stone tile gradient + brushed gold inlay lines
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Secondary micro mortar seams
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let i = 32; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Natural honed mineral speckle
  for (let i = 0; i < 520; i++) {
    const px = (i * 73) % 512;
    const py = (i * 139) % 512;
    ctx.fillStyle = i % 9 === 0 ? 'rgba(212, 175, 55, 0.12)' : 'rgba(148, 163, 184, 0.08)';
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBuildingFacadeTexture(maxAnisotropy: number, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Dark bronze-obsidian cladding
  ctx.fillStyle = '#121319';
  ctx.fillRect(0, 0, 256, 256);

  // Architectural floor spandrels
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = '#0a0b0f';
    ctx.fillRect(0, y, 256, 5);
    ctx.fillStyle = 'rgba(212, 175, 55, 0.18)';
    ctx.fillRect(0, y + 5, 256, 1.5);
  }

  // Illuminated architectural warm-gold office/study window bays
  const cols = 8;
  const rows = 7;
  const padX = 7;
  const padY = 9;
  const winW = 256 / cols - padX * 2;
  const winH = 32 - padY - 4;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = ((r * 13 + c * 7 + seed * 19) % 11) / 11;
      const x = c * (256 / cols) + padX;
      const y = r * 32 + padY + 12;

      if (hash > 0.34) {
        const grad = ctx.createLinearGradient(x, y, x, y + winH);
        if (hash > 0.78) {
          grad.addColorStop(0, '#fef08a');
          grad.addColorStop(1, '#d97706');
        } else {
          grad.addColorStop(0, '#f59e0b');
          grad.addColorStop(1, '#78350f');
        }
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = '#1c1f2b';
      }
      ctx.fillRect(x, y, winW, winH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompositeBuildingGroup(
  zone: CampusZone,
  shadowTex: THREE.CanvasTexture,
  facadeTex: THREE.CanvasTexture
): THREE.Group {
  const group = new THREE.Group();
  const { x, z } = gpsToWorldXZ(zone.latitude, zone.longitude);
  group.position.set(x, 0, z);
  group.userData = { zoneId: zone.id, kind: 'building' };

  const palettes: Record<
    CampusZone['buildingType'],
    { roof: number; accent: number; h: number }
  > = {
    library: { roof: 0x18181f, accent: 0xf59e0b, h: 3.3 },
    pavilion: { roof: 0x14151c, accent: 0xfbbf24, h: 3.85 },
    quad: { roof: 0x1b1c24, accent: 0xd4af37, h: 2.85 },
    cafeteria: { roof: 0x14171c, accent: 0x10b981, h: 2.45 },
    transit: { roof: 0x151720, accent: 0xf59e0b, h: 2.35 },
    athletics: { roof: 0x161822, accent: 0xfde047, h: 3.45 },
  };
  const pal = palettes[zone.buildingType];

  // 1. Soft obsidian ground ambient shadow disc
  const contactDisc = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 24),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 })
  );
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.015;
  group.add(contactDisc);

  // 2. Honed granite stepped plinth
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x1d1e26,
    roughness: 0.72,
    metalness: 0.25,
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.28, 3.3), plinthMat);
  plinth.position.y = 0.14;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // 3. Illuminated architectural curtain-wall tower
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: facadeTex,
    emissive: 0xffb74d,
    emissiveMap: facadeTex,
    emissiveIntensity: 0.48,
    roughness: 0.42,
    metalness: 0.35,
  });
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(3.25, pal.h, 2.55), wallMat);
  mainBody.position.y = 0.28 + pal.h / 2;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // 4. Reflective obsidian-bronze glazed atrium wing
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c1917,
    emissive: 0x78350f,
    emissiveIntensity: 0.18,
    roughness: 0.12,
    metalness: 0.45,
    clearcoat: 1.0,
  });
  const atrium = new THREE.Mesh(new THREE.BoxGeometry(1.42, pal.h * 0.74, 2.78), glassMat);
  atrium.position.set(0.58, 0.28 + (pal.h * 0.74) / 2, 0);
  atrium.castShadow = true;
  group.add(atrium);

  // 5. Roof slab + brushed metallic gold cornice band
  const roofMat = new THREE.MeshStandardMaterial({
    color: pal.roof,
    roughness: 0.36,
    metalness: 0.6,
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 2.9), roofMat);
  roof.position.y = 0.28 + pal.h + 0.1;
  roof.castShadow = true;
  group.add(roof);

  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    emissive: 0x92400e,
    emissiveIntensity: 0.2,
    roughness: 0.22,
    metalness: 0.92,
  });
  const goldCornice = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.08, 2.98), goldTrimMat);
  goldCornice.position.y = 0.28 + pal.h + 0.22;
  group.add(goldCornice);

  // 6. Smart Locker kiosk side annex with illuminated amber terminal display
  const lockerMat = new THREE.MeshStandardMaterial({
    color: 0x18181f,
    roughness: 0.32,
    metalness: 0.75,
  });
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.02, 0.66), lockerMat);
  kiosk.position.set(-1.46, 0.28 + 0.51, 1.2);
  group.add(kiosk);

  const kioskScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.28, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  kioskScreen.position.set(-1.46, 0.28 + 0.64, 1.54);
  group.add(kioskScreen);

  // 7. Brushed gold rooftop spire & beacon tip
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.05, 12), goldTrimMat);
  spire.position.set(0, 0.28 + pal.h + 0.74, 0);
  group.add(spire);

  const beaconTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 12),
    new THREE.MeshBasicMaterial({ color: pal.accent })
  );
  beaconTip.position.set(0, 0.28 + pal.h + 1.3, 0);
  beaconTip.name = 'roof-strobe';
  group.add(beaconTip);

  // 8. Ground zone halo ring
  const haloMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    emissive: pal.accent,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.6,
  });
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.055, 12, 40), haloMat);
  haloRing.rotation.x = Math.PI / 2;
  haloRing.position.y = 0.06;
  haloRing.name = 'zone-halo';
  group.add(haloRing);

  return group;
}

function buildItemBeaconGroup(
  item: DetectiveItem,
  shadowTex: THREE.CanvasTexture
): THREE.Group {
  const group = new THREE.Group();
  const { x, z } = gpsToWorldXZ(item.latitude, item.longitude);
  const angleOffset = ((item.id % 7) / 7) * Math.PI * 2;
  group.position.set(x + Math.cos(angleOffset) * 0.85, 0, z + Math.sin(angleOffset) * 0.85);

  const colorHex =
    item.status === 'recovered'
      ? 0x10b981
      : item.status === 'disputed'
      ? 0xf43f5e
      : item.type === 'lost'
      ? 0xf59e0b
      : 0xfde047;

  // 1. Soft contact disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.78, 16),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // 2. Obsidian + gold collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.34, 0.24, 16),
    new THREE.MeshStandardMaterial({ color: 0x18181f, roughness: 0.3, metalness: 0.8 })
  );
  collar.position.y = 0.12;
  group.add(collar);

  // 3. Brushed brass stem mast
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.048, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.22, metalness: 0.9 })
  );
  mast.position.y = 2.0;
  group.add(mast);

  // 4. Floating faceted gemstone beacon
  const gemMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.72,
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 1.0,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), gemMat);
  gem.position.y = 4.38;
  gem.name = 'beacon-gem';
  group.add(gem);

  // 5. Brushed gold gyroscopic orbital ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.035, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.88,
    })
  );
  ring.position.y = 4.38;
  ring.rotation.x = Math.PI / 3;
  ring.name = 'beacon-ring';
  group.add(ring);

  group.userData = { zoneId: item.locationZone, phase: item.id * 0.9 };
  return group;
}

function buildPatrolDroneGroup(phaseOffset: number): THREE.Group {
  const drone = new THREE.Group();
  drone.userData = { phaseOffset };

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x16161d,
    roughness: 0.3,
    metalness: 0.82,
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.2,
    metalness: 0.92,
  });
  const rotorMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });

  // Central fuselage + golden optical scanner dome
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.42), chassisMat);
  drone.add(hull);

  const sensorPod = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  sensorPod.position.y = -0.1;
  drone.add(sensorPod);

  // 4 rotor arms + spinning rotor blades
  const offsets: [number, number][] = [
    [0.44, 0.36],
    [-0.44, 0.36],
    [0.44, -0.36],
    [-0.44, -0.36],
  ];
  offsets.forEach(([ox, oz], idx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.1), goldAccentMat);
    arm.position.set(ox * 0.72, 0.04, oz * 0.72);
    drone.add(arm);

    const blade = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.24, 14), rotorMat);
    blade.rotation.x = -Math.PI / 2;
    blade.position.set(ox, 0.11, oz);
    blade.name = `rotor-${idx}`;
    drone.add(blade);
  });

  return drone;
}

export const Campus3DScene: React.FC<Campus3DSceneProps> = ({
  mode,
  items = [],
  matches = [],
  selectedZoneId,
  onSelectZone,
  pinCoords,
  onDropPin,
  liveLocation,
  onToggleLiveLocation,
  compact = false,
}) => {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const [dockCollapsed, setDockCollapsed] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) setDockCollapsed(true);
    };
    sync(mq);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [motionPaused, setMotionPaused] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [hoveredZoneLabel, setHoveredZoneLabel] = useState<string | null>(null);
  const hoveredZoneIdRef = useRef<string | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Stable refs so React prop changes never tear down WebGL
  const propsRef = useRef({
    mode,
    selectedZoneId,
    onSelectZone,
    onDropPin,
    motionPaused,
    autoOrbit,
  });
  propsRef.current = {
    mode,
    selectedZoneId,
    onSelectZone,
    onDropPin,
    motionPaused,
    autoOrbit,
  };

  const sceneHandlesRef = useRef<{
    scene: THREE.Scene;
    dynamicGroup: THREE.Group;
    liveUserGroup: THREE.Group;
    droppedPinGroup: THREE.Group;
    radarSweep: THREE.Mesh;
    drones: THREE.Group[];
    fountainRipples: THREE.Mesh[];
    couriers: Array<{ mesh: THREE.Mesh; speed: number; offset: number }>;
    walkwayCurve: THREE.CatmullRomCurve3;
    motes: THREE.Points;
    moteBasePositions: Float32Array;
    shadowTex: THREE.CanvasTexture;
    cameraGoalPos: THREE.Vector3 | null;
    cameraGoalTarget: THREE.Vector3 | null;
    buildingGroups: Map<string, THREE.Group>;
    interactables: THREE.Object3D[];
    curveObjects: Array<{
      curve: THREE.QuadraticBezierCurve3;
      runner: THREE.Mesh;
      speed: number;
      offset: number;
    }>;
    beaconGroups: THREE.Group[];
  } | null>(null);

  // One-time WebGL mount
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 420);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070709);
    scene.fog = new THREE.FogExp2(0x070709, 0.022);

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 800) / (container.clientHeight || 420),
      0.1,
      220
    );
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 54;
    controls.target.set(...CAMERA_PRESETS.overview.target);

    // 3-Point Warm Golden-Dusk Architectural Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x8fa3c7, 0x2b1e0a, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffcf70, 2.35);
    keyLight.position.set(18, 28, 16);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -26;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 26;
    keyLight.shadow.camera.bottom = -26;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.05);
    rimLight.position.set(-20, 14, -18);
    scene.add(rimLight);

    // Central courtyard warm amber beacon fill
    const plazaLight = new THREE.PointLight(0xfbbf24, 2.2, 24, 1.4);
    plazaLight.position.set(0, 4.5, 0);
    scene.add(plazaLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const groundTex = createGroundTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    const facadeTextures: THREE.CanvasTexture[] = [];

    // Honed Obsidian Basalt Plaza Ground (reflects RoomEnvironment & golden lights)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: groundTex,
        roughness: 0.34,
        metalness: 0.28,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Central Architectural Reflecting Water Fountain Pool at (0, 0, 0)
    const fountainGroup = new THREE.Group();
    const basinOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.4, 0.26, 40),
      new THREE.MeshStandardMaterial({ color: 0x16171f, roughness: 0.45, metalness: 0.5 })
    );
    basinOuter.position.y = 0.13;
    fountainGroup.add(basinOuter);

    const goldCoping = new THREE.Mesh(
      new THREE.TorusGeometry(3.15, 0.075, 12, 48),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.2, metalness: 0.92 })
    );
    goldCoping.rotation.x = Math.PI / 2;
    goldCoping.position.y = 0.27;
    fountainGroup.add(goldCoping);

    const waterMirror = new THREE.Mesh(
      new THREE.CircleGeometry(3.02, 40),
      new THREE.MeshPhysicalMaterial({
        color: 0x09131c,
        roughness: 0.05,
        metalness: 0.38,
        clearcoat: 1.0,
      })
    );
    waterMirror.rotation.x = -Math.PI / 2;
    waterMirror.position.y = 0.27;
    fountainGroup.add(waterMirror);

    const centerSculpture = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.38, 1.35, 16),
      new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        emissive: 0x92400e,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.92,
      })
    );
    centerSculpture.position.y = 0.72;
    fountainGroup.add(centerSculpture);

    const fountainRipples: THREE.Mesh[] = [];
    for (let r = 0; r < 2; r++) {
      const ripple = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.64, 36),
        new THREE.MeshBasicMaterial({
          color: 0xfde68a,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = 0.285;
      fountainGroup.add(ripple);
      fountainRipples.push(ripple);
    }
    scene.add(fountainGroup);

    // Raised Brushed-Gold Edged Campus Quad Walkways
    const walkPoints = CAMPUS_ZONES.map((z) => {
      const w = gpsToWorldXZ(z.latitude, z.longitude);
      return new THREE.Vector3(w.x, 0.045, w.z);
    });
    walkPoints.push(walkPoints[0].clone());
    const walkwayCurve = new THREE.CatmullRomCurve3(walkPoints, true);
    const walkwayGeo = new THREE.TubeGeometry(walkwayCurve, 84, 0.36, 6, true);
    walkwayGeo.scale(1, 0.14, 1);
    const walkwayMesh = new THREE.Mesh(
      walkwayGeo,
      new THREE.MeshStandardMaterial({
        color: 0x3b321c,
        emissive: 0x78350f,
        emissiveIntensity: 0.18,
        roughness: 0.45,
        metalness: 0.68,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    scene.add(walkwayMesh);

    // Moving Golden Courier / Student Light Nodes along the Walkway Spline
    const couriers: Array<{ mesh: THREE.Mesh; speed: number; offset: number }> = [];
    const courierGeo = new THREE.SphereGeometry(0.17, 10, 10);
    const courierMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let c = 0; c < 6; c++) {
      const cMesh = new THREE.Mesh(courierGeo, courierMat);
      cMesh.position.y = 0.35;
      scene.add(cMesh);
      couriers.push({ mesh: cMesh, speed: 0.032 + (c % 3) * 0.008, offset: c / 6 });
    }

    // Instanced Campus Streetlamps along Perimeter Quad
    const lampCount = 10;
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.06, 2.2, 8);
    poleGeo.translate(0, 1.1, 0);
    const globeGeo = new THREE.SphereGeometry(0.16, 10, 10);
    globeGeo.translate(0, 2.25, 0);
    const poleMesh = new THREE.InstancedMesh(
      poleGeo,
      new THREE.MeshStandardMaterial({ color: 0x262420, roughness: 0.35, metalness: 0.8 }),
      lampCount
    );
    const globeMesh = new THREE.InstancedMesh(
      globeGeo,
      new THREE.MeshBasicMaterial({ color: 0xfde68a }),
      lampCount
    );
    const lampDummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      walkwayCurve.getPointAt(i / lampCount, _vecA);
      lampDummy.position.set(_vecA.x * 0.82, 0, _vecA.z * 0.82);
      lampDummy.updateMatrix();
      poleMesh.setMatrixAt(i, lampDummy.matrix);
      globeMesh.setMatrixAt(i, lampDummy.matrix);
    }
    poleMesh.computeBoundingSphere();
    globeMesh.computeBoundingSphere();
    scene.add(poleMesh, globeMesh);

    // Perimeter Nocturnal Evergreens via InstancedMesh
    const treeCount = 32;
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.19, 1.1, 8);
    trunkGeo.translate(0, 0.55, 0);
    const crownGeo = new THREE.DodecahedronGeometry(0.75, 1);
    crownGeo.translate(0, 1.55, 0);
    const trunkMesh = new THREE.InstancedMesh(
      trunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.9 }),
      treeCount
    );
    const crownMesh = new THREE.InstancedMesh(
      crownGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }),
      treeCount
    );
    const treeDummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const theta = (i / treeCount) * Math.PI * 2;
      const rx = 21.5 + ((i * 19) % 7);
      const rz = 15.5 + ((i * 23) % 6);
      const scale = 0.85 + ((i * 17) % 30) / 100;
      treeDummy.position.set(Math.cos(theta) * rx, 0, Math.sin(theta) * rz);
      treeDummy.scale.setScalar(scale);
      treeDummy.updateMatrix();
      trunkMesh.setMatrixAt(i, treeDummy.matrix);
      crownMesh.setMatrixAt(i, treeDummy.matrix);
      tint.setHSL(0.36 + ((i % 5) - 2) * 0.015, 0.35, 0.14 + (i % 3) * 0.03);
      crownMesh.setColorAt(i, tint);
    }
    trunkMesh.computeBoundingSphere();
    crownMesh.computeBoundingSphere();
    scene.add(trunkMesh, crownMesh);

    // Animated Volumetric Golden Radar Sweep Ring
    const radarGeo = new THREE.RingGeometry(3.2, 20.0, 48, 1, 0, Math.PI / 5);
    const radarMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const radarSweep = new THREE.Mesh(radarGeo, radarMat);
    radarSweep.rotation.x = -Math.PI / 2;
    radarSweep.position.y = 0.06;
    scene.add(radarSweep);

    // 2 Autonomous Campus Security Patrol Quad-Drones
    const drones = [buildPatrolDroneGroup(0), buildPatrolDroneGroup(Math.PI)];
    drones.forEach((d) => scene.add(d));

    // Atmospheric Floating Golden Dust/Data Motes
    const moteCount = 130;
    const motePositions = new Float32Array(moteCount * 3);
    const moteBasePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const mx = ((i * 37) % 44) - 22;
      const my = 0.8 + ((i * 29) % 80) / 10;
      const mz = ((i * 53) % 34) - 17;
      motePositions[i * 3] = mx;
      motePositions[i * 3 + 1] = my;
      motePositions[i * 3 + 2] = mz;
      moteBasePositions[i * 3] = mx;
      moteBasePositions[i * 3 + 1] = my;
      moteBasePositions[i * 3 + 2] = mz;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: 0xfde68a,
        size: 0.14,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    scene.add(motes);

    // Composite Architectural Campus Buildings
    const buildingGroups = new Map<string, THREE.Group>();
    const interactables: THREE.Object3D[] = [];
    CAMPUS_ZONES.forEach((zone, idx) => {
      const fTex = createBuildingFacadeTexture(maxAniso, idx + 1);
      facadeTextures.push(fTex);
      const bGroup = buildCompositeBuildingGroup(zone, shadowTex, fTex);
      scene.add(bGroup);
      buildingGroups.set(zone.id, bGroup);
      interactables.push(bGroup);
    });

    // Dynamic group for items + match tubes
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    // Composite 3D Live User Location Beacon
    const liveUserGroup = new THREE.Group();
    liveUserGroup.visible = false;
    const accuracyRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.32, 32),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    accuracyRing.rotation.x = -Math.PI / 2;
    accuracyRing.position.y = 0.08;
    accuracyRing.name = 'live-accuracy-ring';
    const userBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.6, 0.25, 20),
      new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.3, metalness: 0.7 })
    );
    userBase.position.y = 0.125;
    const userBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshPhysicalMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 0.85,
        roughness: 0.12,
        clearcoat: 1.0,
      })
    );
    userBeacon.position.y = 1.65;
    userBeacon.name = 'live-user-beacon';
    liveUserGroup.add(accuracyRing, userBase, userBeacon);
    scene.add(liveUserGroup);

    // Composite 3D Pin-Drop Marker (Brushed Gold)
    const droppedPinGroup = new THREE.Group();
    droppedPinGroup.visible = false;
    const pinDisc = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.9, 28),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, depthWrite: false })
    );
    pinDisc.rotation.x = -Math.PI / 2;
    pinDisc.position.y = 0.08;
    const pinNeedle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.02, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.2, metalness: 0.9 })
    );
    pinNeedle.position.y = 1.1;
    const pinHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 20, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        roughness: 0.15,
        clearcoat: 1.0,
      })
    );
    pinHead.position.y = 2.4;
    pinHead.name = 'dropped-pin-head';
    droppedPinGroup.add(pinDisc, pinNeedle, pinHead);
    scene.add(droppedPinGroup);

    sceneHandlesRef.current = {
      scene,
      dynamicGroup,
      liveUserGroup,
      droppedPinGroup,
      radarSweep,
      drones,
      fountainRipples,
      couriers,
      walkwayCurve,
      motes,
      moteBasePositions,
      shadowTex,
      cameraGoalPos: null,
      cameraGoalTarget: null,
      buildingGroups,
      interactables,
      curveObjects: [],
      beaconGroups: [],
    };

    const onControlStart = () => {
      if (sceneHandlesRef.current) {
        sceneHandlesRef.current.cameraGoalPos = null;
        sceneHandlesRef.current.cameraGoalTarget = null;
      }
    };
    controls.addEventListener('start', onControlStart);

    // Pointer hover & click raycasting
    let downX = 0;
    let downY = 0;
    let lastMoveCheck = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 60) return;
      lastMoveCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      const hits = _raycaster.intersectObjects(interactables, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.zoneId) obj = obj.parent;
        const zone = CAMPUS_ZONES.find((z) => z.id === obj?.userData?.zoneId);
        hoveredZoneIdRef.current = zone ? zone.id : null;
        setHoveredZoneLabel(zone ? zone.shortLabel : null);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredZoneIdRef.current = null;
        setHoveredZoneLabel(null);
        renderer.domElement.style.cursor =
          propsRef.current.mode === 'pin-drop' ? 'crosshair' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      const hits = _raycaster.intersectObjects(interactables, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.zoneId) obj = obj.parent;
        const zone = CAMPUS_ZONES.find((z) => z.id === obj?.userData?.zoneId);
        if (zone) {
          if (propsRef.current.mode === 'pin-drop' && propsRef.current.onDropPin) {
            propsRef.current.onDropPin({
              latitude: zone.latitude,
              longitude: zone.longitude,
              zone,
            });
          } else if (propsRef.current.onSelectZone) {
            propsRef.current.onSelectZone(zone);
          }
          return;
        }
      }

      if (propsRef.current.mode === 'pin-drop' && propsRef.current.onDropPin) {
        if (_raycaster.ray.intersectPlane(_groundPlane, _vecA)) {
          const coords = worldXZToGps(_vecA.x, _vecA.z);
          const zone = findNearestZone(coords.latitude, coords.longitude);
          propsRef.current.onDropPin({ ...coords, zone });
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId = 0;
    const startTime = performance.now();
    let prevTime = startTime;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min((now - prevTime) / 1000, 0.1);
      prevTime = now;
      const elapsed = (now - startTime) / 1000;
      const handles = sceneHandlesRef.current;

      if (handles) {
        // Exponentially damped camera preset glide
        if (handles.cameraGoalPos && handles.cameraGoalTarget) {
          const factor = 1 - Math.exp(-5.5 * delta);
          camera.position.lerp(handles.cameraGoalPos, factor);
          controls.target.lerp(handles.cameraGoalTarget, factor);
          if (camera.position.distanceTo(handles.cameraGoalPos) < 0.08) {
            camera.position.copy(handles.cameraGoalPos);
            controls.target.copy(handles.cameraGoalTarget);
            handles.cameraGoalPos = null;
            handles.cameraGoalTarget = null;
          }
        }

        // Building halo highlight + tactile hover lift
        handles.buildingGroups.forEach((bGroup, zId) => {
          const halo = bGroup.getObjectByName('zone-halo') as THREE.Mesh | undefined;
          const isHovered = hoveredZoneIdRef.current === zId;
          const selected = propsRef.current.selectedZoneId === zId;
          if (halo) {
            const targetScale = selected
              ? 1.18 + Math.sin(elapsed * 3) * 0.05
              : isHovered
              ? 1.1
              : 1.0;
            halo.scale.setScalar(THREE.MathUtils.damp(halo.scale.x, targetScale, 8, delta));
          }
          const targetLift = isHovered || selected ? 0.14 : 0;
          bGroup.position.y = THREE.MathUtils.damp(bGroup.position.y, targetLift, 9, delta);
        });

        controls.autoRotate = propsRef.current.autoOrbit && !propsRef.current.motionPaused;
        controls.autoRotateSpeed = 1.15;

        if (!propsRef.current.motionPaused) {
          // Radar sweep rotation
          handles.radarSweep.rotation.z = elapsed * 0.55;

          // Central reflecting pool concentric golden ripples
          handles.fountainRipples.forEach((ripple, rIdx) => {
            const cycle = (elapsed * 0.45 + rIdx * 0.5) % 1;
            const scale = 1 + cycle * 3.8;
            ripple.scale.setScalar(scale);
            (ripple.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.52;
          });

          // Patrol drones orbiting figure-8 paths & spinning rotors
          handles.drones.forEach((drone) => {
            const p = Number(drone.userData.phaseOffset || 0) + elapsed * 0.42;
            const nextX = Math.cos(p) * 11.5;
            const nextZ = Math.sin(p * 1.5) * 6.8;
            const nextY = 6.2 + Math.sin(p * 2.2) * 0.55;
            _vecC.set(Math.cos(p + 0.05) * 11.5, nextY, Math.sin((p + 0.05) * 1.5) * 6.8);
            drone.position.set(nextX, nextY, nextZ);
            drone.lookAt(_vecC);
            for (let ri = 0; ri < 4; ri++) {
              const rBlade = drone.getObjectByName(`rotor-${ri}`);
              if (rBlade) rBlade.rotation.z = elapsed * 18;
            }
          });

          // Walkway golden pedestrian/courier light nodes
          for (const courier of handles.couriers) {
            const t = (elapsed * courier.speed + courier.offset) % 1;
            handles.walkwayCurve.getPointAt(t, _vecB);
            courier.mesh.position.set(_vecB.x, 0.34 + Math.sin(elapsed * 6 + courier.offset * 10) * 0.04, _vecB.z);
          }

          // Floating atmospheric gold dust motes
          const posAttr = handles.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          const base = handles.moteBasePositions;
          for (let i = 0; i < arr.length; i += 3) {
            arr[i + 1] = base[i + 1] + Math.sin(elapsed * 0.9 + i) * 0.32;
          }
          posAttr.needsUpdate = true;

          // Animate 3D case beacons
          for (const b of handles.beaconGroups) {
            const phase = Number(b.userData.phase || 0);
            const gem = b.getObjectByName('beacon-gem');
            const ring = b.getObjectByName('beacon-ring');
            if (gem) {
              gem.rotation.y = elapsed * 1.45 + phase;
              gem.position.y = 4.38 + Math.sin(elapsed * 2.2 + phase) * 0.28;
            }
            if (ring) {
              ring.rotation.z = elapsed * 1.9 + phase;
              ring.rotation.y = elapsed * 0.95;
            }
          }

          // Animate curved spatial match pulses
          for (const link of handles.curveObjects) {
            const t = (elapsed * link.speed + link.offset) % 1;
            link.curve.getPointAt(t, _vecB);
            link.runner.position.copy(_vecB);
          }

          // Animate Live GPS user beacon
          if (handles.liveUserGroup.visible) {
            const uGem = handles.liveUserGroup.getObjectByName('live-user-beacon');
            const uRing = handles.liveUserGroup.getObjectByName('live-accuracy-ring');
            if (uGem) {
              uGem.rotation.y = elapsed * 2.1;
              uGem.position.y = 1.65 + Math.sin(elapsed * 3.0) * 0.22;
            }
            if (uRing) {
              const s = 1 + 0.35 * ((elapsed * 0.9) % 1);
              uRing.scale.setScalar(s);
            }
          }

          if (handles.droppedPinGroup.visible) {
            const head = handles.droppedPinGroup.getObjectByName('dropped-pin-head');
            if (head) {
              head.position.y = 2.4 + Math.sin(elapsed * 3.2) * 0.16;
            }
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      groundTex.dispose();
      shadowTex.dispose();
      facadeTextures.forEach((ft) => ft.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync dynamic items + 3D match arcs whenever props update
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;

    while (handles.dynamicGroup.children.length > 0) {
      const child = handles.dynamicGroup.children[0];
      handles.dynamicGroup.remove(child);
    }
    handles.beaconGroups = [];
    handles.curveObjects = [];

    if (mode === 'explore') {
      for (const item of items) {
        const beacon = buildItemBeaconGroup(item, handles.shadowTex);
        handles.dynamicGroup.add(beacon);
        handles.beaconGroups.push(beacon);
      }

      const activeMatches = matches.filter((m) => m.confidenceScore >= 75);
      activeMatches.forEach((m, idx) => {
        const lost = items.find((i) => i.id === m.lostItemId);
        const found = items.find((i) => i.id === m.foundItemId);
        if (!lost || !found) return;
        const p1 = gpsToWorldXZ(lost.latitude, lost.longitude);
        const p2 = gpsToWorldXZ(found.latitude, found.longitude);
        const start = new THREE.Vector3(p1.x, 4.2, p1.z);
        const end = new THREE.Vector3(p2.x, 4.2, p2.z);
        const mid = start.clone().add(end).multiplyScalar(0.5);
        mid.y = 6.4 + Math.min(3.6, start.distanceTo(end) * 0.25);

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.08, 8, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: m.status === 'verified' ? 0x10b981 : 0xf59e0b,
          emissive: m.status === 'verified' ? 0x059669 : 0xd97706,
          emissiveIntensity: 0.55,
          roughness: 0.25,
        });
        handles.dynamicGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

        const runner = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        handles.dynamicGroup.add(runner);
        handles.curveObjects.push({ curve, runner, speed: 0.36, offset: idx * 0.33 });
      });
    }
  }, [items, matches, mode]);

  // Sync live GPS beacon coordinates (clamp to nearest landmark in miniature 3D view when off-campus)
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    if (liveLocation?.enabled && liveLocation.latitude !== null && liveLocation.longitude !== null) {
      const targetLat =
        liveLocation.isOffCampus && liveLocation.nearestZone
          ? liveLocation.nearestZone.latitude
          : liveLocation.latitude;
      const targetLng =
        liveLocation.isOffCampus && liveLocation.nearestZone
          ? liveLocation.nearestZone.longitude
          : liveLocation.longitude;
      const { x, z } = gpsToWorldXZ(targetLat, targetLng);
      handles.liveUserGroup.position.set(x, 0, z);
      handles.liveUserGroup.visible = true;
    } else {
      handles.liveUserGroup.visible = false;
    }
  }, [liveLocation]);

  // Sync pin-drop marker
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    if (mode === 'pin-drop' && pinCoords) {
      const { x, z } = gpsToWorldXZ(pinCoords.latitude, pinCoords.longitude);
      handles.droppedPinGroup.position.set(x, 0, z);
      handles.droppedPinGroup.visible = true;
    } else {
      handles.droppedPinGroup.visible = false;
    }
  }, [mode, pinCoords]);

  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    const cfg = CAMERA_PRESETS[preset];
    handles.cameraGoalPos = new THREE.Vector3(...cfg.pos);
    handles.cameraGoalTarget = new THREE.Vector3(...cfg.target);
  };

  return (
    <div
      className="relative bg-[#0B0B0F] border border-amber-500/25 rounded-xl overflow-hidden panel-3d-elevated"
      data-testid="campus-3d-container"
    >
      {/* WebGL Canvas Stage */}
      <div
        className={`relative w-full ${
          compact ? 'h-72 sm:h-80' : 'h-[430px] sm:h-[500px]'
        } bg-[#070709] select-none overflow-hidden`}
      >
        <div
          ref={canvasMountRef}
          data-testid="campus-3d-canvas-mount"
          className="w-full h-full"
        />

        {webglUnavailable && (
          <div className="absolute inset-0 bg-[#0B0B0F] flex flex-col items-center justify-center p-6 text-center">
            <p className="text-sm font-semibold text-[#F5F2EB]">
              3D Spatial Renderer Unavailable
            </p>
            <p className="text-xs text-[#A89F91] mt-1 max-w-sm">
              WebGL context could not be initialized on this device. Use the zone selector below to filter or pin locations.
            </p>
          </div>
        )}

        {/* Minimal Top-Left Viewport Title (no backdrop-blur over WebGL, no pulsing dots) */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 right-3.5 flex items-start justify-between gap-3">
          <div className="bg-[#09090D]/95 border border-amber-500/30 rounded-lg px-3.5 py-2 shadow-lg max-w-md">
            <p className="text-xs font-semibold text-amber-300">
              {mode === 'pin-drop'
                ? '3D Campus Pin-Drop'
                : '3D Live Northbridge Architectural Twin'}
            </p>
            <p className="text-[11px] text-[#D4CCB8] mt-0.5">
              {hoveredZoneLabel
                ? `Selected building: ${hoveredZoneLabel}`
                : mode === 'pin-drop'
                ? 'Orbit or click any 3D building or walkway to pin coordinates'
                : 'Drag to orbit · Scroll to zoom · Live patrol drones, walkways & beacons active'}
            </p>
          </div>

          {pinCoords && mode === 'pin-drop' && (
            <div className="bg-[#09090D]/95 border border-amber-500/30 rounded-lg px-3 py-1.5 shadow-lg text-xs font-mono tabular-nums text-amber-300 flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                {pinCoords.latitude.toFixed(4)}, {pinCoords.longitude.toFixed(4)}
              </span>
            </div>
          )}
        </div>

        {/* Collapsible Bottom Control Dock (Zero viewport center occlusion) */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[calc(100%-24px)] max-w-[780px] flex flex-col items-center pointer-events-none">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="pointer-events-auto mb-1.5 px-3 py-1 text-[11px] font-medium bg-[#09090D]/95 border border-amber-500/30 text-amber-300 rounded-md shadow-md hover:text-amber-200 flex items-center gap-1 whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Show 3D Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div className="pointer-events-auto w-full bg-[#09090D]/95 border border-amber-500/30 rounded-xl px-3 py-2 shadow-xl flex flex-wrap items-center justify-between gap-2">
              {/* Camera presets */}
              <div className="flex items-center gap-1 bg-[#16161D] border border-amber-500/15 p-1 rounded-lg">
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    { id: 'isometric', label: 'Isometric' },
                    { id: 'top', label: 'Top View' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyCameraPreset(preset.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activePreset === preset.id
                        ? 'bg-amber-500 text-[#070709] font-semibold'
                        : 'text-[#A89F91] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Action controls */}
              <div className="flex flex-wrap items-center gap-2">
                {onToggleLiveLocation && (
                  <button
                    type="button"
                    onClick={onToggleLiveLocation}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      liveLocation?.enabled
                        ? 'bg-emerald-600 text-white border-emerald-400 hover:bg-emerald-500'
                        : 'bg-[#16161D] text-amber-300 border-amber-500/30 hover:bg-amber-500/10'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{liveLocation?.enabled ? 'Current Location On' : 'Current Location'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMotionPaused((prev) => !prev)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#16161D] text-[#E5DEC9] border border-amber-500/25 rounded-lg hover:bg-amber-500/10 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {motionPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      <span>Resume 3D</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      <span>Pause 3D</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setAutoOrbit((prev) => !prev)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    autoOrbit
                      ? 'bg-amber-500 text-[#070709] border-amber-400 font-semibold'
                      : 'bg-[#16161D] text-[#E5DEC9] border-amber-500/25 hover:bg-amber-500/10'
                  }`}
                >
                  {autoOrbit ? 'Orbiting' : 'Auto-Orbit'}
                </button>

                <button
                  type="button"
                  onClick={() => applyCameraPreset('overview')}
                  aria-label="Reset 3D camera"
                  className="px-2.5 py-1.5 text-xs font-medium bg-[#16161D] text-[#D4CCB8] border border-amber-500/25 rounded-lg hover:bg-amber-500/10 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Accessible Campus Zone Selector Strip */}
      <div className="px-4 py-3 border-t border-amber-500/20 bg-[#111116] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {CAMPUS_ZONES.map((zone) => {
            const count = items.filter((i) => i.locationZone === zone.id).length;
            const active = selectedZoneId === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => {
                  if (mode === 'pin-drop' && onDropPin) {
                    onDropPin({ latitude: zone.latitude, longitude: zone.longitude, zone });
                  } else if (onSelectZone) {
                    onSelectZone(zone);
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-[#070709] border-amber-400 font-semibold'
                    : 'bg-[#16161D] text-[#D4CCB8] border-amber-500/20 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                {zone.shortLabel}
                {mode === 'explore' && count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        <span className="text-xs text-[#A89F91] font-mono tabular-nums">
          {mode === 'pin-drop' && pinCoords
            ? `Nearest: ${findNearestZone(pinCoords.latitude, pinCoords.longitude).shortLabel}`
            : liveLocation?.enabled && liveLocation.nearestZone
            ? `${
                liveLocation.deviceLatitude !== null && liveLocation.deviceLongitude !== null
                  ? `${liveLocation.deviceLatitude.toFixed(4)}, ${liveLocation.deviceLongitude.toFixed(4)} · `
                  : ''
              }${liveLocation.nearestZone.shortLabel} (${liveLocation.distanceToZoneMeters ?? 0}m)`
            : `${items.length} beacons · ${matches.filter((m) => m.confidenceScore >= 75).length} match arcs`}
        </span>
      </div>
    </div>
  );
};
