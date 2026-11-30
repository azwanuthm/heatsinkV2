import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildSlimCoolerAssembly, BuiltAssembly } from '../core/geometryBuilder';
import { exportGroupToSTL } from '../core/cadExporter';
import { CameraView, CoupledThermalResult, SlimCoolerParams } from '../core/types';

export interface Viewport3DHandle {
  setCameraView: (view: CameraView) => void;
  exportHeatsinkSTL: () => void;
  exportRotorSTL: () => void;
}

interface Props {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  isSpinning: boolean;
  isSectionView: boolean;
  isExploded: boolean;
  showAirflow: boolean;
}

const Viewport3D = forwardRef<Viewport3DHandle, Props>(
  ({ params, result, isSpinning, isSectionView, isExploded, showAirflow }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const rootGroupRef = useRef<THREE.Group | null>(null);
    const assemblyRef = useRef<BuiltAssembly | null>(null);
    const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0));

    // Refs untuk animasi tanpa re-init scene
    const animStateRef = useRef({
      isSpinning,
      isExploded,
      rpm: params.rpm,
      explodeProgress: 0,
    });

    animStateRef.current.isSpinning = isSpinning;
    animStateRef.current.isExploded = isExploded;
    animStateRef.current.rpm = params.rpm;

    useImperativeHandle(ref, () => ({
      setCameraView(view: CameraView) {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        const d = 0.165;
        if (view === 'isometric') cam.position.set(d * 0.82, d * 0.72, d * 0.88);
        else if (view === 'front') cam.position.set(0, 0.02, d * 1.15);
        else if (view === 'side') cam.position.set(d * 1.15, 0.02, 0);
        else if (view === 'top') cam.position.set(0, d * 1.25, 0.005);
        ctrl.target.set(0, 0.012, 0);
        ctrl.update();
      },
      exportHeatsinkSTL() {
        const asm = assemblyRef.current;
        if (!asm) return;
        exportGroupToSTL(
          asm.heatsinkGroup,
          'SlimHeatsinkBody',
          `heatsink-${params.topology}-${Math.round(params.baseWidthMm)}x${Math.round(params.totalHeightMm)}mm.stl`
        );
      },
      exportRotorSTL() {
        const asm = assemblyRef.current;
        if (!asm) return;
        exportGroupToSTL(
          asm.rotorGroup,
          'EmbeddedFanRotor',
          `rotor-${Math.round(result.fan.fanDiameterMm)}mm-${params.bladeCount}bilah.stl`
        );
      },
    }));

    // 1. Inisialisasi Scene, Studio Lighting, Grid & Loop Animasi
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#f8fafc');
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(
        38,
        container.clientWidth / container.clientHeight,
        0.005,
        5
      );
      camera.position.set(0.135, 0.118, 0.145);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.localClippingEnabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 0.06;
      controls.maxDistance = 0.45;
      controls.target.set(0, 0.012, 0);
      controls.update();
      controlsRef.current = controls;

      // Pencahayaan Studio Cerah (Tema axialfan.jpg)
      const hemiLight = new THREE.HemisphereLight('#ffffff', '#cbd5e1', 1.15);
      scene.add(hemiLight);

      const dirLight = new THREE.DirectionalLight('#ffffff', 1.35);
      dirLight.position.set(0.18, 0.32, 0.22);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 1024;
      dirLight.shadow.mapSize.height = 1024;
      dirLight.shadow.bias = -0.0005;
      scene.add(dirLight);

      const fillLight = new THREE.DirectionalLight('#e0f2fe', 0.65);
      fillLight.position.set(-0.22, 0.14, -0.18);
      scene.add(fillLight);

      // Grid Perspektif Halus di lantai
      const grid = new THREE.GridHelper(0.42, 42, '#cbd5e1', '#e2e8f0');
      grid.position.y = -0.0045;
      scene.add(grid);

      // Satah bayang halus
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.5),
        new THREE.ShadowMaterial({ opacity: 0.08 })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = -0.0044;
      shadowPlane.receiveShadow = true;
      scene.add(shadowPlane);

      const rootGroup = new THREE.Group();
      scene.add(rootGroup);
      rootGroupRef.current = rootGroup;

      let frameId = 0;
      const clock = new THREE.Clock();

      const animate = () => {
        frameId = requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
        const st = animStateRef.current;
        const asm = assemblyRef.current;

        if (asm) {
          if (st.isSpinning) {
            // Kelajuan visual diperlahankan supaya bilah jelas kelihatan
            const visualRadPerSec = Math.min(18, (st.rpm / 60) * 0.45);
            asm.rotorGroup.rotation.y -= visualRadPerSec * dt;
          }

          // Interpolasi licin untuk Mod Meletup (Exploded View)
          const targetExp = st.isExploded ? 1 : 0;
          st.explodeProgress += (targetExp - st.explodeProgress) * Math.min(1, dt * 8);
          asm.rotorGroup.position.y = asm.rotorBaseY + st.explodeProgress * 0.038;
          asm.chipGroup.position.y = -st.explodeProgress * 0.022;
        }

        controls.update();
        renderer.render(scene, camera);
      };
      animate();

      const handleResize = () => {
        if (!container) return;
        camera.aspect = container.clientWidth / container.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(container.clientWidth, container.clientHeight);
      };
      window.addEventListener('resize', handleResize);

      return () => {
        cancelAnimationFrame(frameId);
        window.removeEventListener('resize', handleResize);
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    // 2. Bina Semula Geometri 3D apabila parameter berubah
    useEffect(() => {
      const rootGroup = rootGroupRef.current;
      if (!rootGroup) return;

      // Bersihkan geometri terdahulu untuk elak kebocoran memori WebGL
      while (rootGroup.children.length > 0) {
        const child = rootGroup.children[0];
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        rootGroup.remove(child);
      }

      const planes = isSectionView ? [clipPlaneRef.current] : [];
      const built = buildSlimCoolerAssembly(params, result, planes);
      built.airflowGroup.visible = showAirflow;

      // Kekalkan kedudukan mod meletup semasa
      const exp = animStateRef.current.explodeProgress;
      built.rotorGroup.position.y = built.rotorBaseY + exp * 0.038;
      built.chipGroup.position.y = -exp * 0.022;

      rootGroup.add(built.heatsinkGroup);
      rootGroup.add(built.rotorGroup);
      rootGroup.add(built.chipGroup);
      rootGroup.add(built.airflowGroup);

      assemblyRef.current = built;
    }, [params, result, isSectionView, showAirflow]);

    return (
      <div
        ref={containerRef}
        className="relative h-full w-full cursor-grab active:cursor-grabbing"
      />
    );
  }
);

Viewport3D.displayName = 'Viewport3D';
export default Viewport3D;
