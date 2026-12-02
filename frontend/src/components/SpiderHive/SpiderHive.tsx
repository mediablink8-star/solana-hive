'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SpiderNode } from '@/types';
import { useSpiderStore, useDataStore } from '@/store';

const STATE_COLORS: Record<string, number> = {
  idle: 0x4a5d73, active: 0xc084fc, thinking: 0xa78bfa,
  communicating: 0x9b7bff, approving: 0x65e8ba,
  rejecting: 0xff718d, executing: 0xc084fc,
};

function makeLabel(node: SpiderNode) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.font = '600 30px Inter, Arial, sans-serif';
  ctx.fillStyle = '#e8e5f5'; ctx.shadowColor = '#a855f7'; ctx.shadowBlur = 12;
  ctx.fillText(node.name, 256, 42);
  ctx.shadowBlur = 0; ctx.font = '20px monospace'; ctx.fillStyle = '#8f8aa8';
  ctx.fillText(node.role.toUpperCase(), 256, 75);
  ctx.font = 'bold 17px monospace'; ctx.fillStyle = '#' + (STATE_COLORS[node.state] || 0x67e8f9).toString(16).padStart(6, '0');
  ctx.fillText(node.state.toUpperCase(), 256, 105);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(15, 3.75, 1);
  return sprite;
}


function makeDigitalSpider(color: THREE.Color) {
  // Fine, translucent holographic arachnid: a large segmented abdomen,
  // compact cephalothorax and eight long, independently articulated limbs.
  const spider = new THREE.Group();
  const violet = new THREE.Color(0x9b59ff);
  const cyan = new THREE.Color(0x48eaff);
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0x11152b, emissive: color, emissiveIntensity: 0.3,
    metalness: 0.32, roughness: 0.2, transparent: true, opacity: 0.78,
    transmission: 0.12, clearcoat: 1, clearcoatRoughness: 0.08,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: violet, wireframe: true, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const filamentMat = new THREE.MeshBasicMaterial({
    color: 0xc5faff, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const energyMat = new THREE.MeshBasicMaterial({
    color: cyan, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const jointMat = new THREE.MeshBasicMaterial({ color: violet });
  const makeFilament = (a: THREE.Vector3, b: THREE.Vector3, material: THREE.Material, radius = 0.012) => {
    const curve = new THREE.LineCurve3(a, b);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, radius, 4, false), material);
    return mesh;
  };
  const makeBone = (parent: THREE.Object3D, length: number, radius: number, material: THREE.Material) => {
    const bone = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius, length, 7, 1), material);
    mesh.position.y = length / 2;
    bone.add(mesh);
    // Two hair-thin energy rails give the limb its skeletal hologram appearance.
    for (const offset of [-radius * 0.72, radius * 0.72]) {
      const rail = makeFilament(
        new THREE.Vector3(offset, 0.04, 0.025),
        new THREE.Vector3(offset * 0.45, length - 0.03, 0.025),
        filamentMat,
        0.008,
      );
      bone.add(rail);
    }
    parent.add(bone);
    return bone;
  };

  // Large oval abdomen with visible translucent shell, latitude/longitude mesh
  // and luminous transverse bands, matching the reference creature's silhouette.
  const abdomen = new THREE.Group();
  abdomen.position.set(0, -0.5, -0.16);
  const abdomenShell = new THREE.Mesh(new THREE.SphereGeometry(0.78, 28, 22), shell);
  abdomenShell.scale.set(0.82, 1.18, 0.72);
  abdomen.add(abdomenShell);
  const abdomenGrid = new THREE.Mesh(new THREE.SphereGeometry(0.795, 18, 14), wireMat);
  abdomenGrid.scale.copy(abdomenShell.scale);
  abdomen.add(abdomenGrid);
  for (let i = 0; i < 5; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.52 + Math.sin((i / 4) * Math.PI) * 0.1, 0.012, 5, 48),
      i % 2 ? energyMat : filamentMat,
    );
    band.position.y = 0.55 - i * 0.27;
    band.scale.set(0.82, 1.12, 0.72);
    abdomen.add(band);
  }
  // Fine longitudinal filaments converge toward the abdomen's narrow base.
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const points = [
      new THREE.Vector3(Math.cos(angle) * 0.1, 0.62, 0.02),
      new THREE.Vector3(Math.cos(angle) * 0.48, 0.2, 0.08),
      new THREE.Vector3(Math.cos(angle) * 0.62, -0.42, 0.08),
      new THREE.Vector3(Math.cos(angle) * 0.3, -1.12, 0.02),
    ];
    const curve = new THREE.CatmullRomCurve3(points);
    abdomen.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.009, 4, false), filamentMat));
  }
  spider.add(abdomen);

  // Compact front body: layered thorax, luminous dorsal circuitry and head.
  const thorax = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), shell);
  thorax.position.set(0, 0.22, 0.04);
  thorax.scale.set(0.92, 0.82, 0.72);
  spider.add(thorax);
  const thoraxWire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.435, 1), wireMat);
  thoraxWire.position.copy(thorax.position);
  thoraxWire.scale.copy(thorax.scale);
  spider.add(thoraxWire);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 18, 14), shell);
  head.position.set(0, 0.62, 0.02);
  head.scale.set(0.92, 0.72, 0.8);
  spider.add(head);
  const brain = new THREE.Mesh(new THREE.TorusKnotGeometry(0.13, 0.018, 48, 6, 2, 5), energyMat);
  brain.position.set(0, 0.31, 0.43);
  brain.rotation.x = Math.PI / 2;
  spider.add(brain);

  // Multiple tiny optics, mandibles and sensory whiskers.
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), energyMat);
    eye.position.set(side * 0.13, 0.68, 0.25);
    spider.add(eye);
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 7), filamentMat);
    fang.position.set(side * 0.11, 0.39, 0.25);
    fang.rotation.x = Math.PI;
    fang.rotation.z = side * 0.18;
    spider.add(fang);
    for (let whisker = 0; whisker < 3; whisker++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, 0.48, 0.22),
        new THREE.Vector3(side * (0.25 + whisker * 0.04), 0.36 - whisker * 0.07, 0.28),
        new THREE.Vector3(side * (0.32 + whisker * 0.07), 0.22 - whisker * 0.1, 0.22),
      ]);
      spider.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.008, 4, false), filamentMat));
    }
  }

  // Eight long, angular legs. Each limb has a shoulder, raised femur,
  // bright knee, long descending tibia and fine hooked tarsus.
  const legs: Array<{ upper: THREE.Group; lower: THREE.Group; phase: number; side: number; pair: number }> = [];
  for (const side of [-1, 1]) {
    for (let pair = 0; pair < 4; pair++) {
      const anchor = new THREE.Group();
      anchor.position.set(side * 0.28, 0.18 - pair * 0.13, pair < 2 ? 0.12 : -0.08);
      spider.add(anchor);

      const upperLength = 0.9 + (pair % 2) * 0.12;
      const upper = makeBone(anchor, upperLength, 0.043, shell);
      upper.rotation.z = side * (0.68 + pair * 0.12);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), jointMat);
      shoulder.position.set(0, 0, 0.025);
      anchor.add(shoulder);
      const shoulderHalo = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({
        color: violet, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      anchor.add(shoulderHalo);

      const knee = new THREE.Group();
      knee.position.y = upperLength;
      upper.add(knee);
      const kneeBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 1), energyMat);
      knee.add(kneeBall);
      const kneeHalo = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({
        color: violet, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      knee.add(kneeHalo);

      const lowerLength = 1.28 + (pair % 2) * 0.16;
      const lower = makeBone(knee, lowerLength, 0.028, filamentMat);
      lower.rotation.z = side * (0.48 + pair * 0.08) + 0.18;
      const foot = new THREE.Group();
      foot.position.y = lowerLength;
      lower.add(foot);
      const toeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.05, -0.12, 0.025),
        new THREE.Vector3(side * 0.13, -0.23, 0.04),
        new THREE.Vector3(side * 0.1, -0.31, 0.02),
      ]);
      foot.add(new THREE.Mesh(new THREE.TubeGeometry(toeCurve, 12, 0.012, 5, false), energyMat));
      const toeTip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), energyMat);
      toeTip.position.set(side * 0.1, -0.31, 0.02);
      foot.add(toeTip);

      legs.push({
        upper, lower,
        phase: pair * Math.PI * 0.5 + (side > 0 ? 0 : Math.PI),
        side, pair,
      });
    }
  }

  // A subtle halo, not a bulky glowing ball.
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), energyMat);
  core.position.set(0, 0.24, 0.49);
  spider.add(core);
  const aura = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 12), new THREE.MeshBasicMaterial({
    color: violet, transparent: true, opacity: 0.055, side: THREE.BackSide,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  spider.add(aura);
  spider.userData.legs = legs;
  spider.userData.core = core;
  spider.userData.aura = aura;
  return spider;
}
export function SpiderHive({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onNodeClickRef = useRef(onNodeClick);
  onNodeClickRef.current = onNodeClick;
  const nodes = useSpiderStore((s) => s.nodes);
  const edges = useSpiderStore((s) => s.edges);
  const setHoveredNode = useSpiderStore((s) => s.setHoveredNode);
  const agents = useDataStore((s) => s.agents);

  useEffect(() => {
    const store = useSpiderStore.getState();
    const map: Record<string, SpiderNode['state']> = {
      analyzing: 'thinking', communicating: 'communicating', approving: 'approving',
      rejecting: 'rejecting', executing: 'executing',
    };
    agents.forEach((agent) => {
      const current = store.nodes.find((n) => n.id === agent.id);
      const next = map[agent.status] || 'idle';
      if (current && current.state !== next) store.updateNodeState(agent.id, next);
    });
  }, [agents]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (error) {
      console.error('[SpiderHive] WebGL initialization failed', error);
      host.innerHTML = '<div class="flex h-full min-h-[390px] items-center justify-center text-sm text-red-300">WebGL is unavailable on this device.</div>';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 800, host.clientHeight || 480);
    renderer.setClearColor(0x080510, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;cursor:grab;';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080510');
    scene.fog = new THREE.Fog('#080510', 115, 260);
    const camera = new THREE.PerspectiveCamera(45, (host.clientWidth || 800) / (host.clientHeight || 480), 0.1, 500);
    camera.position.set(0, 0, 95);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.05;
    controls.minDistance = 35; controls.maxDistance = 250;

    scene.add(new THREE.AmbientLight(0x1a2a4a, 1.1));
    const keyLight = new THREE.DirectionalLight(0xa855f7, 1.8);
    keyLight.position.set(40, 80, 40); scene.add(keyLight);
    const fillLight = new THREE.PointLight(0xb87dff, 2.2, 180);
    fillLight.position.set(0, 0, 18); scene.add(fillLight);
    const cyanLight = new THREE.PointLight(0x22d3ee, 1.1, 160);
    cyanLight.position.set(-35, 10, 5); scene.add(cyanLight);

    const grid = new THREE.GridHelper(180, 45, 0x00e5ff, 0x7546b3);
    grid.position.y = -43;
    (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => { m.transparent = true; m.opacity = 0.16; });
    scene.add(grid);

    // Deep-space particle field: deterministic so the scene stays visually stable between renders.
    const starPositions = new Float32Array(720 * 3);
    const starColors = new Float32Array(720 * 3);
    for (let i = 0; i < 720; i++) {
      const radius = 48 + ((i * 37) % 150);
      const angle = i * 2.399963229728653;
      starPositions[i * 3] = Math.cos(angle) * radius;
      starPositions[i * 3 + 1] = Math.sin(angle * 1.17) * radius * 0.68;
      starPositions[i * 3 + 2] = -35 - ((i * 19) % 110);
      const cyan = i % 5 === 0;
      starColors[i * 3] = cyan ? 0.22 : 0.56;
      starColors[i * 3 + 1] = cyan ? 0.86 : 0.38;
      starColors[i * 3 + 2] = 1;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starField = new THREE.Points(starGeometry, new THREE.PointsMaterial({ size: 0.42, vertexColors: true, transparent: true, opacity: 0.62, sizeAttenuation: true, depthWrite: false }));
    scene.add(starField);

    // Soft scanning plane and orbital energy traces around the central intelligence.
    const scanRing = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.035, 6, 160), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    scanRing.rotation.x = Math.PI / 2.4; scanRing.position.z = -1.5; scene.add(scanRing);
    const scanRingOuter = new THREE.Mesh(new THREE.TorusGeometry(21, 0.025, 6, 160), new THREE.MeshBasicMaterial({ color: 0x9b59d0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    scanRingOuter.rotation.x = Math.PI / 2.1; scanRingOuter.position.z = -3; scene.add(scanRingOuter);

    const web = new THREE.Group();
    const webMat = new THREE.LineBasicMaterial({ color: 0x9b65d8, transparent: true, opacity: 0.17, depthWrite: false });
    [9, 18, 27, 36].forEach((radius) => {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= 160; i++) {
        const a = i / 160 * Math.PI * 2;
        points.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, -9));
      }
      web.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), webMat));
    });
    const spokes: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      spokes.push(new THREE.Vector3(0, 0, -9), new THREE.Vector3(Math.cos(a) * 39, Math.sin(a) * 39, -9));
      for (let ring = 1; ring < 4; ring++) {
        const r = ring * 9, b = a + Math.PI * 2 / 24;
        spokes.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -9), new THREE.Vector3(Math.cos(b) * r, Math.sin(b) * r, -9));
      }
    }
    web.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spokes), new THREE.LineBasicMaterial({ color: 0x7546b3, transparent: true, opacity: 0.12 })));
    scene.add(web);

    const coreGroup = new THREE.Group(); scene.add(coreGroup);
    const coreMat = new THREE.MeshPhysicalMaterial({ color: 0xb77af2, emissive: 0x8c45d0, emissiveIntensity: 0.65, metalness: 0.08, roughness: 0.18, clearcoat: 1, transmission: 0.2, transparent: true, opacity: 0.96 });
    coreGroup.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3.5, 3), coreMat));
    coreGroup.add(new THREE.Mesh(new THREE.SphereGeometry(12, 32, 32), new THREE.MeshBasicMaterial({ color: 0x9b59d0, transparent: true, opacity: 0.075, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })));
    [5.2, 6.7, 8, 9.5].forEach((r, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, i === 0 ? 0.045 : 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x22d3ee : 0xb87dff, transparent: true, opacity: 0.25 - i * 0.035, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.rotation.set(i * 0.6, i * 0.8, i * 0.35); coreGroup.add(ring);
    });
    const coreLabel = makeLabel({ id: 'jarvis', name: 'J.A.R.V.I.S.', role: 'CENTRAL INTELLIGENCE', state: 'active', color: '#b87dff', position: [0, 0, 0] } as SpiderNode);
    coreLabel.position.set(0, 8, 0); coreLabel.scale.set(24, 6, 1); coreGroup.add(coreLabel);

    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const nodeGroups: THREE.Group[] = [];
    const clickable: THREE.Object3D[] = [];
    nodes.filter((n) => n.id !== 'jarvis').forEach((node) => {
      const group = new THREE.Group();
      group.position.set(...node.position);
      const color = new THREE.Color(node.color || '#00e5ff');
      const material = new THREE.MeshPhysicalMaterial({ color, emissive: STATE_COLORS[node.state] || color, emissiveIntensity: 0.45, metalness: 0.22, roughness: 0.3, clearcoat: 0.8 });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.8, 1), material);
      mesh.userData.nodeId = node.id; group.add(mesh);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(3.3, 20, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      group.add(halo);
      const spider = makeDigitalSpider(color); spider.position.set(0, -1.65, 0.25); spider.scale.setScalar(1.12); group.add(spider);
      const label = makeLabel(node); label.position.set(0, 5.2, 0); group.add(label);
      group.userData = { nodeId: node.id, mesh, material, halo, label, spider };
      scene.add(group); nodeGroups.push(group); clickable.push(mesh);
    });

    const edgeAnimations: { particle: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; t: number; speed: number }[] = [];
    edges.forEach((edge, index) => {
      const a = nodeById.get(edge.source), b = nodeById.get(edge.target);
      if (!a || !b) return;
      const start = new THREE.Vector3(...a.position), end = new THREE.Vector3(...b.position);
      const mid = start.clone().add(end).multiplyScalar(0.5); mid.y += start.distanceTo(end) * 0.12;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const active = edge.intensity > 0.15 || a.state !== 'idle' || b.state !== 'idle';
      const pathGeometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64));
      scene.add(new THREE.Line(pathGeometry, new THREE.LineBasicMaterial({ color: active ? 0xb87dff : 0x5c4a79, transparent: true, opacity: active ? 0.62 : 0.24 })));
      if (active) scene.add(new THREE.Line(pathGeometry.clone(), new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })));
      const particle = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: active ? 0.95 : 0.35 }));
      scene.add(particle);
      edgeAnimations.push({ particle, curve, t: (index * 0.173) % 1, speed: 0.08 + (index % 5) * 0.025 });
    });

    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    let hovered: string | null = null;
    const pick = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(clickable, false)[0]?.object.userData.nodeId as string | undefined;
    };
    const onMove = (e: PointerEvent) => {
      const id = pick(e) || null;
      if (id !== hovered) { hovered = id; setHoveredNode(id); renderer.domElement.style.cursor = id ? 'pointer' : 'grab'; }
    };
    const onClick = (e: PointerEvent) => {
      const id = pick(e); const node = id ? nodeById.get(id) : undefined;
      if (node) onNodeClickRef.current(node);
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('click', onClick);

    const resize = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    });
    resize.observe(host);
    const clock = new THREE.Clock();
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
      controls.update(); coreGroup.rotation.y += dt * 0.07; coreGroup.rotation.x += dt * 0.025;
      coreMat.emissiveIntensity = 0.48 + (Math.sin(t * 2) + 1) * 0.16;
      scanRing.rotation.z += dt * 0.16; scanRingOuter.rotation.z -= dt * 0.1;
      starField.rotation.z = Math.sin(t * 0.025) * 0.012;
      starField.material.opacity = 0.5 + (Math.sin(t * 0.45) + 1) * 0.08;
      nodeGroups.forEach((g, i) => {
        const d = g.userData, node = nodeById.get(d.nodeId);
        if (!node) return;
        d.mesh.rotation.y += dt * 0.12; d.mesh.rotation.x += dt * 0.04;
        d.mesh.position.y = Math.sin(t * 1.2 + i) * 0.12;
        d.spider.rotation.z = Math.sin(t * 0.55 + i) * 0.045;
        d.spider.position.y = -1.65 + Math.sin(t * 2.1 + i) * 0.12;
        d.spider.userData.legs.forEach((leg: { upper: THREE.Group; lower: THREE.Group; phase: number; side: number; pair: number }) => {
          const speed = node.state === 'idle' ? 1.15 : 3.8;
          const stride = node.state === 'idle' ? 0.025 : 0.13;
          // Opposing leg pairs alternate; the tibia folds on the recovery stroke.
          const gait = Math.sin(t * speed + leg.phase);
          const lift = Math.max(0, Math.cos(t * speed + leg.phase));
          leg.upper.rotation.z = leg.side * (0.68 + leg.pair * 0.12) + gait * stride;
          leg.lower.rotation.z = leg.side * (0.48 + leg.pair * 0.08) + 0.18 - lift * (node.state === 'idle' ? 0.035 : 0.16);
        });
        d.spider.userData.core.material.opacity = 0.65 + (Math.sin(t * 4 + i) + 1) * 0.17;
        d.spider.userData.aura.material.opacity = node.state === 'idle' ? 0.045 : 0.12 + (Math.sin(t * 3 + i) + 1) * 0.035;
        d.material.emissiveIntensity = hovered === node.id ? 0.95 : (node.state === 'idle' ? 0.28 : 0.7);
        d.halo.material.opacity = hovered === node.id ? 0.2 : 0.07;
      });
      edgeAnimations.forEach((e) => { e.t = (e.t + dt * e.speed) % 1; e.particle.position.copy(e.curve.getPoint(e.t)); });
      web.rotation.z = Math.sin(t * 0.08) * 0.025;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf); resize.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('click', onClick);
      scene.traverse((obj) => {
        const item = obj as THREE.Mesh;
        item.geometry?.dispose();
        const mat = item.material;
        if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
      });
      renderer.dispose(); renderer.domElement.remove(); setHoveredNode(null);
    };
  }, [nodes, edges, setHoveredNode]);

  return (
    <div className="relative h-full min-h-[390px] w-full overflow-hidden rounded-xl border border-purple-400/15 bg-[#080510]">
      <div ref={hostRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-4 top-3 z-10 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_#22d3ee]" />
        <span className="font-mono text-[10px] tracking-[0.22em] text-cyan-100/70">HIVE NETWORK / LIVE TOPOLOGY</span>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-3 font-mono text-[9px] tracking-wider text-white/45">
        <span>AGENTS: {nodes.length}</span><span className="text-slate-400">IDLE</span><span className="text-violet-300">ANALYZING</span><span className="text-cyan-300">COMMUNICATING</span><span className="text-emerald-300">APPROVED</span>
        <span className="text-white/30">DRAG TO ORBIT · SCROLL TO ZOOM · SELECT AN AGENT</span>
      </div>
    </div>
  );
}

export function SpiderHiveCanvas({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  return <SpiderHive onNodeClick={onNodeClick} />;
}
