import * as THREE from 'three';
import { MATERIALS } from '../config/slimPresets';
import {
  getBladeSweepMm,
  getStationChordMm,
  getThinAirfoilPoints,
} from './fanPhysics';
import { CoupledThermalResult, SlimCoolerParams } from './types';

const MM_TO_M = 0.001;

export interface BuiltAssembly {
  heatsinkGroup: THREE.Group;
  rotorGroup: THREE.Group;
  chipGroup: THREE.Group;
  airflowGroup: THREE.Group;
  rotorBaseY: number;
}

/**
 * Membina satu bilah kipas 3D (lofted Thin-Airfoil) berpaksi pada paksi-Y menegak.
 * Putaran CW dari atas (+Y) menggerakkan bilah pada +X ke arah +Z:
 * - Leading Edge (bulat) di hadapan-atas (+Z, +Y)
 * - Forward Sweep (+) melengkung progresif ke arah +Z (arah putaran)
 * - Udara ditolak ke bawah (-Y) ke arah sirip heatsink
 */
function createLoftedBladeGeometry(
  params: SlimCoolerParams,
  result: CoupledThermalResult
): THREE.BufferGeometry {
  const samples = 16;
  const ptsPerRing = samples * 2 + 1;
  const spanSteps = 14;

  const rHub = params.hubRadiusMm * MM_TO_M;
  const span = params.bladeSpanMm * MM_TO_M;
  const maxBladeH = Math.max(4, params.rotorHeightMm - 1.2) * MM_TO_M;

  const stations = result.fan.stations;
  const getTwistRad = (f: number) => {
    const scaled = f * (stations.length - 1);
    const i0 = Math.min(stations.length - 1, Math.floor(scaled));
    const i1 = Math.min(stations.length - 1, i0 + 1);
    const t = scaled - i0;
    const deg = stations[i0].twistDeg * (1 - t) + stations[i1].twistDeg * t;
    const clampedDeg = Math.max(8, Math.min(72, deg));
    return (clampedDeg * Math.PI) / 180;
  };

  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanSteps; s++) {
    const f = s / spanSteps;
    // Benam sedikit ke dalam hab untuk cantuman kukuh
    const r = rHub - 0.0012 + f * (span + 0.0012);
    const chord = getStationChordMm(f, params) * MM_TO_M;
    const twistRad = getTwistRad(f);

    const camberPct =
      params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;
    const thickPct =
      params.thickRootPct + (params.thickTipPct - params.thickRootPct) * f;
    const profile = getThinAirfoilPoints(camberPct, thickPct, samples);

    // Sapuan sabit (Forward +Z mengikut arah putaran CW)
    const sweepZ = getBladeSweepMm(f, params) * MM_TO_M;

    // Hadkan unjuran ketinggian paksi supaya bilah muat dalam rotorHeightMm
    const projectedH = chord * Math.sin(twistRad);
    const chordScale = projectedH > maxBladeH ? maxBladeH / projectedH : 1.0;
    const effChord = chord * chordScale;

    for (let p = 0; p < ptsPerRing; p++) {
      // (0.45 - x) meletakkan Leading Edge (x=0) di hadapan (+Z, +Y)
      const lx = (0.45 - profile[p].x) * effChord;
      const ly = profile[p].y * effChord;

      // Putarkan kord dalam satah Z-Y dan tambah sapuan sabit
      const zLocal = lx * Math.cos(twistRad) - ly * Math.sin(twistRad) + sweepZ;
      const yLocal = lx * Math.sin(twistRad) + ly * Math.cos(twistRad);

      // Unjurkan ke atas permukaan silinder jejari r supaya hujung bilah sentiasa bulat tepat
      const angle = zLocal / Math.max(0.004, r);
      const xCyl = r * Math.cos(angle);
      const zCyl = r * Math.sin(angle);

      positions.push(xCyl, yLocal, zCyl);
    }
  }

  // Sambungkan cincin menjadi segitiga (outward normals)
  for (let s = 0; s < spanSteps; s++) {
    const ring0 = s * ptsPerRing;
    const ring1 = (s + 1) * ptsPerRing;
    for (let p = 0; p < ptsPerRing; p++) {
      const pNext = (p + 1) % ptsPerRing;
      const a = ring0 + p;
      const b = ring1 + p;
      const c = ring1 + pNext;
      const d = ring0 + pNext;
      indices.push(a, c, b);
      indices.push(a, d, c);
    }
  }

  // Tutup hujung bilah (tip cap)
  const tipRingStart = spanSteps * ptsPerRing;
  const tipCenterIdx = positions.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (let p = 0; p < ptsPerRing; p++) {
    cx += positions[(tipRingStart + p) * 3];
    cy += positions[(tipRingStart + p) * 3 + 1];
    cz += positions[(tipRingStart + p) * 3 + 2];
  }
  positions.push(cx / ptsPerRing, cy / ptsPerRing, cz / ptsPerRing);
  for (let p = 0; p < ptsPerRing; p++) {
    const pNext = (p + 1) % ptsPerRing;
    indices.push(tipRingStart + p, tipRingStart + pNext, tipCenterIdx);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Membina keseluruhan pemasangan 3D: Heatsink + Rotor Embedded + Cip + Garis Aliran
 */
export function buildSlimCoolerAssembly(
  params: SlimCoolerParams,
  result: CoupledThermalResult,
  clippingPlanes: THREE.Plane[]
): BuiltAssembly {
  const matSpec = MATERIALS[params.materialId];

  const metalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(matSpec.colorHex),
    metalness: matSpec.metalness,
    roughness: matSpec.roughness,
    clippingPlanes,
    clipShadows: true,
    side: THREE.DoubleSide,
  });

  const darkPlasticMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1e293b'),
    metalness: 0.18,
    roughness: 0.45,
    clippingPlanes,
    clipShadows: true,
    side: THREE.DoubleSide,
  });

  const hubStickerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f8fafc'),
    metalness: 0.1,
    roughness: 0.6,
    clippingPlanes,
  });

  const heatsinkGroup = new THREE.Group();
  heatsinkGroup.name = 'HeatsinkBody';

  const W = params.baseWidthMm * MM_TO_M;
  const L =
    (params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm) *
    MM_TO_M;
  const tb = params.baseThicknessMm * MM_TO_M;
  const finH = result.finHeightMm * MM_TO_M;
  const tFin = params.finThicknessMm * MM_TO_M;
  const rPocket = (result.fan.pocketDiameterMm / 2) * MM_TO_M;
  const rHubBoss = Math.max(0.006, params.hubRadiusMm * 0.78 * MM_TO_M);
  const bossH = Math.min(0.004, finH * 0.25);

  if (params.topology === 'square-pocket') {
    const baseGeom = new THREE.BoxGeometry(W, tb, L);
    const baseMesh = new THREE.Mesh(baseGeom, metalMat);
    baseMesh.position.set(0, tb / 2, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    heatsinkGroup.add(baseMesh);

    const N = params.finCount;
    const pitch = N > 1 ? (W - tFin) / (N - 1) : 0;

    for (let i = 0; i < N; i++) {
      const x = N > 1 ? -W / 2 + tFin / 2 + i * pitch : 0;
      const absX = Math.abs(x);

      const isCornerFin = absX > W / 2 - 0.009;
      const effectiveHalfL = isCornerFin ? L / 2 - 0.008 : L / 2;

      if (absX < rPocket - tFin * 0.3) {
        const zCut = Math.sqrt(Math.max(0, rPocket * rPocket - absX * absX));
        const segLen = effectiveHalfL - zCut;
        if (segLen > 0.0015) {
          const gFront = new THREE.BoxGeometry(tFin, finH, segLen);
          const mFront = new THREE.Mesh(gFront, metalMat);
          mFront.position.set(x, tb + finH / 2, zCut + segLen / 2);
          mFront.castShadow = true;
          mFront.receiveShadow = true;
          heatsinkGroup.add(mFront);

          const gBack = new THREE.BoxGeometry(tFin, finH, segLen);
          const mBack = new THREE.Mesh(gBack, metalMat);
          mBack.position.set(x, tb + finH / 2, -(zCut + segLen / 2));
          mBack.castShadow = true;
          mBack.receiveShadow = true;
          heatsinkGroup.add(mBack);
        }
      } else {
        if (params.cableSlot && x > rPocket && Math.abs(x) < W / 2 - 0.003) {
          const slotHalf = 0.0035;
          const segLen = effectiveHalfL - slotHalf;
          if (segLen > 0.002) {
            const g1 = new THREE.BoxGeometry(tFin, finH, segLen);
            const m1 = new THREE.Mesh(g1, metalMat);
            m1.position.set(x, tb + finH / 2, slotHalf + segLen / 2);
            m1.castShadow = true;
            m1.receiveShadow = true;
            heatsinkGroup.add(m1);

            const g2 = new THREE.BoxGeometry(tFin, finH, segLen);
            const m2 = new THREE.Mesh(g2, metalMat);
            m2.position.set(x, tb + finH / 2, -(slotHalf + segLen / 2));
            m2.castShadow = true;
            m2.receiveShadow = true;
            heatsinkGroup.add(m2);
          }
        } else {
          const gFull = new THREE.BoxGeometry(tFin, finH, effectiveHalfL * 2);
          const mFull = new THREE.Mesh(gFull, metalMat);
          mFull.position.set(x, tb + finH / 2, 0);
          mFull.castShadow = true;
          mFull.receiveShadow = true;
          heatsinkGroup.add(mFull);
        }
      }
    }

    const holeOffsetX = W / 2 - 0.0055;
    const holeOffsetZ = L / 2 - 0.0055;
    const screwGeom = new THREE.CylinderGeometry(0.0022, 0.0022, tb + 0.001, 16);
    const screwMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.8,
      roughness: 0.3,
      clippingPlanes,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const sMesh = new THREE.Mesh(screwGeom, screwMat);
        sMesh.position.set(sx * holeOffsetX, tb / 2, sz * holeOffsetZ);
        heatsinkGroup.add(sMesh);
      }
    }

    if (params.cableSlot) {
      const wireColors = ['#0f172a', '#eab308', '#22c55e', '#3b82f6'];
      wireColors.forEach((col, idx) => {
        const wGeom = new THREE.CylinderGeometry(0.0007, 0.0007, W / 2 + 0.012, 8);
        wGeom.rotateZ(Math.PI / 2);
        const wMesh = new THREE.Mesh(
          wGeom,
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, clippingPlanes })
        );
        wMesh.position.set((W / 2 + 0.012) / 2, tb + 0.0012, (idx - 1.5) * 0.0015);
        heatsinkGroup.add(wMesh);
      });
    }
  } else {
    const rOuter = W / 2;
    const baseGeom = new THREE.CylinderGeometry(rOuter, rOuter, tb, 64);
    const baseMesh = new THREE.Mesh(baseGeom, metalMat);
    baseMesh.position.set(0, tb / 2, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    heatsinkGroup.add(baseMesh);

    const radialLen = Math.max(0.004, rOuter - rPocket);
    const finGeom = new THREE.BoxGeometry(radialLen, finH, tFin);
    const N = params.finCount;
    for (let i = 0; i < N; i++) {
      const angle = (i / N) * Math.PI * 2;
      const finMesh = new THREE.Mesh(finGeom, metalMat);
      const rCenter = rPocket + radialLen / 2;
      finMesh.position.set(
        Math.cos(angle) * rCenter,
        tb + finH / 2,
        Math.sin(angle) * rCenter
      );
      finMesh.rotation.y = -angle;
      finMesh.castShadow = true;
      finMesh.receiveShadow = true;
      heatsinkGroup.add(finMesh);
    }

    const bracketR = rOuter + 0.0055;
    const pinGeom = new THREE.CylinderGeometry(0.0038, 0.0032, finH * 0.85, 16);
    const capGeom = new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 16);
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      const px = Math.cos(ang) * bracketR;
      const pz = Math.sin(ang) * bracketR;
      const pin = new THREE.Mesh(pinGeom, darkPlasticMat);
      pin.position.set(px, tb + finH * 0.42, pz);
      pin.castShadow = true;
      heatsinkGroup.add(pin);

      const cap = new THREE.Mesh(capGeom, darkPlasticMat);
      cap.position.set(px, tb + finH * 0.85, pz);
      heatsinkGroup.add(cap);
    }
  }

  const bossGeom = new THREE.CylinderGeometry(rHubBoss, rHubBoss * 1.06, bossH, 32);
  const bossMesh = new THREE.Mesh(bossGeom, metalMat);
  bossMesh.position.set(0, tb + bossH / 2, 0);
  bossMesh.receiveShadow = true;
  heatsinkGroup.add(bossMesh);

  // =========================================================
  // 2. ROTOR KIPAS EMBEDDED (+ BARRIER RING JIKA AKTIF)
  // =========================================================
  const rotorGroup = new THREE.Group();
  rotorGroup.name = 'EmbeddedFanRotor';

  const rHub = params.hubRadiusMm * MM_TO_M;
  const rTip = (params.hubRadiusMm + params.bladeSpanMm) * MM_TO_M;
  const rotorH = Math.min(finH - 0.001, params.rotorHeightMm * MM_TO_M);
  const rotorBaseY = tb + bossH + rotorH / 2 + 0.001;

  const hubGeom = new THREE.CylinderGeometry(rHub, rHub, rotorH, 40);
  const hubMesh = new THREE.Mesh(hubGeom, darkPlasticMat);
  hubMesh.castShadow = true;
  hubMesh.receiveShadow = true;
  rotorGroup.add(hubMesh);

  const stickerGeom = new THREE.CylinderGeometry(rHub * 0.72, rHub * 0.72, 0.0004, 32);
  const stickerMesh = new THREE.Mesh(stickerGeom, hubStickerMat);
  stickerMesh.position.set(0, rotorH / 2 + 0.0002, 0);
  rotorGroup.add(stickerMesh);

  const bladeGeom = createLoftedBladeGeometry(params, result);
  for (let b = 0; b < params.bladeCount; b++) {
    const bladeMesh = new THREE.Mesh(bladeGeom, darkPlasticMat);
    bladeMesh.rotation.y = (b / params.bladeCount) * Math.PI * 2;
    bladeMesh.castShadow = true;
    bladeMesh.receiveShadow = true;
    rotorGroup.add(bladeMesh);
  }

  // Barrier Ring (Gelang Hujung Gaya Axial-Tech GPU)
  if (params.barrierRing) {
    const ringThick = 0.0012;
    const ringH = rotorH * 0.72;
    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, rTip + ringThick, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rTip - 0.0004, 0, Math.PI * 2, true);
    ringShape.holes.push(hole);

    const ringGeom = new THREE.ExtrudeGeometry(ringShape, {
      depth: ringH,
      bevelEnabled: false,
      curveSegments: 48,
    });
    ringGeom.rotateX(Math.PI / 2);
    ringGeom.translate(0, ringH / 2, 0);
    const ringMesh = new THREE.Mesh(ringGeom, darkPlasticMat);
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    rotorGroup.add(ringMesh);
  }

  rotorGroup.position.set(0, rotorBaseY, 0);

  // =========================================================
  // 3. CIP SILIKON & SUBSTRAT PCB
  // =========================================================
  const chipGroup = new THREE.Group();
  chipGroup.name = 'SiliconChipSource';

  const dieSize = Math.min(W * 0.42, 0.036);
  const dieGeom = new THREE.BoxGeometry(dieSize, 0.0022, dieSize);
  const dieMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    metalness: 0.4,
    roughness: 0.25,
    clippingPlanes,
  });
  const dieMesh = new THREE.Mesh(dieGeom, dieMat);
  dieMesh.position.set(0, -0.0011, 0);
  chipGroup.add(dieMesh);

  const pcbGeom = new THREE.BoxGeometry(dieSize * 1.45, 0.0018, dieSize * 1.45);
  const pcbMat = new THREE.MeshStandardMaterial({
    color: '#15803d',
    roughness: 0.6,
    clippingPlanes,
  });
  const pcbMesh = new THREE.Mesh(pcbGeom, pcbMat);
  pcbMesh.position.set(0, -0.0031, 0);
  chipGroup.add(pcbMesh);

  // =========================================================
  // 4. VISUALISASI GARIS ALIRAN UDARA
  // =========================================================
  const airflowGroup = new THREE.Group();
  airflowGroup.name = 'AirflowStreamlines';

  const streamMat = new THREE.MeshBasicMaterial({
    color: '#3b82f6',
    transparent: true,
    opacity: 0.55,
    clippingPlanes,
  });

  const rMidFan = (params.hubRadiusMm + params.bladeSpanMm * 0.6) * MM_TO_M;
  const rOutAir = (W / 2) * 1.18;
  const topY = tb + finH + 0.024;
  const midFinY = tb + finH * 0.45;

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c * rMidFan * 0.85, topY, s * rMidFan * 0.85),
      new THREE.Vector3(c * rMidFan, tb + finH * 0.9, s * rMidFan),
      new THREE.Vector3(c * (rPocket + 0.003), midFinY, s * (rPocket + 0.003)),
      new THREE.Vector3(c * rOutAir, midFinY * 0.92, s * rOutAir),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.00075, 6, false), streamMat);
    airflowGroup.add(tube);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.006, 8), streamMat);
    cone.position.set(c * rOutAir, midFinY * 0.92, s * rOutAir);
    cone.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(c, -0.05, s).normalize()
    );
    airflowGroup.add(cone);
  }

  return {
    heatsinkGroup,
    rotorGroup,
    chipGroup,
    airflowGroup,
    rotorBaseY,
  };
}
