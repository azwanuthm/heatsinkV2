import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { exportGroupToSTL } from '../core/cadExporter';
import { buildSlimCoolerAssembly, BuiltAssembly } from '../core/geometryBuilder';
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
  showHeatmap: boolean;
  showRotatingRegion: boolean;
}

const Viewport3D = forwardRef<Viewport3DHandle, Props>(
  (
    {
      params,
      result,
      isSpinning,
      isSectionView,
      isExploded,
      showAirflow,
      showHeatmap,
      showRotatingRegion,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const rootGroupRef = useRef<THREE.Group | null>(null);
    const assemblyRef = useRef<BuiltAssembly | null>(null);
    const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0));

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
        const d = Math.max(0.15, (params.baseWidthMm / 92) * 0.175);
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

    // 1. Inisialisasi Scene, Bright Studio Lighting, Grid & Loop Animasi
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
      camera.position.set(0.145, 0.125, 0.155);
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
      controls.maxDistance = 0.55;
      controls.target.set(0, 0.012, 0);
      controls.update();
      controlsRef.current = controls;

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

      const grid = new THREE.GridHelper(0.46, 46, '#cbd5e1', '#e2e8f0');
      grid.position.y = -0.0045;
      scene.add(grid);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.55),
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
            const visualRadPerSec = Math.min(20, (st.rpm / 60) * 0.45);
            asm.rotorGroup.rotation.y -= visualRadPerSec * dt;
          }

          const targetExp = st.isExploded ? 1 : 0;
          st.explodeProgress += (targetExp - st.explodeProgress) * Math.min(1, dt * 8);
          asm.rotorGroup.position.y = asm.rotorBaseY + st.explodeProgress * 0.04;
          asm.rotatingRegionGroup.position.y = st.explodeProgress * 0.04;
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

    // 2. Bina Semula Geometri 3D apabila parameter / lapisan berubah (dengan dispose bersih)
    useEffect(() => {
      const rootGroup = rootGroupRef.current;
      if (!rootGroup) return;

      while (rootGroup.children.length > 0) {
        const child = rootGroup.children[0];
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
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
      const built = buildSlimCoolerAssembly(params, result, planes, showHeatmap);
      built.airflowGroup.visible = showAirflow;
      built.rotatingRegionGroup.visible = showRotatingRegion;

      const exp = animStateRef.current.explodeProgress;
      built.rotorGroup.position.y = built.rotorBaseY + exp * 0.04;
      built.rotatingRegionGroup.position.y = exp * 0.04;
      built.chipGroup.position.y = -exp * 0.022;

      rootGroup.add(built.heatsinkGroup);
      rootGroup.add(built.rotorGroup);
      rootGroup.add(built.chipGroup);
      rootGroup.add(built.airflowGroup);
      rootGroup.add(built.rotatingRegionGroup);

      assemblyRef.current = built;
    }, [params, result, isSectionView, showAirflow, showHeatmap, showRotatingRegion]);

    return (
      <div className="relative h-full w-full">
        <div
          ref={containerRef}
          className="h-full w-full cursor-grab active:cursor-grabbing"
        />
        {/* Legenda Warna Peta Haba 3D (hanya muncul apabila togol Peta Haba 3D aktif) */}
        {showHeatmap && (
          <div className="pointer-events-none absolute bottom-12 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white/92 px-3 py-1.5 shadow-md backdrop-blur-md">
            <span className="text-[10px] font-bold text-slate-600">
              Peta Haba 3D (°C)
            </span>
            <span className="text-[10px] font-semibold text-blue-700">
              {params.ambientTempC.toFixed(0)}°C
            </span>
            <div
              className="h-2.5 w-32 rounded-full border border-slate-200"
              style={{
                background:
                  'linear-gradient(90deg, #2563eb 0%, #06b6d4 25%, #22c55e 50%, #f59e0b 75%, #dc2626 100%)',
              }}
            />
            <span className="text-[10px] font-semibold text-red-600">
              {result.junctionTempC.toFixed(1)}°C
            </span>
          </div>
        )}
      </div>
    );
  }
);

Viewport3D.displayName = 'Viewport3D';
export default Viewport3D;
