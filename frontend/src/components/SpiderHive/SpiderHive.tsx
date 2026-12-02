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
  sprite.userData.currentState = node.state;
  sprite.userData.setState = (state: SpiderNode['state']) => {
    ctx.clearRect(150, 84, 212, 34);
    ctx.font = 'bold 17px monospace';
    ctx.fillStyle = '#' + (STATE_COLORS[state] || 0x67e8f9).toString(16).padStart(6, '0');
    ctx.fillText(state.toUpperCase(), 256, 105);
    texture.needsUpdate = true;
    sprite.userData.currentState = state;
  };
  return sprite;
}


function makeDigitalSpider(color: THREE.Color) {
  // Reference-led holographic arachnid: glassy raised abdomen, intricate
  // cephalothorax, eight long three-joint limbs and hairline energy filaments.
  const spider = new THREE.Group();
  const violet = new THREE.Color(0xa34cff);
  const cyan = new THREE.Color(0x43eaff);
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0x11152b, emissive: color, emissiveIntensity: 0.22,
    metalness: 0.18, roughness: 0.14, transparent: true, opacity: 0.42,
    transmission: 0.28, thickness: 0.7, clearcoat: 1, clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: violet, wireframe: true, transparent: true, opacity: 0.34,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const filamentMat = new THREE.MeshBasicMaterial({
    color: 0xb9f8ff, transparent: true, opacity: 0.82,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const cyanMat = new THREE.MeshBasicMaterial({
    color: cyan, transparent: true, opacity: 0.96,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const violetMat = new THREE.MeshBasicMaterial({
    color: violet, transparent: true, opacity: 0.94,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const makeCurve = (points: THREE.Vector3[], material: THREE.Material, radius = 0.008) => {
    const curve = new THREE.CatmullRomCurve3(points);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 4, false), material);
  };
  const makeSegment = (parent: THREE.Object3D, length: number, radius: number) => {
    const pivot = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.22, radius, length, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x9caaff, transparent: true, opacity: 0.18,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    core.position.y = length * 0.5;
    pivot.add(core);
    // Paired fine rails are the visible silhouette; the center is mostly empty.
    for (const side of [-1, 1]) {
      pivot.add(makeCurve([
        new THREE.Vector3(side * radius * 0.55, 0.03, 0.015),
        new THREE.Vector3(side * radius * 0.9, length * 0.48, 0.035),
        new THREE.Vector3(side * radius * 0.3, length - 0.025, 0.015),
      ], filamentMat, 0.006));
    }
    parent.add(pivot);
    return pivot;
  };
  const addJoint = (parent: THREE.Object3D, size: number) => {
    const joint = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), violetMat);
    parent.add(joint);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(size * 1.65, size * 0.11, 5, 16),
      cyanMat,
    );
    ring.rotation.x = Math.PI / 2;
    parent.add(ring);
  };

  // Raised glass abdomen: elongated, egg-shaped, with longitude/latitude
  // filaments and five luminous contour bands like the supplied concept.
  const abdomen = new THREE.Group();
  abdomen.position.set(0, 0.55, -0.2);
  const abdomenShape = new THREE.Mesh(new THREE.SphereGeometry(0.88, 40, 32), shell);
  abdomenShape.scale.set(0.82, 1.28, 0.78);
  abdomen.add(abdomenShape);
  const abdomenWire = new THREE.Mesh(new THREE.SphereGeometry(0.895, 32, 24), wireMat);
  abdomenWire.scale.copy(abdomenShape.scale);
  abdomen.add(abdomenWire);
  for (let i = 0; i < 7; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.48 + Math.sin((i / 6) * Math.PI) * 0.12, 0.009, 5, 56),
      i % 2 ? cyanMat : violetMat,
    );
    band.position.y = 0.68 - i * 0.22;
    band.scale.set(0.78, 1.18, 0.72);
    abdomen.add(band);
  }
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    abdomen.add(makeCurve([
      new THREE.Vector3(Math.cos(angle) * 0.08, 0.88, 0.015),
      new THREE.Vector3(Math.cos(angle) * 0.38, 0.45, 0.12),
      new THREE.Vector3(Math.cos(angle) * 0.59, -0.12, 0.1),
      new THREE.Vector3(Math.cos(angle) * 0.26, -0.83, 0.02),
    ], filamentMat, 0.006));
  }
  spider.add(abdomen);

  // Thorax and head are small compared with the abdomen, with visible
  // circuitry, paired optics, palps, fangs and delicate sensory hairs.
  const thorax = new THREE.Mesh(new THREE.IcosahedronGeometry(0.39, 2), shell);
  thorax.position.set(0, -0.06, 0.03);
  thorax.scale.set(0.94, 0.78, 0.76);
  spider.add(thorax);
  const thoraxWire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), wireMat);
  thoraxWire.position.copy(thorax.position);
  thoraxWire.scale.copy(thorax.scale);
  spider.add(thoraxWire);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), shell);
  head.position.set(0, -0.48, 0.13);
  head.scale.set(1, 0.72, 0.85);
  spider.add(head);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), cyanMat);
    eye.position.set(side * 0.13, -0.43, 0.37);
    spider.add(eye);
    const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), new THREE.MeshBasicMaterial({
      color: cyan, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    eyeGlow.position.copy(eye.position);
    spider.add(eyeGlow);
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 8), filamentMat);
    fang.position.set(side * 0.105, -0.69, 0.32);
    fang.rotation.x = Math.PI;
    fang.rotation.z = side * 0.22;
    spider.add(fang);
    for (let hair = 0; hair < 5; hair++) {
      spider.add(makeCurve([
        new THREE.Vector3(side * 0.11, -0.52, 0.28),
        new THREE.Vector3(side * (0.2 + hair * 0.025), -0.62 - hair * 0.035, 0.35),
        new THREE.Vector3(side * (0.3 + hair * 0.035), -0.72 - hair * 0.045, 0.29),
      ], filamentMat, 0.0045));
    }
  }
  const dorsalCircuit = new THREE.Mesh(new THREE.TorusKnotGeometry(0.16, 0.012, 72, 6, 2, 5), cyanMat);
  dorsalCircuit.position.set(0, -0.12, 0.42);
  dorsalCircuit.rotation.x = Math.PI / 2;
  spider.add(dorsalCircuit);

  // Four leg pairs, each with a short coxa, raised femur, long descending
  // tibia and hooked tarsus. The fine rails, not solid rods, define the legs.
  const legs: Array<{
    coxa: THREE.Group; femur: THREE.Group; tibia: THREE.Group;
    phase: number; side: number; pair: number;
  }> = [];
  for (const side of [-1, 1]) {
    for (let pair = 0; pair < 4; pair++) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.27, -0.04 - pair * 0.08, pair < 2 ? 0.13 : -0.1);
      spider.add(shoulder);
      const coxa = makeSegment(shoulder, 0.34, 0.035);
      coxa.rotation.z = -side * (0.9 + pair * 0.06);
      const femur = makeSegment(coxa, 0.82 + (pair % 2) * 0.08, 0.03);
      femur.position.y = 0.34;
      femur.rotation.z = -side * 0.22;
      addJoint(coxa, 0.065);
      const knee = new THREE.Group();
      knee.position.y = 0.82 + (pair % 2) * 0.08;
      femur.add(knee);
      addJoint(knee, 0.068);
      const tibia = makeSegment(knee, 1.12 + (pair % 2) * 0.12, 0.022);
      tibia.rotation.z = -side * 1.16;
      const foot = new THREE.Group();
      foot.position.y = 1.12 + (pair % 2) * 0.12;
      tibia.add(foot);
      foot.add(makeCurve([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.025, -0.12, 0.025),
        new THREE.Vector3(side * 0.1, -0.23, 0.04),
        new THREE.Vector3(side * 0.08, -0.3, 0.02),
      ], cyanMat, 0.009));
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), cyanMat);
      toe.position.set(side * 0.08, -0.3, 0.02);
      foot.add(toe);
      legs.push({
        coxa, femur, tibia,
        phase: pair * Math.PI * 0.5 + (side > 0 ? 0 : Math.PI),
        side, pair,
      });
    }
  }

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 12), cyanMat);
  core.position.set(0, -0.12, 0.48);
  spider.add(core);
  const aura = new THREE.Mesh(new THREE.SphereGeometry(1.7, 18, 14), new THREE.MeshBasicMaterial({
    color: violet, transparent: true, opacity: 0.035, side: THREE.BackSide,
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
  // Keep the WebGL scene mounted while live agent states change. Rebuilding
  // the renderer on every Zustand update caused GPU churn and visible flicker.
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  const topologyKey = `${nodes.map((node) => node.id).join('|')}::${edges.map((edge) => `${edge.source}-${edge.target}`).join('|')}`;
  const setHoveredNode = useSpiderStore((s) => s.setHoveredNode);
  const agents = useDataStore((s) => s.agents);

  useEffect(() => {
    const store = useSpiderStore.getState();
    const stateByStatus: Record<string, SpiderNode['state']> = {
      active: 'thinking',
      busy: 'thinking',
      working: 'thinking',
      running: 'thinking',
      processing: 'thinking',
      researching: 'thinking',
      scanning: 'thinking',
      evaluating: 'thinking',
      monitoring: 'thinking',
      analyzing: 'thinking',
      thinking: 'thinking',
      communicating: 'communicating',
      sending: 'communicating',
      approving: 'approving',
      approved: 'approving',
      rejecting: 'rejecting',
      rejected: 'rejecting',
      executing: 'executing',
      trading: 'executing',
      idle: 'idle',
      waiting: 'idle',
      queued: 'idle',
      sleeping: 'idle',
    };
    // Backend agent IDs are database UUIDs; the visual topology uses stable
    // role slugs. Match by role/name so real runtime state reaches each spider.
    const nodeByRole: Record<string, string> = {
      token_scout: 'token-scout',
      rug_detector: 'rug-detector',
      technical_analyst: 'technical-analyst',
      social_intelligence: 'social-intelligence',
      strategy_analyst: 'strategy-analyst',
      risk_manager: 'risk-manager',
      execution_trader: 'execution-trader',
      portfolio_manager: 'portfolio-manager',
    };
    agents.forEach((agent) => {
      const role = (agent.role || agent.name || '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const nodeId = nodeByRole[role];
      if (!nodeId) return;
      const next = stateByStatus[String(agent.status || '').toLowerCase()] || 'idle';
      const current = store.nodes.find((node) => node.id === nodeId);
      if (current && current.state !== next) store.updateNodeState(nodeId, next);
    });
  }, [agents]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !coarsePointer, alpha: true, powerPreference: 'high-performance', stencil: false });
    } catch (error) {
      console.error('[SpiderHive] WebGL initialization failed', error);
      host.innerHTML = '<div class="flex h-full min-h-[390px] items-center justify-center text-sm text-red-300">WebGL is unavailable on this device.</div>';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.25 : 1.5));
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

    const initialNodes = nodesRef.current;
    const nodeById = new Map(initialNodes.map((n) => [n.id, n]));
    const nodeGroups: THREE.Group[] = [];
    const clickable: THREE.Object3D[] = [];
    initialNodes.filter((n) => n.id !== 'jarvis').forEach((node) => {
      const group = new THREE.Group();
      group.position.set(...node.position);
      const color = new THREE.Color(node.color || '#00e5ff');
      const material = new THREE.MeshPhysicalMaterial({ color, emissive: STATE_COLORS[node.state] || color, emissiveIntensity: 0.45, metalness: 0.22, roughness: 0.3, clearcoat: 0.8 });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.8, 1), material);
      mesh.userData.nodeId = node.id; group.add(mesh);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(3.3, 20, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      group.add(halo);
      const orbit = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.026, 5, 72), new THREE.MeshBasicMaterial({ color: 0xb87dff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
      orbit.rotation.x = Math.PI / 2.15;
      group.add(orbit);
      const spider = makeDigitalSpider(color); spider.position.set(0, -2.15, 0.45); spider.scale.setScalar(0.001); spider.userData.motionPhase = (node.position[0] * 0.17 + node.position[1] * 0.11) % (Math.PI * 2); spider.userData.baseScale = 2.15; group.add(spider);
      const label = makeLabel(node); label.position.set(0, 5.2, 0); group.add(label);
      group.userData = { nodeId: node.id, mesh, material, halo, orbit, label, spider };
      scene.add(group); nodeGroups.push(group); clickable.push(mesh);
    });

    const edgeAnimations: { particle: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; t: number; speed: number }[] = [];
    edgesRef.current.forEach((edge, index) => {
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
    renderer.domElement.addEventListener('pointermove', onMove, { passive: true });
    renderer.domElement.addEventListener('click', onClick);

    const resize = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    });
    resize.observe(host);
    const clock = new THREE.Clock();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frameInterval = window.matchMedia('(pointer: coarse)').matches ? 1000 / 30 : 1000 / 45;
    let raf = 0;
    let lastFrame = 0;
    let isVisible = true;
    const visibilityObserver = new IntersectionObserver(([entry]) => { isVisible = entry.isIntersecting; });
    visibilityObserver.observe(host);
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (document.hidden || !isVisible || now - lastFrame < frameInterval) return;
      const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
      lastFrame = now;
      // Refresh only the data map; preserve all GPU objects and their state.
      nodesRef.current.forEach((node) => nodeById.set(node.id, node));
      if (!reducedMotion) {
      coreGroup.rotation.y += dt * 0.07; coreGroup.rotation.x += dt * 0.025;
      coreMat.emissiveIntensity = 0.48 + (Math.sin(t * 2) + 1) * 0.16;
      scanRing.rotation.z += dt * 0.16; scanRingOuter.rotation.z -= dt * 0.1;
      starField.rotation.z = Math.sin(t * 0.025) * 0.012;
      starField.material.opacity = 0.5 + (Math.sin(t * 0.45) + 1) * 0.08;
      nodeGroups.forEach((g, i) => {
        const d = g.userData, node = nodeById.get(d.nodeId);
        if (!node) return;
        if (d.label.userData.currentState !== node.state) d.label.userData.setState(node.state);
        d.mesh.rotation.y += dt * 0.12; d.mesh.rotation.x += dt * 0.04;
        d.mesh.position.y = Math.sin(t * 1.2 + i) * 0.12;
        d.orbit.rotation.z += dt * (node.state === 'idle' ? 0.08 : 0.24);
        d.orbit.material.opacity = node.state === 'idle' ? 0.14 : 0.32 + (Math.sin(t * 2.4 + i) + 1) * 0.08;
        const working = node.state !== 'idle';
        const targetScale = working ? d.spider.userData.baseScale : 0.001;
        const currentScale = d.spider.scale.x;
        const nextScale = THREE.MathUtils.damp(currentScale, targetScale, working ? 3.8 : 5.5, dt);
        d.spider.scale.setScalar(nextScale);
        d.spider.visible = nextScale > 0.012;
        // Grounded crawl: the creature follows a compact, stop-start route.
        // Body translation and heading are derived from the route tangent;
        // the legs cycle in alternating diagonal tripods while it advances.
        const crawlSpeed = node.state === 'executing' ? 1.35 : node.state === 'communicating' ? 0.82 : 0.62;
        const routePhase = t * crawlSpeed + d.spider.userData.motionPhase;
        const routeX = Math.sin(routePhase) * 0.58 + Math.sin(routePhase * 0.47) * 0.16;
        const routeY = Math.sin(routePhase * 0.72) * 0.34;
        const routeVX = Math.cos(routePhase) * 0.58 * crawlSpeed + Math.cos(routePhase * 0.47) * 0.16 * crawlSpeed * 0.47;
        const routeVY = Math.cos(routePhase * 0.72) * 0.34 * crawlSpeed * 0.72;
        const moving = Math.abs(Math.sin(routePhase * 0.5)) > 0.12;
        const heading = Math.atan2(routeVX, routeVY);
        d.spider.rotation.z = THREE.MathUtils.damp(d.spider.rotation.z, heading, 7, dt);
        d.spider.rotation.y = THREE.MathUtils.damp(d.spider.rotation.y, Math.sin(t * 0.8 + i) * 0.025, 4, dt);
        d.spider.position.x = THREE.MathUtils.damp(d.spider.position.x, routeX, 9, dt);
        d.spider.position.y = -2.15 + routeY + (moving ? Math.abs(Math.sin(t * crawlSpeed * 3 + i)) * 0.018 : 0);
        d.spider.position.z = 0.45;
        const abdomen = d.spider.children[0] as THREE.Group;
        abdomen.rotation.z = moving ? Math.sin(t * crawlSpeed * 2 + i) * 0.025 : 0;
        abdomen.rotation.x = -0.16 + (moving ? Math.sin(t * crawlSpeed * 3 + i) * 0.018 : 0);
        d.spider.userData.legs.forEach((leg: { coxa: THREE.Group; femur: THREE.Group; tibia: THREE.Group; phase: number; side: number; pair: number }) => {
          const gaitRate = crawlSpeed * (node.state === 'executing' ? 2.15 : 1.65);
          const stride = moving ? (node.state === 'executing' ? 0.34 : 0.27) : 0.025;
          // Four diagonal tripods alternate stance and swing. Swing legs lift
          // and fold; stance legs extend back to push the body forward.
          const phase = t * gaitRate + leg.phase + (leg.pair % 2) * Math.PI;
          const cycle = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const swingPhase = cycle < Math.PI ? cycle / Math.PI : 0;
          const swingLift = Math.sin(swingPhase * Math.PI);
          const stancePush = cycle < Math.PI ? -Math.cos(cycle) : Math.cos(cycle);
          leg.coxa.rotation.z = -leg.side * (0.9 + leg.pair * 0.06) + stancePush * stride;
          leg.coxa.rotation.x = leg.side * swingLift * 0.16;
          leg.femur.rotation.z = -leg.side * 0.22 + stancePush * stride * 0.62 - swingLift * 0.2;
          leg.femur.rotation.x = leg.side * swingLift * 0.24;
          leg.tibia.rotation.z = -leg.side * 1.16 - swingLift * 0.48 + Math.max(0, stancePush) * 0.1;
        });
        d.spider.userData.core.material.opacity = 0.65 + (Math.sin(t * 4 + i) + 1) * 0.17;
        d.spider.userData.aura.material.opacity = node.state === 'idle' ? 0.045 : 0.12 + (Math.sin(t * 3 + i) + 1) * 0.035;
        d.material.emissiveIntensity = hovered === node.id ? 0.95 : (node.state === 'idle' ? 0.28 : 0.7);
        d.halo.material.opacity = hovered === node.id ? 0.2 : 0.07;
      });
      edgeAnimations.forEach((e) => { e.t = (e.t + dt * e.speed) % 1; e.particle.position.copy(e.curve.getPoint(e.t)); });
      web.rotation.z = Math.sin(t * 0.08) * 0.025;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate(0);

    return () => {
      cancelAnimationFrame(raf); resize.disconnect(); visibilityObserver.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('click', onClick);
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((obj) => {
        const item = obj as THREE.Mesh;
        if (item.geometry) geometries.add(item.geometry);
        const mat = item.material;
        if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((m) => materials.add(m));
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => {
        const textureMaterial = material as THREE.MeshBasicMaterial;
        textureMaterial.map?.dispose();
        material.dispose();
      });
      renderer.dispose(); renderer.domElement.remove(); setHoveredNode(null);
    };
  }, [topologyKey, setHoveredNode]);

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
