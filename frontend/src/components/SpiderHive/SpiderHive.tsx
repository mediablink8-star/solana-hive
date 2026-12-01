'use client';

import React, { useRef, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { INITIAL_SPIDER_NODES, INITIAL_SPIDER_EDGES } from '@/store';
import type { SpiderNode, SpiderEdge, Particle } from '@/types';
import { useSpiderStore, useDataStore } from '@/store';
import { clsx } from 'clsx';
import { GlassPanel, GlowRing } from '@/components/UI';

const NODE_RADIUS = 1.8;
const JARVIS_RADIUS = 3.5;
const PARTICLE_COUNT = 28;

const nodeColors: Record<string, THREE.Color> = {
  '#00e5ff': new THREE.Color(0xb77af2),
  '#b87dff': new THREE.Color(0xb87dff),
  '#00ff88': new THREE.Color(0x8c74f8),
  '#ff3366': new THREE.Color(0xff718d),
  '#ff8800': new THREE.Color(0xd8a4ff),
};

const stateColors: Record<string, THREE.Color> = {
  idle: new THREE.Color(0x4a5d73),
  active: new THREE.Color(0xc084fc),
  thinking: new THREE.Color(0xa78bfa),
  communicating: new THREE.Color(0x9b7bff),
  approving: new THREE.Color(0x65e8ba),
  rejecting: new THREE.Color(0xff718d),
  executing: new THREE.Color(0xc084fc),
};

function NodeMesh({ node, isJarvis, onClick, onHover, onHoverEnd }: {
  node: SpiderNode;
  isJarvis: boolean;
  onClick: () => void;
  onHover: () => void;
  onHoverEnd: () => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { nodes, hoveredNode } = useSpiderStore();
  
  const radius = isJarvis ? JARVIS_RADIUS : NODE_RADIUS;
  const pulseIntensity = node.pulseIntensity || 0;
  const isHovered = hoveredNode === node.id;

  const geometry = useMemo(() => 
    isJarvis 
      ? new THREE.IcosahedronGeometry(radius, 3)
      : new THREE.OctahedronGeometry(radius, 1),
    [isJarvis, radius]
  );

  const baseColor = nodeColors[node.color] || new THREE.Color(0x00e5ff);
  const stateColor = stateColors[node.state] || baseColor;

  const material = useMemo(() => 
    new THREE.MeshPhysicalMaterial({
      color: baseColor,
      emissive: stateColor,
      emissiveIntensity: pulseIntensity * 0.6 + (isHovered ? 0.4 : 0),
      metalness: isJarvis ? 0.05 : 0.2,
      roughness: isJarvis ? 0.15 : 0.35,
      clearcoat: isJarvis ? 1.0 : 0.6,
      clearcoatRoughness: isJarvis ? 0.0 : 0.15,
      transmission: isJarvis ? 0.6 : 0,
      thickness: isJarvis ? 1.5 : 0,
      transparent: true,
      opacity: isJarvis ? 0.9 : 0.95,
      ior: 1.5,
    }),
    [baseColor, stateColor, pulseIntensity, isHovered, isJarvis]
  );

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    
    const time = Date.now() * 0.001;
    const pulse = Math.sin(time * 2 + node.position[0] * 10) * 0.5 + 0.5;
    const targetIntensity = pulseIntensity * 0.6 + pulse * 0.25 + (isHovered ? 0.4 : 0);
    
    material.emissiveIntensity = THREE.MathUtils.lerp(
      material.emissiveIntensity,
      targetIntensity,
      delta * 4
    );

    if (isJarvis) {
      meshRef.current.rotation.y += delta * 0.06;
      meshRef.current.rotation.x += delta * 0.03;
      meshRef.current.rotation.z += delta * 0.015;
    } else {
      meshRef.current.rotation.y += delta * 0.12;
      meshRef.current.rotation.x += delta * 0.04;
    }

    const floatOffset = Math.sin(time * 1.2 + node.position[0] * 5) * 0.12;
    meshRef.current.position.y = node.position[1] + floatOffset;
    meshRef.current.position.x = node.position[0] + Math.sin(time * 0.6 + node.position[1] * 5) * 0.04;
    meshRef.current.position.z = node.position[2] + Math.cos(time * 0.8 + node.position[0] * 5) * 0.04;
  });

  const handleClick = (event: any) => {
    event.stopPropagation();
    onClick();
  };

  const handlePointerOver = (event: any) => {
    event.stopPropagation();
    onHover();
  };

  const handlePointerOut = (event: any) => {
    event.stopPropagation();
    onHoverEnd();
  };

  if (isJarvis) {
    return (
      <group position={node.position as [number, number, number]}>
        {/* Outer atmospheric glow */}
        <mesh
          geometry={new THREE.SphereGeometry(radius * 3.5, 32, 32)}
          material={new THREE.MeshBasicMaterial({
            color: baseColor,
            transparent: true,
            opacity: 0.04,
            side: THREE.BackSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })}
        />
        {/* Middle glow layer */}
        <mesh
          geometry={new THREE.SphereGeometry(radius * 2.2, 32, 32)}
          material={new THREE.MeshBasicMaterial({
            color: baseColor,
            transparent: true,
            opacity: 0.07,
            side: THREE.BackSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })}
        />
        {/* Inner glow */}
        <mesh
          geometry={new THREE.SphereGeometry(radius * 1.4, 32, 32)}
          material={new THREE.MeshBasicMaterial({
            color: baseColor,
            transparent: true,
            opacity: 0.1,
            side: THREE.BackSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })}
        />
        {/* Core mesh */}
        <mesh
          ref={meshRef}
          geometry={geometry}
          material={material}
          onClick={handleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          castShadow
          receiveShadow
        />
        {/* Rotating rings system */}
        <RingSystem baseColor={baseColor} radius={radius} />
        {/* Energy particles around core */}
        <CoreParticles baseColor={baseColor} radius={radius} />
        {/* Central label - using Html for proper 3D positioning */}
        <Html position={[0, radius * 2.5, 0]} center>
          <div className="text-center pointer-events-none">
            <div className="text-gradient-cyan font-display font-bold text-lg tracking-wider">J.A.R.V.I.S.</div>
            <div className="text-hive-textDim text-xs font-mono uppercase tracking-widest mt-1">CENTRAL INTELLIGENCE</div>
            <div className="flex items-center justify-center gap-1 mt-2">
              <div className={clsx("w-1.5 h-1.5 rounded-full", node.state === "idle" ? "bg-hive-textDim" : "bg-purple animate-pulse")} />
              <span className="text-purple text-[10px] font-mono">{node.state.toUpperCase()}</span>
            </div>
          </div>
        </Html>
      </group>
    );
  }

  return (
    <group position={node.position as [number, number, number]}>
      <mesh
        ref={meshRef}
        geometry={geometry}
        material={material}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        castShadow
        receiveShadow
      >
        {/* Inner glow for non-Jarvis nodes when active */}
        {node.state !== 'idle' && (
          <mesh
            geometry={new THREE.IcosahedronGeometry(radius * 1.5, 1)}
            material={new THREE.MeshBasicMaterial({
              color: stateColor,
              transparent: true,
              opacity: 0.12,
              side: THREE.BackSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            })}
          />
        )}
      </mesh>
      {/* Agent label - using Html for 3D positioning */}
      <Html position={[0, radius * 1.8, 0]} center>
        <div className="text-center pointer-events-none group">
          <div className={clsx(
            'font-medium text-xs tracking-wider transition-all duration-200',
            'text-hive-text group-hover:text-gradient-cyan'
          )}>
            {node.name}
          </div>
          <div className="text-hive-textDim text-[10px] font-mono uppercase tracking-widest mt-0.5">
            {node.role}
          </div>
          <StateIndicator node={node} />
        </div>
      </Html>
    </group>
  );
}

// Ring system for JARVIS core
function RingSystem({ baseColor, radius }: { baseColor: THREE.Color; radius: number }) {
  const ringsRef = useRef<THREE.Group>(null);
  
  useFrame((_, delta) => {
    if (!ringsRef.current) return;
    const time = Date.now() * 0.001;
    ringsRef.current.rotation.y += delta * 0.08;
    ringsRef.current.rotation.x += delta * 0.04;
    ringsRef.current.rotation.z += delta * 0.02;
    
    ringsRef.current.children.forEach((ring, i) => {
      if (ring instanceof THREE.Mesh) {
        const material = Array.isArray(ring.material) ? ring.material[0] : ring.material;
        if (material instanceof THREE.MeshBasicMaterial) {
          const pulse = Math.sin(time * 1.2 + i * 2) * 0.5 + 0.5;
          material.opacity = 0.15 + pulse * 0.25;
          ring.scale.setScalar(1 + pulse * 0.08);
        }
      }
    });
  });

  return (
    <group ref={ringsRef}>
      <mesh
        geometry={new THREE.TorusGeometry(radius * 1.5, 0.035, 8, 64)}
        material={new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })}
      />
      <mesh
        geometry={new THREE.TorusGeometry(radius * 1.9, 0.025, 8, 64)}
        material={new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })}
        rotation={[Math.PI / 2, 0, 0]}
      />
      <mesh
        geometry={new THREE.TorusGeometry(radius * 2.3, 0.02, 8, 64)}
        material={new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })}
        rotation={[0, Math.PI / 2, 0]}
      />
      <mesh
        geometry={new THREE.TorusGeometry(radius * 2.7, 0.015, 8, 64)}
        material={new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.15,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })}
        rotation={[Math.PI / 3, Math.PI / 4, 0]}
      />
    </group>
  );
}

// Energy particles around JARVIS core
function CoreParticles({ baseColor, radius }: { baseColor: THREE.Color; radius: number }) {
  const particlesRef = useRef<THREE.Points>(null);
  const PARTICLE_COUNT = 150;
  
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const alphas = new Float32Array(PARTICLE_COUNT);
    const speeds = new Float32Array(PARTICLE_COUNT);
    const distances = new Float32Array(PARTICLE_COUNT);
    const angles = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);
    
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      distances[i] = radius * 1.8 + Math.random() * radius * 2.5;
      angles[i] = Math.random() * Math.PI * 2;
      speeds[i] = 0.15 + Math.random() * 0.4;
      sizes[i] = 0.04 + Math.random() * 0.12;
      alphas[i] = Math.random() * 0.4;
      phases[i] = Math.random() * Math.PI * 2;
      
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = distances[i] * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = distances[i] * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = distances[i] * Math.cos(phi);
      colors[i * 3] = baseColor.r;
      colors[i * 3 + 1] = baseColor.g;
      colors[i * 3 + 2] = baseColor.b;
    }
    
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    g.setAttribute('speed', new THREE.BufferAttribute(speeds, 1));
    g.setAttribute('distance', new THREE.BufferAttribute(distances, 1));
    g.setAttribute('angle', new THREE.BufferAttribute(angles, 1));
    g.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
    
    return g;
  }, [radius, baseColor]);

  const material = useMemo(() => 
    new THREE.PointsMaterial({
      size: 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  []);

  useFrame((_, delta) => {
    if (!particlesRef.current) return;
    
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const alphas = geometry.getAttribute('alpha') as THREE.BufferAttribute;
    const speeds = geometry.getAttribute('speed') as THREE.BufferAttribute;
    const distances = geometry.getAttribute('distance') as THREE.BufferAttribute;
    const angles = geometry.getAttribute('angle') as THREE.BufferAttribute;
    const phases = geometry.getAttribute('phase') as THREE.BufferAttribute;
    const time = Date.now() * 0.001;
    
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const speed = speeds.getX(i);
      const distance = distances.getX(i);
      const angle = angles.getX(i) + speed * delta;
      const phase = phases.getX(i);
      
      angles.setX(i, angle);
      
      const theta = angle;
      const phi = Math.PI * 0.25 + Math.sin(time * 0.5 + i * 0.1) * 0.35;
      
      positions.setXYZ(
        i,
        distance * Math.sin(phi) * Math.cos(theta),
        distance * Math.cos(phi),
        distance * Math.sin(phi) * Math.sin(theta)
      );
      
      const pulseFactor = (Math.sin(time * 2 + phase) + 1) * 0.5;
      alphas.setX(i, 0.15 + pulseFactor * 0.5);
    }
    
    positions.needsUpdate = true;
    alphas.needsUpdate = true;
  });

  return <points ref={particlesRef} geometry={geometry} material={material} />;
}

function DigitalSpider({ radius, speed, phase, label, opacity = 1 }: {
  radius: number; speed: number; phase: number; label: string; opacity?: number;
}) {
  const crawlerRef = useRef<THREE.Group>(null);
  const trailRefs = useRef<(THREE.Mesh | null)[]>([]);
  const legAngles = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2);

  useFrame((state) => {
    if (!crawlerRef.current) return;
    const t = state.clock.elapsedTime * speed + phase;
    crawlerRef.current.position.set(Math.cos(t) * radius, Math.sin(t) * radius, -8.55 + Math.sin(t * 3) * 0.035);
    crawlerRef.current.rotation.z = t + Math.PI / 2;
    trailRefs.current.forEach((dot, i) => {
      if (!dot) return;
      (dot.material as THREE.MeshBasicMaterial).opacity = (1 - i * 0.25) * 0.42 * opacity;
    });
  });

  return (
    <group ref={crawlerRef}>
      {legAngles.map((angle, index) => (
        <group key={index} rotation={[0, 0, angle]}>
          <mesh position={[0, 0.48, 0]}>
            <cylinderGeometry args={[0.018, 0.035, 0.78, 5]} />
            <meshBasicMaterial color="#76eaff" transparent opacity={0.78 * opacity} />
          </mesh>
          <mesh position={[0, 0.91, 0]}>
            <sphereGeometry args={[0.045, 6, 6]} />
            <meshBasicMaterial color="#b9f8ff" transparent opacity={0.85 * opacity} />
          </mesh>
        </group>
      ))}
      <mesh scale={[0.38, 0.48, 0.22]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#8c5cff" wireframe transparent opacity={0.9 * opacity} />
      </mesh>
      <mesh position={[0, 0.34, 0]} scale={[0.2, 0.2, 0.18]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#a8f4ff" transparent opacity={0.9 * opacity} />
      </mesh>
      <mesh position={[0, -0.12, 0.13]}>
        <sphereGeometry args={[0.09, 8, 8]} />
        <meshBasicMaterial color="#c7a5ff" transparent opacity={0.95 * opacity} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { trailRefs.current[i] = el; }} position={[-0.48 - i * 0.22, -0.12, -0.02]}>
          <sphereGeometry args={[0.035 - i * 0.006, 6, 6]} />
          <meshBasicMaterial color="#63dfff" transparent opacity={(0.42 - i * 0.1) * opacity} depthWrite={false} />
        </mesh>
      ))}
      <Html position={[0, 1.25, 0]} center distanceFactor={95} style={{ pointerEvents: 'none' }}>
        <div style={{
          color: '#83eaff', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: '8px', letterSpacing: '0.08em', whiteSpace: 'nowrap',
          opacity: 0.68 * opacity, textShadow: '0 0 7px rgba(80,220,255,.55)',
          background: 'rgba(5,10,25,.42)', border: '1px solid rgba(95,210,255,.22)',
          borderRadius: '3px', padding: '2px 4px'
        }}>
          {label}
        </div>
      </Html>
    </group>
  );
}

function SpiderWebLattice() {
  const groupRef = useRef<THREE.Group>(null);
  const ringMaterial = useMemo(() => new THREE.LineBasicMaterial({
    color: 0x9b65d8, transparent: true, opacity: 0.17,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }), []);
  const spokeMaterial = useMemo(() => new THREE.LineBasicMaterial({
    color: 0x7546b3, transparent: true, opacity: 0.11,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }), []);
  const rings = useMemo(() => [9, 18, 27, 36].map((radius) => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 160; i++) {
      const angle = (i / 160) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, -9));
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }), []);
  const ringLines = useMemo(() => rings.map((geometry) => new THREE.Line(geometry, ringMaterial)), [rings, ringMaterial]);
  const spokes = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const endX = Math.cos(angle) * 39;
      const endY = Math.sin(angle) * 39;
      points.push(new THREE.Vector3(0, 0, -9), new THREE.Vector3(endX, endY, -9));
      // Radial cross-strands give the lattice a woven, spider-web structure.
      for (let ring = 1; ring < 4; ring++) {
        const radius = ring * 9;
        const nextAngle = angle + (Math.PI * 2 / count);
        points.push(
          new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, -9),
          new THREE.Vector3(Math.cos(nextAngle) * radius, Math.sin(nextAngle) * radius, -9)
        );
      }
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }, []);
  const spokeLine = useMemo(() => new THREE.LineSegments(spokes, spokeMaterial), [spokes, spokeMaterial]);
  useFrame((state) => {
    const pulse = 0.5 + Math.sin(state.clock.elapsedTime * 0.65) * 0.5;
    ringMaterial.opacity = 0.12 + pulse * 0.08;
    spokeMaterial.opacity = 0.07 + pulse * 0.055;
    if (groupRef.current) groupRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.08) * 0.025;
  });
  return (
    <group ref={groupRef}>
      {ringLines.map((line, index) => (
        <primitive key={index} object={line} />
      ))}
      <primitive object={spokeLine} />
      <mesh position={[0, 0, -8.8]}>
        <circleGeometry args={[2.4, 48]} />
        <meshBasicMaterial color="#a855f7" transparent opacity={0.055} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

function EdgeLine({ edge, sourcePos, targetPos }: {
  edge: SpiderEdge;
  sourcePos: [number, number, number];
  targetPos: [number, number, number];
}) {
  const lineRef = useRef<THREE.Line>(null);
  
  const sourceVec = new THREE.Vector3(...sourcePos);
  const targetVec = new THREE.Vector3(...targetPos);
  const midPoint = sourceVec.clone().add(targetVec).multiplyScalar(0.5);
  const distance = sourceVec.distanceTo(targetVec);
  midPoint.y += distance * 0.12;

  const curve = new THREE.QuadraticBezierCurve3(sourceVec, midPoint, targetVec);
  const points = curve.getPoints(64);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(points);
    const colorArray = new Float32Array(points.length * 3);
    const sourceNode = useSpiderStore.getState().nodes.find(n => n.id === edge.source);
    const targetNode = useSpiderStore.getState().nodes.find(n => n.id === edge.target);
    const sourceColor = sourceNode ? nodeColors[sourceNode.color] : new THREE.Color(0x00e5ff);
    const targetColor = targetNode ? nodeColors[targetNode.color] : new THREE.Color(0xb87dff);
    
    for (let i = 0; i < points.length; i++) {
      const t = i / (points.length - 1);
      const color = sourceColor.clone().lerp(targetColor, t);
      colorArray[i * 3] = color.r;
      colorArray[i * 3 + 1] = color.g;
      colorArray[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    return g;
  }, [edge.source, edge.target]);

  const sourceNode = useSpiderStore.getState().nodes.find(n => n.id === edge.source);
  const targetNode = useSpiderStore.getState().nodes.find(n => n.id === edge.target);
  const sourceColor = sourceNode ? nodeColors[sourceNode.color] : new THREE.Color(0x00e5ff);
  const targetColor = targetNode ? nodeColors[targetNode.color] : new THREE.Color(0xb87dff);

  const material = useMemo(() => 
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.25 + edge.intensity * 0.5,
      linewidth: 2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    [edge.intensity]
  );

  const lineObject = useMemo(() => new THREE.Line(geometry, material), [geometry, material]);
  
  useFrame((_, delta) => {
    if (!lineRef.current) return;
    
    const time = Date.now() * 0.001;
    const baseOpacity = 0.25 + edge.intensity * 0.5;
    const pulseIntensity = baseOpacity + Math.sin(time * 2.5) * 0.1 * (1 + edge.intensity);
    material.opacity = THREE.MathUtils.lerp(
      material.opacity,
      pulseIntensity,
      delta * 2
    );
  });

  return (
    <primitive
      ref={lineRef}
      object={lineObject}
    />
  );
}

function Particles({ edge, sourcePos, targetPos }: {
  edge: SpiderEdge;
  sourcePos: [number, number, number];
  targetPos: [number, number, number];
}) {
  const particlesRef = useRef<THREE.Points>(null);
  const { nodes } = useSpiderStore();
  
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const alphas = new Float32Array(PARTICLE_COUNT);
    const progress = new Float32Array(PARTICLE_COUNT);
    const speeds = new Float32Array(PARTICLE_COUNT);
    
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      progress[i] = Math.random();
      speeds[i] = 0.04 + Math.random() * 0.2;
      sizes[i] = 0.08 + Math.random() * 0.2;
      alphas[i] = 0;
    }
    
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    g.setAttribute('progress', new THREE.BufferAttribute(progress, 1));
    g.setAttribute('speed', new THREE.BufferAttribute(speeds, 1));
    
    return g;
  }, []);

  const sourceNode = nodes.find(n => n.id === edge.source);
  const targetNode = nodes.find(n => n.id === edge.target);
  const sourceColor = sourceNode ? nodeColors[sourceNode.color] : new THREE.Color(0x00e5ff);
  const targetColor = targetNode ? nodeColors[targetNode.color] : new THREE.Color(0xb87dff);

  const material = useMemo(() => 
    new THREE.PointsMaterial({
      size: 0.3,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  []);

  useFrame((_, delta) => {
    if (!particlesRef.current) return;
    
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const alphas = geometry.getAttribute('alpha') as THREE.BufferAttribute;
    const progressAttr = geometry.getAttribute('progress') as THREE.BufferAttribute;
    const speeds = geometry.getAttribute('speed') as THREE.BufferAttribute;
    const sizes = geometry.getAttribute('size') as THREE.BufferAttribute;
    
    const sourceVec = new THREE.Vector3(...sourcePos);
    const targetVec = new THREE.Vector3(...targetPos);
    const midPoint = sourceVec.clone().add(targetVec).multiplyScalar(0.5);
    midPoint.y += sourceVec.distanceTo(targetVec) * 0.12;
    
    const curve = new THREE.QuadraticBezierCurve3(sourceVec, midPoint, targetVec);
    
    const hasActiveParticles = edge.particles.length > 0;
    const baseSpeed = hasActiveParticles ? 1.0 : 0.15;
    
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      let p = progressAttr.getX(i);
      const speed = speeds.getX(i) * baseSpeed;
      
      const activeParticle = edge.particles.find(part => 
        Math.abs(part.progress - p) < 0.03
      );
      
      if (activeParticle) {
        p = activeParticle.progress;
      } else {
        p += speed * delta;
        if (p > 1) p = 0;
      }
      
      progressAttr.setX(i, p);
      
      const point = curve.getPoint(p);
      positions.setXYZ(i, point.x, point.y, point.z);
      
      const color = sourceColor.clone().lerp(targetColor, p);
      colorAttr.setXYZ(i, color.r, color.g, color.b);
      
      let alpha = 0;
      if (p < 0.08) alpha = p * 12;
      else if (p > 0.92) alpha = (1 - p) * 12;
      else alpha = hasActiveParticles ? 1 : 0.3;
      
      if (activeParticle) alpha = 1;
      
      alphas.setX(i, alpha);
      
    }
    
    positions.needsUpdate = true;
    colorAttr.needsUpdate = true;
    alphas.needsUpdate = true;
    sizes.needsUpdate = true;
    progressAttr.needsUpdate = true;
  });

  return <points ref={particlesRef} geometry={geometry} material={material} />;
}

function StateIndicator({ node }: { node: SpiderNode }) {
  const stateLabels: Record<string, string> = {
    idle: 'IDLE',
    active: 'ACTIVE',
    thinking: 'THINKING',
    communicating: 'COMM',
    approving: 'APPROVE',
    rejecting: 'REJECT',
    executing: 'EXEC',
  };

  const stateColors: Record<string, string> = {
    idle: 'hive-textDim',
    active: 'hive-cyan',
    thinking: 'hive-purple',
    communicating: 'hive-green',
    approving: 'hive-green',
    rejecting: 'hive-red',
    executing: 'hive-orange',
  };

  return (
    <div className={`absolute -top-2 -right-2 text-[9px] font-mono px-1.5 py-0.5 rounded-full ${stateColors[node.state]} border border-current/50 opacity-0 group-hover:opacity-100 transition-opacity`}>
      {stateLabels[node.state]}
    </div>
  );
}

export function SpiderHiveCanvas({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  const { nodes, edges, hoveredNode, selectedNode, cameraPosition, cameraTarget } = useSpiderStore();
  const { agents } = useDataStore();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Sync agent states to spider nodes
  useEffect(() => {
    const state = useSpiderStore.getState();
    
    const mapAgentStatusToNodeState = (status: string): SpiderNode['state'] => {
      switch (status) {
        case 'analyzing': return 'thinking';
        case 'communicating': return 'communicating';
        case 'approving': return 'approving';
        case 'rejecting': return 'rejecting';
        case 'executing': return 'executing';
        default: return 'idle';
      }
    };
    
    agents.forEach(agent => {
      const node = state.nodes.find(n => n.id === agent.id);
      const mappedState = mapAgentStatusToNodeState(agent.status);
      if (node && node.state !== mappedState) {
        state.updateNodeState(agent.id, mappedState);
      }
    });
  }, [agents]);

  // Diagnostic logging
  useEffect(() => {
    if (canvasRef.current) {
      const canvas = canvasRef.current.querySelector('canvas');
      if (canvas) {
        console.log('[SpiderHive] Canvas initialized:', {
          width: canvas.width,
          height: canvas.height,
          clientWidth: canvas.clientWidth,
          clientHeight: canvas.clientHeight,
          devicePixelRatio: window.devicePixelRatio
        });
      } else {
        console.warn('[SpiderHive] Canvas element not found');
      }
    }
  }, []);

  return (
    <div className="relative w-full h-full" ref={canvasRef}>
      {renderError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-hive-bg/90 backdrop-blur p-4 text-center">
          <div className="glass-strong rounded-xl p-6 border border-red/50 max-w-md">
            <div className="text-red font-semibold mb-2">WebGL Rendering Error</div>
            <div className="text-hive-textDim text-sm font-mono mb-4">{renderError}</div>
            <button 
              onClick={() => setRenderError(null)}
              className="glass px-4 py-2 rounded-lg border border-hive-border/50 text-sm font-medium hover:border-cyan/50"
            >
              Retry
            </button>
          </div>
        </div>
      )}
      <Canvas
        camera={{ position: [0, 0, 95], fov: 45, near: 0.1, far: 500 }}
        style={{ width: '100%', height: '100%', display: 'block' }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }}
        shadows={false}
        onCreated={({ gl }) => {
          gl.setClearColor(0x080510, 1);
          const context = gl.getContext();
          if (context) {
            console.log('[SpiderHive] WebGL context created', { 
              renderer: context.getParameter(context.RENDERER),
              version: context.getParameter(context.VERSION)
            });
          }
        }}
      >
        <color attach="background" args={['#080510']} />
        <fog attach="fog" args={['#080510', 60, 300]} />
        
        {/* Lighting setup */}
        <ambientLight intensity={0.4} color="#1a2a4a" />
        <directionalLight position={[40, 80, 40]} intensity={1.2} color="#a855f7" castShadow />
        <directionalLight position={[-40, -80, -40]} intensity={0.6} color="#c084fc" />
        <pointLight position={[0, 0, 15]} color="#a855f7" intensity={0.8} distance={150} decay={2} />
        <pointLight position={[0, 0, -15]} color="#c084fc" intensity={0.6} distance={150} decay={2} />
        <hemisphereLight color="#c084fc" groundColor="#090512" intensity={0.3} />
        
        {/* Ground plane with contact shadows */}
        <ContactShadows 
          position={[0, -45, 0]} 
          opacity={0.15} 
          scale={200} 
          blur={2} 
          color="#b77af2" 
        />
        
        {/* Subtle grid floor */}
        <gridHelper args={[200, 50, 0x00e5ff, 0xb87dff]} position={[0, -45, 0]} />
        
        {/* Ground plane for depth */}
        <mesh position={[0, -45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[200, 200]} />
          <meshBasicMaterial 
            color="#080510" 
            transparent 
            opacity={0.25}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        
        {/* Orbit Controls */}
        <OrbitControls
          enableZoom={true}
          enablePan={true}
          enableRotate={true}
          minDistance={35}
          maxDistance={250}
          enableDamping={true}
          dampingFactor={0.05}
          target={[0, 0, 0]}
          autoRotate={false}
          autoRotateSpeed={0.5}
        />
        
        <SpiderWebLattice />
        {/* Decorative crawlers move along the existing web lattice; they do not indicate agent activity. */}
        <DigitalSpider radius={18} speed={0.075} phase={0.4} label="0x7F · SCAN" opacity={0.82} />
        <DigitalSpider radius={27} speed={-0.052} phase={2.8} label="0xA4 · TRACE" opacity={0.52} />
        
        {/* Agent communication paths and moving signal particles */}
        {edges.map((edge, idx) => {
          const sourceNode = nodes.find(n => n.id === edge.source);
          const targetNode = nodes.find(n => n.id === edge.target);
          if (!sourceNode || !targetNode) return null;
          
          return (
            <React.Fragment key={`edge-${idx}`}>
              <EdgeLine edge={edge} sourcePos={sourceNode.position} targetPos={targetNode.position} />
              <Particles edge={edge} sourcePos={sourceNode.position} targetPos={targetNode.position} />
            </React.Fragment>
          );
        })}
        
        {/* Nodes */}
        {nodes.map((node) => {
          const isJarvis = node.id === 'jarvis';
          return (
            <React.Fragment key={node.id}>
              <NodeMesh
                node={node}
                isJarvis={isJarvis}
                onClick={() => onNodeClick(node)}
                onHover={() => useSpiderStore.getState().setHoveredNode(node.id)}
                onHoverEnd={() => useSpiderStore.getState().setHoveredNode(null)}
              />
            </React.Fragment>
          );
        })}
      </Canvas>
      
      {/* Legend - Fixed HTML overlay */}
      <div className="absolute bottom-4 left-4 right-4 z-10 pointer-events-none">
        <div className="flex items-center gap-3 flex-wrap justify-center px-4">
          <GlassPanel variant="strong" glow="cyan" className="px-4 py-2" style={{ pointerEvents: 'auto' }}>
            <div className="flex items-center gap-3 flex-wrap justify-center text-sm">
              <span className="text-hive-text font-semibold">AGENTS</span>
              {nodes.map(node => (
                <span key={node.id} className="flex items-center gap-1.5 group">
                  <div className="relative">
                    <span 
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: node.color }}
                    />
                    {node.id === 'jarvis' && (
                      <span className="absolute inset-0 w-2.5 h-2.5 rounded-full animate-pulse" 
                            style={{ backgroundColor: node.color, opacity: 0.6 }} />
                    )}
                  </div>
                  <span className={clsx(
                    'font-medium transition-colors',
                    node.id === 'jarvis' ? 'text-gradient-cyan' : 'text-hive-text group-hover:text-gradient-cyan'
                  )}>
                    {node.name}
                  </span>
                </span>
              ))}
            </div>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}

export function SpiderHive({ onNodeClick }: { onNodeClick: (node: SpiderNode) => void }) {
  const [mounted, setMounted] = useState(false);
  
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="w-full h-full glass flex items-center justify-center">
        <div className="text-center stagger-children">
          <div className="relative w-20 h-20 mx-auto mb-4">
            <div className="absolute inset-0 border-2 border-cyan/30 border-t-transparent rounded-full animate-spin" />
            <div className="absolute inset-4 border-2 border-purple/30 border-r-transparent rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
            <div className="absolute inset-8 border-2 border-green/30 border-b-transparent rounded-full animate-spin" />
          </div>
          <p className="text-hive-textMuted font-mono text-sm">Initializing Hive Network...</p>
          <p className="text-hive-textDim text-xs mt-1">Establishing WebGL context...</p>
        </div>
      </div>
    );
  }

  return <SpiderHiveCanvas onNodeClick={onNodeClick} />;
}