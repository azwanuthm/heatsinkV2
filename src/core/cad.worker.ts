import {
  evaluateEmbeddedFan,
  getBladeSweepMm,
  getPhysicalBladeTwistDeg,
  getStationChordMm,
  getThinAirfoilPoints,
} from './fanPhysics';
import { CadExportMode, SlimCoolerParams } from './types';

let ocReady: Promise<any> | null = null;

async function initCAD(): Promise<any> {
  if (!ocReady) {
    ocReady = (async () => {
      const { setOC } = await import('replicad');
      // @ts-ignore - fail wasm diuruskan oleh Vite ?url
      const opencascade = (await import('replicad-opencascadejs/src/replicad_single.js')).default;
      // @ts-ignore
      const opencascadeWasm = (await import('replicad-opencascadejs/src/replicad_single.wasm?url')).default;

      const oc = await (opencascade as any)({
        locateFile: () => opencascadeWasm,
      });
      setOC(oc);
      return oc;
    })();
  }
  return ocReady;
}

function makeBladeSectionWire(
  u: number,
  params: SlimCoolerParams,
  rotorCenterZ: number,
  maxBladeH: number,
  makeLine: any,
  assembleWire: any
) {
  const f = Math.max(0, Math.min(1, u));
  const r = Math.max(3, params.hubRadiusMm + u * params.bladeSpanMm);

  const twistDeg = getPhysicalBladeTwistDeg(f, params);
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

    // tang positif = arah putaran CW (menuju -Y dalam satah XY STEP)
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

function buildLoftedBladeSolid(
  oc: any,
  params: SlimCoolerParams,
  rotorCenterZ: number,
  maxBladeH: number,
  cast: any,
  makeLine: any,
  assembleWire: any
) {
  const thru = new oc.BRepOffsetAPI_ThruSections(true, false, 1e-3);
  const uStations = [-0.04, 0.08, 0.25, 0.45, 0.65, 0.85, 1.0];

  for (const u of uStations) {
    const wire = makeBladeSectionWire(
      u,
      params,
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

const workerSelf: any = self;

workerSelf.onmessage = async (e: MessageEvent<{ mode: CadExportMode; params: SlimCoolerParams }>) => {
  const { mode, params } = e.data;
  try {
    workerSelf.postMessage({ type: 'progress', message: 'Memuatkan enjin CAD OpenCascade (WASM)...' });
    const oc = await initCAD();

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

    // 1. Bina Badan Heatsink (paksi Z = menegak dalam piawaian STEP)
    workerSelf.postMessage({ type: 'progress', message: 'Membina jasad Heatsink & potongan poket...' });
    let heatSink: any;

    if (params.topology === 'square-pocket') {
      heatSink = makeBaseBox(W, L, tb);
      const pitch = N > 1 ? (W - tFin) / (N - 1) : 0;
      for (let i = 0; i < N; i++) {
        const xPos = N > 1 ? -W / 2 + tFin / 2 + i * pitch : 0;
        const fin = makeBaseBox(tFin, L, finH).translate([xPos, 0, tb]);
        heatSink = heatSink.fuse(fin);
      }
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

    const hubBoss = makeCylinder(rHubBoss, bossH, [0, 0, tb], [0, 0, 1]);
    heatSink = heatSink.fuse(hubBoss);

    // 2. Bina Rotor Penuh (Hab + Bilah Lofted NURBS + Barrier Ring)
    workerSelf.postMessage({ type: 'progress', message: 'Menjana permukaan bilah NURBS (ThruSections)...' });
    let rotorBody = makeCylinder(
      rHub,
      rotorH,
      [0, 0, rotorCenterZ - rotorH / 2],
      [0, 0, 1]
    );

    const baseBlade = buildLoftedBladeSolid(
      oc,
      params,
      rotorCenterZ,
      maxBladeH,
      cast,
      makeLine,
      assembleWire
    );

    workerSelf.postMessage({ type: 'progress', message: `Mencantumkan ${params.bladeCount} bilah pada hab rotor...` });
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
      rotorBody = rotorBody.fuse(outerRing.cut(innerRingCut));
    }

    // 3. Bina Jasad Cip Silikon (Saiz Die Sebenar) di bawah tapak
    const dieW = Math.min(W * 0.85, params.dieSizeMm);
    const chipBody = makeBaseBox(dieW, dieW, 2.2).translate([0, 0, -2.2]);

    const bodies = [heatSink, rotorBody, chipBody];

    // 4. Tambah Jasad Rotating_Region (Khusus untuk SolidWorks Flow Simulation!)
    if (mode === 'step-cfd') {
      workerSelf.postMessage({ type: 'progress', message: 'Membina domain silinder Rotating_Region SWFS...' });
      const rRotReg = fanPerf.rotatingRegionDiaMm / 2;
      const hRotReg = rotorH + 1.4;
      const rotatingRegionBody = makeCylinder(
        rRotReg,
        hRotReg,
        [0, 0, rotorCenterZ - hRotReg / 2],
        [0, 0, 1]
      );
      bodies.push(rotatingRegionBody);
    }

    workerSelf.postMessage({ type: 'progress', message: 'Mengeksport fail .STEP (mm)...' });
    const compound = makeCompound(bodies);
    const blob = compound.blobSTEP();
    const buffer = await blob.arrayBuffer();

    const tag = params.topology === 'radial' ? 'radial' : 'square';
    const suffix = mode === 'step-cfd' ? 'SWFS-CFD-4Body' : 'MultiBody';
    const filename = `slim-heatsink-${tag}-${Math.round(W)}x${Math.round(params.totalHeightMm)}mm-${suffix}.step`;

    workerSelf.postMessage({ type: 'done', buffer, filename }, [buffer]);
  } catch (err: any) {
    workerSelf.postMessage({
      type: 'error',
      message: err?.message || String(err),
    });
  }
};
