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
  // A recognizable mechanical arachnid: distinct cephalothorax, segmented abdomen,
  // eight two-joint legs, paired eyes and fangs. All geometry is native Three.js.
  const spider = new THREE.Group();
  const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.96 });
  const jointMat = new THREE.MeshBasicMaterial({ color: 0xd8fbff });
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0x101a2d, emissive: color, emissiveIntensity: 0.42,
    metalness: 0.72, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12,
  });
  const darkShell = new THREE.MeshPhysicalMaterial({
    color: 0x070d19, emissive: color, emissiveIntensity: 0.18,
    metalness: 0.82, roughness: 0.28, clearcoat: 1,
  });
  const addSegment = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, material: THREE.Material) => {
    const direction = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, direction.length(), 8, 1), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  };

  // Rear abdomen: broad, armored and visibly separate from the front body.
  const abdomen = new THREE.Group();
  abdomen.position.set(0, -0.02, -0.52);
  const abdomenMain = new THREE.Mesh(new THREE.SphereGeometry(0.68, 24, 18), shell);
  abdomenMain.scale.set(0.92, 0.78, 1.28);
  abdomen.add(abdomenMain);
  const abdomenWire = new THREE.Mesh(new THREE.SphereGeometry(0.695, 12, 10), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.52 }));
  abdomenWire.scale.copy(abdomenMain.scale);
  abdomen.add(abdomenWire);
  // Three dorsal energy plates make the abdomen read as an engineered creature.
  for (let i = 0; i < 3; i++) {
    const plate = new THREE.Mesh(new THREE.TorusGeometry(0.43 - i * 0.075, 0.018, 5, 48), glow);
    plate.scale.set(0.92, 0.72, 1);
    plate.position.z = -0.24 - i * 0.18;
    plate.rotation.x = Math.PI / 2;
    abdomen.add(plate);
  }
  spider.add(abdomen);

  // Narrow waist and armored cephalothorax.
  const waist = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.28, 4, 8), darkShell);
  waist.rotation.x = Math.PI / 2; waist.position.z = 0.18; spider.add(waist);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.43, 20, 16), shell);
  head.scale.set(0.88, 0.72, 1.12); head.position.set(0, 0.08, 0.55); spider.add(head);
  const headWire = new THREE.Mesh(new THREE.SphereGeometry(0.445, 12, 10), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.55 }));
  headWire.scale.copy(head.scale); headWire.position.copy(head.position); spider.add(headWire);

  // Paired forward-facing optics and small mandibles/fangs.
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), darkShell);
    socket.position.set(side * 0.2, 0.16, 0.88); spider.add(socket);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), jointMat);
    eye.position.set(side * 0.2, 0.17, 0.96); spider.add(eye);
    const eyeAura = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    eyeAura.position.copy(eye.position); spider.add(eyeAura);
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 8), glow);
    fang.position.set(side * 0.13, -0.25, 0.82); fang.rotation.x = Math.PI * 0.12; fang.rotation.z = side * -0.24; spider.add(fang);
  }

  // Eight independently articulated legs. Each has a raised coxa, long femur,
  // luminous knee, tapered tibia and a hooked terminal tarsus.
  const legs: THREE.Group[] = [];
  for (let side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Group();
      const z = 0.48 - i * 0.34;
      const forwardBias = i < 2 ? 0.22 : -0.16;
      const anchor = new THREE.Vector3(side * 0.28, 0.02, z);
      const kneePoint = new THREE.Vector3(side * (0.78 + (i % 2) * 0.08), 0.34 + (i % 2) * 0.08, z + forwardBias);
      const footPoint = new THREE.Vector3(side * (1.24 + (i % 2) * 0.1), -0.2, z + forwardBias * 1.8);
      addSegment(leg, anchor, kneePoint, 0.105, 0.072, darkShell);
      const coxaGlow = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 5, 16), glow);
      coxaGlow.position.copy(anchor); coxaGlow.rotation.y = Math.PI / 2; leg.add(coxaGlow);
      const knee = new THREE.Group(); knee.position.copy(kneePoint); leg.add(knee);
      const kneeBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), jointMat); knee.add(kneeBall);
      const kneeHalo = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })); knee.add(kneeHalo);
      const localFoot = footPoint.clone().sub(kneePoint);
      addSegment(knee, new THREE.Vector3(0, 0, 0), localFoot, 0.07, 0.026, glow);
      const toe = new THREE.Vector3(side * 0.13, -0.16, 0.08);
      addSegment(knee, localFoot, localFoot.clone().add(toe), 0.03, 0.009, jointMat);
      leg.userData.phase = i * Math.PI * 0.5 + (side > 0 ? 0 : Math.PI);
      leg.userData.knee = knee;
      leg.userData.baseRotation = side * (0.08 + i * 0.035);
      spider.add(leg); legs.push(leg);
    }
  }

  // Rear spinnerets: twin energy filaments.
  for (const side of [-1, 1]) {
    const spinneret = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.32, 7), glow);
    spinneret.position.set(side * 0.15, -0.02, -1.15);
    spinneret.rotation.x = -Math.PI / 2.4; spider.add(spinneret);
  }

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), jointMat);
  core.position.set(0, 0.08, 0.61); spider.add(core);
  const aura = new THREE.Mesh(new THREE.SphereGeometry(1.7, 18, 14), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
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
        d.spider.userData.legs.forEach((leg: THREE.Group) => {
          const phase = leg.userData.phase as number;
          const speed = node.state === 'idle' ? 1.35 : 4.2;
          const stride = node.state === 'idle' ? 0.035 : 0.16;
          // Alternating tripod gait: left-front + left-rear + right-middle,
          // then the opposing three legs. Knees flex on the recovery stroke.
          const swing = Math.sin(t * speed + phase);
          leg.rotation.z = (leg.userData.baseRotation as number) + swing * stride;
          const knee = leg.userData.knee as THREE.Group;
          knee.rotation.z = 0.08 + Math.max(0, Math.cos(t * speed + phase)) * (node.state === 'idle' ? 0.035 : 0.18);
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
