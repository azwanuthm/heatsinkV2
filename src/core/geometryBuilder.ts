import * as THREE from 'three';
import { MATERIALS } from '../config/slimPresets';
import {
  getBladeSweepMm,
  getPhysicalBladeTwistDeg,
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
  rotatingRegionGroup: THREE.Group;
  rotorBaseY: number;
}

/**
 * Pemetaan warna terma saintifik (Biru Sejuk -> Sian -> Hijau -> Kuning -> Oren -> Merah Panas)
 */
function thermalColorFromNorm(tNorm: number): THREE.Color {
  const t = Math.max(0, Math.min(1, tNorm));
  const c = new THREE.Color();
  if (t < 0.25) {
    c.lerpColors(new THREE.Color('#2563eb'), new THREE.Color('#06b6d4'), t / 0.25);
  } else if (t < 0.5) {
    c.lerpColors(new THREE.Color('#06b6d4'), new THREE.Color('#22c55e'), (t - 0.25) / 0.25);
  } else if (t < 0.75) {
    c.lerpColors(new THREE.Color('#22c55e'), new THREE.Color('#f59e0b'), (t - 0.5) / 0.25);
  } else {
    c.lerpColors(new THREE.Color('#f59e0b'), new THREE.Color('#dc2626'), (t - 0.75) / 0.25);
  }
  return c;
}

/**
 * Mengira warna haba pada satu titik (x, y, z dalam meter) berasaskan suhu pusat cip,
 * rintangan penyebaran (Lee-Song-Au), dan kecekapan sirip menegak.
 */
function applyThermalVertexColors(
  geom: THREE.BufferGeometry,
  offset: THREE.Vector3,
  rotY: number,
  params: SlimCoolerParams,
  result: CoupledThermalResult
) {
  const pos = geom.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const tb = params.baseThicknessMm * MM_TO_M;
  const finH = result.finHeightMm * MM_TO_M;
  const rDie = (params.dieSizeMm * 0.55) * MM_TO_M;
  const rMax = Math.hypot(
    (params.baseWidthMm / 2) * MM_TO_M,
    ((params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm) / 2) * MM_TO_M
  );

  // Tahap kejatuhan suhu dari pusat ke pinggir dikawal oleh R_spread sebenar
  const tCenter = result.baseCenterTempC;
  const tEdge = result.baseEdgeTempC;
  const tMinScale = params.ambientTempC;
  const tMaxScale = Math.max(tMinScale + 10, result.junctionTempC);

  const etaFin = result.finEfficiencyPct / 100;
  const finTipDropFrac = Math.max(0.06, (1 - etaFin) * 1.45);

  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  for (let i = 0; i < count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);

    const wx = lx * cosR + lz * sinR + offset.x;
    const wy = ly + offset.y;
    const wz = -lx * sinR + lz * cosR + offset.z;

    const r = Math.hypot(wx, wz);
    const rNorm = Math.max(0, Math.min(1, (r - rDie) / Math.max(0.005, rMax - rDie)));
    // Profil suhu jejari (cepat turun di luar die jika k rendah / tapak nipis)
    const tBaseLocal = tCenter - (tCenter - tEdge) * Math.pow(rNorm, 0.78);

    // Kejatuhan suhu sepanjang tinggi sirip menegak
    const hAboveBase = Math.max(0, wy - tb);
    const hNorm = Math.min(1, hAboveBase / Math.max(0.004, finH));
    const tLocal =
      tBaseLocal - (tBaseLocal - params.ambientTempC) * finTipDropFrac * Math.pow(hNorm, 1.35);

    const norm = (tLocal - tMinScale) / (tMaxScale - tMinScale);
    const col = thermalColorFromNorm(norm);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Membina satu bilah kipas 3D (lofted Thin-Airfoil, unjuran silinder)
 * Putaran CW dari atas (+Y) menggerakkan bilah pada +X ke arah +Z.
 */
function createLoftedBladeGeometry(params: SlimCoolerParams): THREE.BufferGeometry {
  const samples = 16;
  const ptsPerRing = samples * 2 + 1;
  const spanSteps = 14;

  const rHub = params.hubRadiusMm * MM_TO_M;
  const span = params.bladeSpanMm * MM_TO_M;
  const maxBladeH = Math.max(4, params.rotorHeightMm - 1.2) * MM_TO_M;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanSteps; s++) {
    const f = s / spanSteps;
    const r = rHub - 0.0012 + f * (span + 0.0012);
    const chord = getStationChordMm(f, params) * MM_TO_M;
    const twistRad = (getPhysicalBladeTwistDeg(f, params) * Math.PI) / 180;

    const camberPct =
      params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;
    const thickPct =
      params.thickRootPct + (params.thickTipPct - params.thickRootPct) * f;
    const profile = getThinAirfoilPoints(camberPct, thickPct, samples);

    const sweepZ = getBladeSweepMm(f, params) * MM_TO_M;

    const projectedH = chord * Math.sin(twistRad);
    const chordScale = projectedH > maxBladeH ? maxBladeH / projectedH : 1.0;
    const effChord = chord * chordScale;

    for (let p = 0; p < ptsPerRing; p++) {
      const lx = (0.45 - profile[p].x) * effChord;
      const ly = profile[p].y * effChord;

      const zLocal = lx * Math.cos(twistRad) - ly * Math.sin(twistRad) + sweepZ;
      const yLocal = lx * Math.sin(twistRad) + ly * Math.cos(twistRad);

      const angle = zLocal / Math.max(0.004, r);
      const xCyl = r * Math.cos(angle);
      const zCyl = r * Math.sin(angle);

      positions.push(xCyl, yLocal, zCyl);
    }
  }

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

  const tipRingStart = spanSteps * ptsPerRing;
  const tipCenterIdx = positions.length / 3;
  let cx = 0,
    cy = 0,
    cz = 0;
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
 * Membina keseluruhan pemasangan 3D:
 * Heatsink (Logam / Peta Haba 3D) + Rotor Embedded + Cip Die Dinamik + Aliran + Rotating Region
 */
export function buildSlimCoolerAssembly(
  params: SlimCoolerParams,
  result: CoupledThermalResult,
  clippingPlanes: THREE.Plane[],
  showHeatmap: boolean
): BuiltAssembly {
  const matSpec = MATERIALS[params.materialId];

  const metalMat = showHeatmap
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.12,
        roughness: 0.42,
        clippingPlanes,
        clipShadows: true,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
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

  const addThermalPart = (
    geom: THREE.BufferGeometry,
    pos: THREE.Vector3,
    rotY = 0
  ) => {
    if (showHeatmap) {
      applyThermalVertexColors(geom, pos, rotY, params, result);
    }
    const mesh = new THREE.Mesh(geom, metalMat);
    mesh.position.copy(pos);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    heatsinkGroup.add(mesh);
  };

  if (params.topology === 'square-pocket') {
    // Subdivide base slightly when heatmap is active so smooth radial gradient appears
    const segs = showHeatmap ? 12 : 1;
    const baseGeom = new THREE.BoxGeometry(W, tb, L, segs, 1, segs);
    addThermalPart(baseGeom, new THREE.Vector3(0, tb / 2, 0));

    const N = params.finCount;
    const pitch = N > 1 ? (W - tFin) / (N - 1) : 0;
    const finSegY = showHeatmap ? 4 : 1;
    const finSegZ = showHeatmap ? 6 : 1;

    for (let i = 0; i < N; i++) {
      const x = N > 1 ? -W / 2 + tFin / 2 + i * pitch : 0;
      const absX = Math.abs(x);

      const isCornerFin = absX > W / 2 - 0.009;
      const effectiveHalfL = isCornerFin ? L / 2 - 0.008 : L / 2;

      if (absX < rPocket - tFin * 0.3) {
        const zCut = Math.sqrt(Math.max(0, rPocket * rPocket - absX * absX));
        const segLen = effectiveHalfL - zCut;
        if (segLen > 0.0015) {
          addThermalPart(
            new THREE.BoxGeometry(tFin, finH, segLen, 1, finSegY, finSegZ),
            new THREE.Vector3(x, tb + finH / 2, zCut + segLen / 2)
          );
          addThermalPart(
            new THREE.BoxGeometry(tFin, finH, segLen, 1, finSegY, finSegZ),
            new THREE.Vector3(x, tb + finH / 2, -(zCut + segLen / 2))
          );
        }
      } else {
        if (params.cableSlot && x > rPocket && Math.abs(x) < W / 2 - 0.003) {
          const slotHalf = 0.0035;
          const segLen = effectiveHalfL - slotHalf;
          if (segLen > 0.002) {
            addThermalPart(
              new THREE.BoxGeometry(tFin, finH, segLen, 1, finSegY, finSegZ),
              new THREE.Vector3(x, tb + finH / 2, slotHalf + segLen / 2)
            );
            addThermalPart(
              new THREE.BoxGeometry(tFin, finH, segLen, 1, finSegY, finSegZ),
              new THREE.Vector3(x, tb + finH / 2, -(slotHalf + segLen / 2))
            );
          }
        } else {
          addThermalPart(
            new THREE.BoxGeometry(tFin, finH, effectiveHalfL * 2, 1, finSegY, finSegZ),
            new THREE.Vector3(x, tb + finH / 2, 0)
          );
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
    const baseGeom = new THREE.CylinderGeometry(rOuter, rOuter, tb, 64, 1);
    addThermalPart(baseGeom, new THREE.Vector3(0, tb / 2, 0));

    const radialLen = Math.max(0.004, rOuter - rPocket);
    const N = params.finCount;
    const finSegX = showHeatmap ? 4 : 1;
    const finSegY = showHeatmap ? 4 : 1;

    for (let i = 0; i < N; i++) {
      const angle = (i / N) * Math.PI * 2;
      const rCenter = rPocket + radialLen / 2;
      const finGeom = new THREE.BoxGeometry(radialLen, finH, tFin, finSegX, finSegY, 1);
      addThermalPart(
        finGeom,
        new THREE.Vector3(Math.cos(angle) * rCenter, tb + finH / 2, Math.sin(angle) * rCenter),
        -angle
      );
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
  addThermalPart(bossGeom, new THREE.Vector3(0, tb + bossH / 2, 0));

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

  const bladeGeom = createLoftedBladeGeometry(params);
  for (let b = 0; b < params.bladeCount; b++) {
    const bladeMesh = new THREE.Mesh(bladeGeom, darkPlasticMat);
    bladeMesh.rotation.y = (b / params.bladeCount) * Math.PI * 2;
    bladeMesh.castShadow = true;
    bladeMesh.receiveShadow = true;
    rotorGroup.add(bladeMesh);
  }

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
  // 3. CIP SILIKON (SAIZ DIE DINAMIK) & SUBSTRAT PCB
  // =========================================================
  const chipGroup = new THREE.Group();
  chipGroup.name = 'SiliconChipSource';

  const dieSize = Math.min(W * 0.85, params.dieSizeMm * MM_TO_M);
  const dieGeom = new THREE.BoxGeometry(dieSize, 0.0022, dieSize);
  const dieMat = new THREE.MeshStandardMaterial({
    color: showHeatmap ? '#ef4444' : '#38bdf8',
    metalness: 0.35,
    roughness: 0.25,
    clippingPlanes,
  });
  const dieMesh = new THREE.Mesh(dieGeom, dieMat);
  dieMesh.position.set(0, -0.0011, 0);
  chipGroup.add(dieMesh);

  const pcbSize = Math.min(W * 0.95, dieSize * 1.45);
  const pcbGeom = new THREE.BoxGeometry(pcbSize, 0.0018, pcbSize);
  const pcbMat = new THREE.MeshStandardMaterial({
    color: '#15803d',
    roughness: 0.6,
    clippingPlanes,
  });
  const pcbMesh = new THREE.Mesh(pcbGeom, pcbMat);
  pcbMesh.position.set(0, -0.0031, 0);
  chipGroup.add(pcbMesh);

  // =========================================================
  // 4. VISUALISASI GARIS ALIRAN UDARA (STREAMLINES)
  // =========================================================
  const airflowGroup = new THREE.Group();
  airflowGroup.name = 'AirflowStreamlines';

  const streamMat = new THREE.MeshBasicMaterial({
    color: '#2563eb',
    transparent: true,
    opacity: 0.55,
    clippingPlanes,
  });

  const bypassMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.7,
    clippingPlanes,
  });

  const rMidFan = (params.hubRadiusMm + params.bladeSpanMm * 0.6) * MM_TO_M;
  const rOutAir = (W / 2) * 1.15;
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
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 20, 0.00075, 6, false),
      streamMat
    );
    airflowGroup.add(tube);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.006, 8), streamMat);
    cone.position.set(c * rOutAir, midFinY * 0.92, s * rOutAir);
    cone.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(c, -0.05, s).normalize()
    );
    airflowGroup.add(cone);

    // Tunjukkan garisan oren aliran pintas atas jika bypass > 35%
    if (result.bypassFractionPct > 35 && i % 2 === 0) {
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(c * rMidFan, tb + finH * 0.72, s * rMidFan),
        new THREE.Vector3(c * (rPocket + 0.002), tb + finH + 0.005, s * (rPocket + 0.002)),
        new THREE.Vector3(c * (rPocket + 0.018), tb + finH + 0.016, s * (rPocket + 0.018)),
      ]);
      const bTube = new THREE.Mesh(
        new THREE.TubeGeometry(bCurve, 14, 0.0007, 6, false),
        bypassMat
      );
      airflowGroup.add(bTube);
    }
  }

  // =========================================================
  // 5. PRATINJAU ZON ROTATING REGION (UNTUK SWFS)
  // =========================================================
  const rotatingRegionGroup = new THREE.Group();
  rotatingRegionGroup.name = 'SwfsRotatingRegion';

  const rRotReg = (result.fan.rotatingRegionDiaMm / 2) * MM_TO_M;
  const hRotReg = rotorH + 0.0014;
  const rrGeom = new THREE.CylinderGeometry(rRotReg, rRotReg, hRotReg, 48);
  const rrMat = new THREE.MeshStandardMaterial({
    color: '#06b6d4',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    roughness: 0.2,
    clippingPlanes,
  });
  const rrMesh = new THREE.Mesh(rrGeom, rrMat);
  rrMesh.position.set(0, rotorBaseY, 0);
  rotatingRegionGroup.add(rrMesh);

  const rrEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(rrGeom),
    new THREE.LineBasicMaterial({ color: '#0891b2', transparent: true, opacity: 0.7 })
  );
  rrEdges.position.set(0, rotorBaseY, 0);
  rotatingRegionGroup.add(rrEdges);

  return {
    heatsinkGroup,
    rotorGroup,
    chipGroup,
    airflowGroup,
    rotatingRegionGroup,
    rotorBaseY,
  };
}
