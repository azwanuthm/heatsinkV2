import * as THREE from 'three';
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
  let stl = `solid ${solidName}
`;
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
        stl += `facet normal ${cb.x.toFixed(6)} ${cb.y.toFixed(6)} ${cb.z.toFixed(6)}
`;
        stl += `  outer loop
`;
        // Tukar meter -> milimeter untuk SolidWorks / CAD
        stl += `    vertex ${(vA.x * 1000).toFixed(4)} ${(vA.y * 1000).toFixed(4)} ${(vA.z * 1000).toFixed(4)}
`;
        stl += `    vertex ${(vB.x * 1000).toFixed(4)} ${(vB.y * 1000).toFixed(4)} ${(vB.z * 1000).toFixed(4)}
`;
        stl += `    vertex ${(vC.x * 1000).toFixed(4)} ${(vC.y * 1000).toFixed(4)} ${(vC.z * 1000).toFixed(4)}
`;
        stl += `  endloop
endfacet
`;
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

  stl += `endsolid ${solidName}
`;
  triggerDownload(new Blob([stl], { type: 'application/sla' }), filename);
}

let isOCInitialized = false;

async function initOpenCascade() {
  if (isOCInitialized) return;
  const { setOC } = await import('replicad');
  // @ts-ignore - fail wasm diuruskan oleh Vite ?url
  const opencascade = (await import('replicad-opencascadejs/src/replicad_single.js')).default;
  // @ts-ignore
  const opencascadeWasm = (await import('replicad-opencascadejs/src/replicad_single.wasm?url')).default;

  const OC = await (opencascade as any)({
    locateFile: () => opencascadeWasm,
  });

  setOC(OC);
  isOCInitialized = true;
}

/**
 * Eksport Multi-Body .STEP (Heatsink dengan poket potongan Boolean + Rotor Hub + Cip Silikon)
 * Sedia untuk SolidWorks Flow Simulation (Rotating Region)
 */
export async function exportMultiBodySTEP(params: SlimCoolerParams): Promise<void> {
  await initOpenCascade();

  const { makeBaseBox, makeCylinder, makeCompound } = await import('replicad');

  const W = params.baseWidthMm;
  const L = params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm;
  const tb = params.baseThicknessMm;
  const finH = Math.max(4, params.totalHeightMm - tb);
  const tFin = params.finThicknessMm;
  const N = params.finCount;

  const rFan = params.hubRadiusMm + params.bladeSpanMm;
  const rPocket = rFan + params.tipClearanceMm;
  const rHub = params.hubRadiusMm;
  const rotorH = Math.min(finH - 1, params.rotorHeightMm);

  // 1. Bina Badan Heatsink (paksi Z = menegak dalam piawaian STEP)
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

  // 2. Bina Jasad Rotor (Rotating Region Reference Body)
  const rotorBody = makeCylinder(rHub, rotorH, [0, 0, tb + 2], [0, 0, 1]);

  // 3. Bina Jasad Cip Silikon di bawah tapak
  const dieW = Math.min(W * 0.42, 30);
  const chipBody = makeBaseBox(dieW, dieW, 2.2).translate([0, 0, -2.2]);

  // Gabung sebagai Multi-Body Compound
  const compound = makeCompound([heatSink, rotorBody, chipBody]);
  const blob = compound.blobSTEP();

  const tag = params.topology === 'radial' ? 'radial' : 'square';
  triggerDownload(
    blob,
    `slim-heatsink-${tag}-${Math.round(W)}x${Math.round(params.totalHeightMm)}mm.step`
  );
}
