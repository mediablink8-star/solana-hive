'use client';

import React, { useEffect, useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const PARTICLE_COUNT = 2000;
const STAR_COUNT = 500;

function AtmosphereParticles() {
  const pointsRef = useRef<THREE.Points>(null);
  const starsRef = useRef<THREE.Points>(null);

  const particleGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const alphas = new Float32Array(PARTICLE_COUNT);
    const speeds = new Float32Array(PARTICLE_COUNT);
    const distances = new Float32Array(PARTICLE_COUNT);
    const angles = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);
    const types = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const radius = 100 + Math.random() * 200;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
      
      sizes[i] = 0.3 + Math.random() * 1.5;
      speeds[i] = 0.02 + Math.random() * 0.08;
      distances[i] = radius;
      angles[i] = theta;
      phases[i] = Math.random() * Math.PI * 2;
      types[i] = Math.random();
      
      if (types[i] < 0.4) {
        colors[i * 3] = 0;
        colors[i * 3 + 1] = 0.9;
        colors[i * 3 + 2] = 1;
        alphas[i] = 0.1 + Math.random() * 0.3;
      } else if (types[i] < 0.7) {
        colors[i * 3] = 0.72;
        colors[i * 3 + 1] = 0.49;
        colors[i * 3 + 2] = 1;
        alphas[i] = 0.1 + Math.random() * 0.25;
      } else {
        colors[i * 3] = 0;
        colors[i * 3 + 1] = 1;
        colors[i * 3 + 2] = 0.53;
        alphas[i] = 0.08 + Math.random() * 0.2;
      }
    }
    
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    g.setAttribute('speed', new THREE.BufferAttribute(speeds, 1));
    g.setAttribute('distance', new THREE.BufferAttribute(distances, 1));
    g.setAttribute('angle', new THREE.BufferAttribute(angles, 1));
    g.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('type', new THREE.BufferAttribute(types, 1));
    
    return g;
  }, []);

  const starGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(STAR_COUNT * 3);
    const sizes = new Float32Array(STAR_COUNT);
    const colors = new Float32Array(STAR_COUNT * 3);
    const alphas = new Float32Array(STAR_COUNT);
    const twinkleSpeeds = new Float32Array(STAR_COUNT);
    const twinklePhases = new Float32Array(STAR_COUNT);

    for (let i = 0; i < STAR_COUNT; i++) {
      const radius = 500 + Math.random() * 500;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
      
      sizes[i] = 0.5 + Math.random() * 1.5;
      twinkleSpeeds[i] = 0.5 + Math.random() * 2;
      twinklePhases[i] = Math.random() * Math.PI * 2;
      
      const tint = Math.random();
      if (tint < 0.3) {
        colors[i * 3] = 1;
        colors[i * 3 + 1] = 0.95;
        colors[i * 3 + 2] = 0.8;
      } else if (tint < 0.6) {
        colors[i * 3] = 0.8;
        colors[i * 3 + 1] = 0.9;
        colors[i * 3 + 2] = 1;
      } else {
        colors[i * 3] = 0.9;
        colors[i * 3 + 1] = 1;
        colors[i * 3 + 2] = 0.85;
      }
      alphas[i] = 0.3 + Math.random() * 0.5;
    }
    
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    g.setAttribute('twinkleSpeed', new THREE.BufferAttribute(twinkleSpeeds, 1));
    g.setAttribute('twinklePhase', new THREE.BufferAttribute(twinklePhases, 1));
    
    return g;
  }, []);

  const particleMaterial = useMemo(() => 
    new THREE.PointsMaterial({
      size: 1,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  []);

  const starMaterial = useMemo(() => 
    new THREE.PointsMaterial({
      size: 1,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  []);

  useFrame((_, delta) => {
    const time = Date.now() * 0.001;
    
    if (pointsRef.current) {
      const positions = particleGeometry.getAttribute('position') as THREE.BufferAttribute;
      const alphas = particleGeometry.getAttribute('alpha') as THREE.BufferAttribute;
      const speeds = particleGeometry.getAttribute('speed') as THREE.BufferAttribute;
      const distances = particleGeometry.getAttribute('distance') as THREE.BufferAttribute;
      const angles = particleGeometry.getAttribute('angle') as THREE.BufferAttribute;
      const phases = particleGeometry.getAttribute('phase') as THREE.BufferAttribute;
      const types = particleGeometry.getAttribute('type') as THREE.BufferAttribute;
      const sizes = particleGeometry.getAttribute('size') as THREE.BufferAttribute;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const speed = speeds.getX(i);
        const distance = distances.getX(i);
        const angle = angles.getX(i) + speed * delta;
        const phase = phases.getX(i);
        const type = types.getX(i);
        
        angles.setX(i, angle);
        
        const verticalSpeed = 0.1 + speed * 2;
        const currentY = positions.getY(i);
        let newY = currentY - verticalSpeed * delta;
        
        if (newY < -150) {
          newY = 150;
          angles.setX(i, Math.random() * Math.PI * 2);
        }
        
        const spiralRadius = distance * (0.15 + Math.sin(time * speed * 0.5 + phase) * 0.05);
        
        positions.setXYZ(
          i,
          spiralRadius * Math.cos(angle),
          newY,
          spiralRadius * Math.sin(angle)
        );
        
        const pulse = (Math.sin(time * 2 + phase) + 1) * 0.5;
        const baseAlpha = type < 0.4 ? 0.15 : type < 0.7 ? 0.1 : 0.08;
        alphas.setX(i, baseAlpha + pulse * 0.15);
        
        const baseSize = sizes.getX(i);
        sizes.setX(i, baseSize * (0.8 + pulse * 0.4));
      }
      
      positions.needsUpdate = true;
      alphas.needsUpdate = true;
      sizes.needsUpdate = true;
    }
    
    if (starsRef.current) {
      const alphas = starGeometry.getAttribute('alpha') as THREE.BufferAttribute;
      const twinkleSpeeds = starGeometry.getAttribute('twinkleSpeed') as THREE.BufferAttribute;
      const twinklePhases = starGeometry.getAttribute('twinklePhase') as THREE.BufferAttribute;
      
      for (let i = 0; i < STAR_COUNT; i++) {
        const speed = twinkleSpeeds.getX(i);
        const phase = twinklePhases.getX(i);
        const twinkle = (Math.sin(time * speed + phase) + 1) * 0.5;
        alphas.setX(i, 0.2 + twinkle * 0.5);
      }
      
      alphas.needsUpdate = true;
    }
  });

  return (
    <>
      <points ref={pointsRef} geometry={particleGeometry} material={particleMaterial} />
      <points ref={starsRef} geometry={starGeometry} material={starMaterial} />
    </>
  );
}

function VolumetricLightShafts() {
  const shaftRefs = useRef<Array<THREE.Mesh | null>>(null);
  const timeRef = useRef(0);

  const shafts = useMemo(() => {
    const meshes: THREE.Mesh[] = [];
    const colors = [0x00e5ff, 0xb87dff, 0x00ff88];
    
    for (let i = 0; i < 6; i++) {
      const geometry = new THREE.ConeGeometry(80, 200, 32, 1, true);
      const material = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.02,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(
        (Math.random() - 0.5) * 100,
        -100,
        (Math.random() - 0.5) * 100
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.y = Math.random() * Math.PI * 2;
      mesh.scale.setScalar(0.5 + Math.random() * 0.5);
      
      meshes.push(mesh);
    }
    
    return meshes;
  }, []);

  useFrame((_, delta) => {
    timeRef.current += delta;
    const time = timeRef.current;
    
    if (shaftRefs.current) {
      shaftRefs.current.forEach((shaft, i) => {
        if (shaft) {
          const material = shaft.material as THREE.MeshBasicMaterial;
          const pulse = Math.sin(time * 0.3 + i * 2) * 0.5 + 0.5;
          material.opacity = 0.015 + pulse * 0.025;
          shaft.rotation.y += delta * 0.005 * (i % 2 === 0 ? 1 : -1);
        }
      });
    }
  });

  return (
    <group>
      {shafts.map((shaft, i) => (
        <primitive key={i} object={shaft} ref={(el: THREE.Mesh | null) => { if (shaftRefs.current) shaftRefs.current[i] = el; }} />
      ))}
    </group>
  );
}

function GridFloor() {
  const gridRef = useRef<THREE.GridHelper>(null);
  const planeRef = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);

  useFrame((_, delta) => {
    timeRef.current += delta;
    const time = timeRef.current;
    
    if (gridRef.current) {
      const material = gridRef.current.material as THREE.Material;
      if (Array.isArray(material)) {
        material.forEach(m => {
          if ('opacity' in m) {
            m.opacity = 0.03 + Math.sin(time * 0.5) * 0.01;
          }
        });
      } else if ('opacity' in material) {
        material.opacity = 0.03 + Math.sin(time * 0.5) * 0.01;
      }
    }
    
    if (planeRef.current) {
      const material = planeRef.current.material as THREE.MeshBasicMaterial;
      material.opacity = 0.02 + Math.sin(time * 0.7) * 0.01;
    }
  });

  return (
    <group position={[0, -120, 0]}>
      <gridHelper ref={gridRef} args={[400, 80, '#00e5ff', '#b87dff']} />
      <mesh ref={planeRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial 
          color="#03050a" 
          transparent 
          opacity={0.02}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function AtmosphereBackground() {
  return (
    <div className="fixed inset-0 -z-10" aria-hidden="true">
      <Canvas
        camera={{ position: [0, 50, 100], fov: 60, near: 1, far: 2000 }}
        style={{ width: '100%', height: '100%', display: 'block' }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false }}
        shadows={false}
        onCreated={({ gl }) => {
          gl.setClearColor(0x03050a, 0);
        }}
      >
        <color attach="background" args={['#03050a']} />
        <fog attach="fog" args={['#03050a', 100, 1000]} />
        
        <ambientLight intensity={0.15} color="#1a2a4a" />
        <directionalLight position={[100, 200, 100]} intensity={0.1} color="#00e5ff" />
        <directionalLight position={[-100, -200, -100]} intensity={0.05} color="#b87dff" />
        
        <AtmosphereParticles />
        <VolumetricLightShafts />
        <GridFloor />
      </Canvas>
    </div>
  );
}

export function AtmosphereProvider({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <AtmosphereBackground />
      <div className="relative z-10">
        {children}
      </div>
    </div>
  );
}