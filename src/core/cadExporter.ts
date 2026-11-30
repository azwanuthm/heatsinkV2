import * as THREE from 'three';
import {
  evaluateEmbeddedFan,
  getBladeSweepMm,
  getStationChordMm,
  getThinAirfoilPoints,
} from './fanPhysics';
import { SlimCoolerParams } from './types';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Eksport mana-mana THREE.Group kepada fail ASCII .STL dalam unit MILIMETER (mm)
 */
export function exportGroupToSTL(
  group: THREE.Object3D,
  solidName: string,
  filename: string
): void {
  let stl = `solid ${solidName}\n`;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geom = obj.geometry;
      const pos = geom.attributes.position;
      const idx = geom.index;
      const mat = obj.matrixWorld;

      const writeTri = (i1: number, i2: number, i3: number) => {
        vA.fromBufferAttribute(pos, i1).applyMatrix4(mat);
        vB.fromBufferAttribute(pos, i2).applyMatrix4(mat);
        vC.fromBufferAttribute(pos, i3).applyMatrix4(mat);
        cb.subVectors(vC, vB);
        ab.subVectors(vA, vB);
        cb.cross(ab).normalize();
        stl += `facet normal ${cb.x.toFixed(6)} ${cb.y.toFixed(6)} ${cb.z.toFixed(6)}\n`;
        stl += `  outer loop\n`;
        stl += `    vertex ${(vA.x * 1000).toFixed(4)} ${(vA.y * 1000).toFixed(4)} ${(vA.z * 1000).toFixed(4)}\n`;
        stl += `    vertex ${(vB.x * 1000).toFixed(4)} ${(vB.y * 1000).toFixed(4)} ${(vB.z * 1000).toFixed(4)}\n`;
        stl += `    vertex ${(vC.x * 1000).toFixed(4)} ${(vC.y * 1000).toFixed(4)} ${(vC.z * 1000).toFixed(4)}\n`;
        stl += `  endloop\nendfacet\n`;
      };

      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          writeTri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        }
      } else if (pos) {
        for (let i = 0; i < pos.count; i += 3) {
          writeTri(i, i + 1, i + 2);
        }
      }
    }
  });

  stl += `endsolid ${solidName}\n`;
  triggerDownload(new Blob([stl], { type: 'application/sla' }), filename);
}

let ocInstance: any = null;

async function initOpenCascade(): Promise<any> {
  if (ocInstance) return ocInstance;

  const { setOC } = await import('replicad');
  // @ts-ignore - fail wasm diuruskan oleh Vite ?url
  const opencascade = (await import('replicad-opencascadejs/src/replicad_single.js')).default;
  // @ts-ignore
  const opencascadeWasm = (await import('replicad-opencascadejs/src/replicad_single.wasm?url')).default;

  const OC = await (opencascade as any)({
    locateFile: () => opencascadeWasm,
  });

  setOC(OC);
  ocInstance = OC;
  return OC;
}

/**
 * Membina dawai keratan aerofoil 3D (mm) pada stesen jejari u untuk OpenCascade Loft.
 * Paksi-Z ialah tegak ke atas (+Z). Putaran CW dari atas menggerakkan +X ke arah -Y.
 */
function makeBladeSectionWire(
  u: number,
  params: SlimCoolerParams,
  stations: { twistDeg: number }[],
  rotorCenterZ: number,
  maxBladeH: number,
  makeLine: any,
  assembleWire: any
) {
  const f = Math.max(0, Math.min(1, u));
  const r = Math.max(3, params.hubRadiusMm + u * params.bladeSpanMm);

  // Interpolasi sudut twist daripada stesen BEM
  const scaled = f * (stations.length - 1);
  const i0 = Math.min(stations.length - 1, Math.floor(scaled));
  const i1 = Math.min(stations.length - 1, i0 + 1);
  const t = scaled - i0;
  const twistDeg = Math.max(
    8,
    Math.min(72, stations[i0].twistDeg * (1 - t) + stations[i1].twistDeg * t)
  );
  const twistRad = (twistDeg * Math.PI) / 180;

  const chord = getStationChordMm(f, params);
  const projectedH = chord * Math.sin(twistRad);
  const effChord = projectedH > maxBladeH ? (chord * maxBladeH) / projectedH : chord;

  const camberPct =
    params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;
  const thickPct =
    params.thickRootPct + (params.thickTipPct - params.thickRootPct) * f;
  const sweepMm = getBladeSweepMm(f, params);

  const profile = getThinAirfoilPoints(camberPct, thickPct, 18);

  const pts: [number, number, number][] = profile.map(({ x, y }) => {
    const lx = (0.45 - x) * effChord;
    const ly = y * effChord;

    // tang positif = arah putaran CW (menuju -Y dalam satah XY)
    const tang = lx * Math.cos(twistRad) - ly * Math.sin(twistRad) + sweepMm;
    const zLocal = lx * Math.sin(twistRad) + ly * Math.cos(twistRad);

    const angle = -tang / r;
    return [r * Math.cos(angle), r * Math.sin(angle), rotorCenterZ + zLocal];
  });

  const edges: any[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const dist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    if (dist > 1e-4) {
      edges.push(makeLine(p1, p2));
    }
  }

  const wire = assembleWire(edges);
  return wire.wrapped;
}

/**
 * Membina pepejal satu bilah NURBS menggunakan OpenCascade ThruSections (Loft)
 */
function buildLoftedBladeSolid(
  oc: any,
  params: SlimCoolerParams,
  stations: { twistDeg: number }[],
  rotorCenterZ: number,
  maxBladeH: number,
  cast: any,
  makeLine: any,
  assembleWire: any
) {
  const thru = new oc.BRepOffsetAPI_ThruSections(true, false, 1e-3);
  // Mulakan pada u = -0.04 (sedikit di dalam hab) supaya Boolean fuse kukuh
  const uStations = [-0.04, 0.08, 0.25, 0.45, 0.65, 0.85, 1.0];

  for (const u of uStations) {
    const wire = makeBladeSectionWire(
      u,
      params,
      stations,
      rotorCenterZ,
      maxBladeH,
      makeLine,
      assembleWire
    );
    thru.AddWire(wire);
  }

  thru.Build(new oc.Message_ProgressRange_1());
  const solid = cast(thru.Shape());
  thru.delete();
  return solid;
}

/**
 * Eksport Multi-Body .STEP:
 * 1) Badan Heatsink (Poket Bulat / Sirip Jejari + Hub Boss)
 * 2) Rotor Kipas Penuh (Hab + Bilah Lofted NURBS + Barrier Ring jika aktif)
 * 3) Cip Silikon di bawah tapak
 */
export async function exportMultiBodySTEP(params: SlimCoolerParams): Promise<void> {
  const oc = await initOpenCascade();

  const {
    makeBaseBox,
    makeCylinder,
    makeCompound,
    makeLine,
    assembleWire,
    cast,
  } = await import('replicad');

  const fanPerf = evaluateEmbeddedFan(params);

  const W = params.baseWidthMm;
  const L = params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm;
  const tb = params.baseThicknessMm;
  const finH = Math.max(4, params.totalHeightMm - tb);
  const tFin = params.finThicknessMm;
  const N = params.finCount;

  const rHub = params.hubRadiusMm;
  const rTip = params.hubRadiusMm + params.bladeSpanMm;
  const rPocket = fanPerf.pocketDiameterMm / 2;
  const rHubBoss = Math.max(6, rHub * 0.78);
  const bossH = Math.min(4, finH * 0.25);

  const rotorH = Math.min(finH - 1, params.rotorHeightMm);
  const rotorCenterZ = tb + bossH + rotorH / 2 + 1.0;
  const maxBladeH = Math.max(4, rotorH - 1.2);

  // =========================================================
  // 1. BADAN HEATSINK (Paksi Z = menegak)
  // =========================================================
  let heatSink: any;

  if (params.topology === 'square-pocket') {
    heatSink = makeBaseBox(W, L, tb);
    const pitch = N > 1 ? (W - tFin) / (N - 1) : 0;
    for (let i = 0; i < N; i++) {
      const xPos = N > 1 ? -W / 2 + tFin / 2 + i * pitch : 0;
      const fin = makeBaseBox(tFin, L, finH).translate([xPos, 0, tb]);
      heatSink = heatSink.fuse(fin);
    }
    // Potong poket bulat (Boolean Cut) untuk kipas embedded
    const pocketCut = makeCylinder(rPocket, finH + 2, [0, 0, tb], [0, 0, 1]);
    heatSink = heatSink.cut(pocketCut);
  } else {
    const rOuter = W / 2;
    heatSink = makeCylinder(rOuter, tb, [0, 0, 0], [0, 0, 1]);
    const radialLen = Math.max(4, rOuter - rPocket);
    for (let i = 0; i < N; i++) {
      const angleDeg = (i / N) * 360;
      const rMid = rPocket + radialLen / 2;
      const fin = makeBaseBox(radialLen, tFin, finH)
        .translate([rMid, 0, tb])
        .rotate(angleDeg, [0, 0, 0], [0, 0, 1]);
      heatSink = heatSink.fuse(fin);
    }
  }

  // Tambah tapak hab motor (hub boss) pada heatsink
  const hubBoss = makeCylinder(rHubBoss, bossH, [0, 0, tb], [0, 0, 1]);
  heatSink = heatSink.fuse(hubBoss);

  // =========================================================
  // 2. JASAD ROTOR PENUH (Hab + Bilah Lofted NURBS + Barrier Ring)
  // =========================================================
  let rotorBody = makeCylinder(
    rHub,
    rotorH,
    [0, 0, rotorCenterZ - rotorH / 2],
    [0, 0, 1]
  );

  const baseBlade = buildLoftedBladeSolid(
    oc,
    params,
    fanPerf.stations,
    rotorCenterZ,
    maxBladeH,
    cast,
    makeLine,
    assembleWire
  );

  for (let b = 0; b < params.bladeCount; b++) {
    const angleDeg = (b * 360) / params.bladeCount;
    const rotatedBlade =
      b === 0
        ? baseBlade
        : baseBlade.clone().rotate(angleDeg, [0, 0, 0], [0, 0, 1]);
    rotorBody = rotorBody.fuse(rotatedBlade);
  }

  if (params.barrierRing) {
    const ringH = rotorH * 0.72;
    const outerRing = makeCylinder(
      rTip + 1.2,
      ringH,
      [0, 0, rotorCenterZ - ringH / 2],
      [0, 0, 1]
    );
    const innerRingCut = makeCylinder(
      Math.max(4, rTip - 0.4),
      ringH + 2,
      [0, 0, rotorCenterZ - ringH / 2 - 1],
      [0, 0, 1]
    );
    const ringSolid = outerRing.cut(innerRingCut);
    rotorBody = rotorBody.fuse(ringSolid);
  }

  // =========================================================
  // 3. JASAD CIP SILIKON DI BAWAH TAPAK
  // =========================================================
  const dieW = Math.min(W * 0.42, 36);
  const chipBody = makeBaseBox(dieW, dieW, 2.2).translate([0, 0, -2.2]);

  // Gabung ketiga-tiga jasad sebagai Multi-Body Compound
  const compound = makeCompound([heatSink, rotorBody, chipBody]);
  const blob = compound.blobSTEP();

  const tag = params.topology === 'radial' ? 'radial' : 'square';
  triggerDownload(
    blob,
    `slim-heatsink-${tag}-${Math.round(W)}x${Math.round(params.totalHeightMm)}mm.step`
  );
}
