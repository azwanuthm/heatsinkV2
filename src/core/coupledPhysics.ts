import { MATERIALS } from '../config/slimPresets';
import {
  AIR_DENSITY,
  CFM_PER_M3S,
  evaluateEmbeddedFan,
  evaluateFanAtAxialVelocity,
} from './fanPhysics';
import {
  CoupledThermalResult,
  FinSweepPoint,
  PQPoint,
  RpmSweepPoint,
  SlimCoolerParams,
} from './types';

const AIR_MU = 1.85e-5; // Pa·s
const AIR_K = 0.0263;   // W/(m·K)
const AIR_CP = 1007.0;  // J/(kg·K)
const AIR_PR = 0.71;

function calcGcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return Math.max(1, x);
}

interface CorePointSolve {
  fan: ReturnType<typeof evaluateEmbeddedFan>;
  pqCurve: PQPoint[];
  opFlowM3s: number;
  opFlowCFM: number;
  opChannelFlowM3s: number;
  opChannelFlowCFM: number;
  opStaticPressurePa: number;
  opChannelVelocityMs: number;
  opAxialVelocityMs: number;
  bypassFractionPct: number;
  airflowReachUtilPct: number;
  opBem: ReturnType<typeof evaluateFanAtAxialVelocity>;
  isFreeDeliveryZone: boolean;
  hasExtremeSweep: boolean;
  shaftPowerOpW: number;
  electricalPowerW: number;
  current12VA: number;
  bladePassingFreqHz: number;
  rsiGcd: number;
  rsiPenaltyDbA: number;
  noiseDbA: number;
  noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising';
  finHeightMm: number;
  finGapMm: number;
  aspectRatio: number;
  surfaceAreaCm2: number;
  massGrams: number;
  reynoldsNumber: number;
  flowRegime: 'Laminar' | 'Peralihan' | 'Gelora';
  convectionHLocal: number;
  convectionHEff: number;
  convectionHImpingement: number;
  impingementHeatSharePct: number;
  hubShadowPct: number;
  finEfficiencyPct: number;
  airTempRiseC: number;
  airOutletTempC: number;
  airChannelTempRiseC: number;
  airChannelOutletTempC: number;
  rTim: number;
  rSpread: number;
  rBase1D: number;
  rConvCal: number;
  rHs: number;
  rTotal: number;
  junctionTempC: number;
  baseCenterTempC: number;
  baseEdgeTempC: number;
  thermalMarginC: number;
  dfmMethod: string;
}

/**
 * Penyelesai titik tunggal v4.2:
 * - Kesemua parameter input aktif & mempunyai trade-off fizikal nyata
 * - Fizik 3D Sweep + Cascade Solidity Blockage + Thickness/Camber Polar
 * - Barrier Ring (mengurangkan bypass & tip-vortex dBA, menambah geseran viskos)
 * - Potongan luas & jisim alur kabel PWM (7 mm) pada sirip sisi +X
 * - Model Perolakan Dua-Zon (h_channel + h_impingement Anulus) & Dwi-Tout
 * - Amaran Free-Delivery peka mod (Auto-Twist vs Manual)
 */
function solveSinglePoint(
  params: SlimCoolerParams,
  buildPQCurve = true
): CorePointSolve {
  const mat = MATERIALS[params.materialId];
  const fan = evaluateEmbeddedFan(params);

  const W = params.baseWidthMm;
  const L = params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm;
  const tb = params.baseThicknessMm;
  const finH = Math.max(4, params.totalHeightMm - tb);
  const tFin = params.finThicknessMm;
  const N = params.finCount;

  const rHub = params.hubRadiusMm;
  const rTip = rHub + params.bladeSpanMm;
  const rPocket = fan.pocketDiameterMm / 2;
  const rHubBoss = Math.max(6, rHub * 0.78);

  // 1. Geometri Sirip & Laluan Keluar Peka Topologi (+ potongan alur kabel PWM)
  let finGapMm = 2.0;
  let totalFinLengthMm = 0;
  let baseAreaMm2 = 0;
  let finMetalVolMm3 = 0;
  let exitFlowAreaM2 = 1e-4;
  let avgFlowPathM = 0.022;
  let kTurn = 2.05;

  if (params.topology === 'square-pocket') {
    baseAreaMm2 = W * L;
    finGapMm = N > 1 ? Math.max(0.35, (W - N * tFin) / (N - 1)) : W;

    const pitch = N > 1 ? (W - tFin) / (N - 1) : 0;
    for (let i = 0; i < N; i++) {
      const x = N > 1 ? -W / 2 + tFin / 2 + i * pitch : 0;
      const absX = Math.abs(x);
      let segLen = L;
      if (absX < rPocket) {
        const cutChord = 2 * Math.sqrt(Math.max(0, rPocket * rPocket - absX * absX));
        segLen = Math.max(0, L - cutChord);
      } else if (params.cableSlot && x > rPocket && absX < W / 2 - 3.0) {
        // Potongan alur kabel PWM 7 mm pada sirip sisi +X (selari dengan geometryBuilder.ts)
        segLen = Math.max(0, segLen - 7.0);
      }
      totalFinLengthMm += segLen;
    }

    finMetalVolMm3 = totalFinLengthMm * tFin * finH;
    const openFraction = Math.min(0.88, finGapMm / (finGapMm + tFin));
    exitFlowAreaM2 = Math.max(
      1.0e-4,
      ((2 * Math.PI * rPocket * finH) / 1e6) * openFraction * 0.64
    );
    avgFlowPathM = Math.max(0.012, (0.5 * L - rPocket * 0.55) / 1000);
    kTurn = 2.05;
  } else {
    const rOuter = W / 2;
    baseAreaMm2 = Math.PI * rOuter * rOuter;
    const radialSpanMm = Math.max(4, rOuter - rPocket);
    totalFinLengthMm = N * radialSpanMm;

    const rMid = 0.5 * (rPocket + rOuter);
    finGapMm = Math.max(0.35, (2 * Math.PI * rMid) / N - tFin);
    finMetalVolMm3 = totalFinLengthMm * tFin * finH;

    const openFraction = Math.min(0.88, finGapMm / (finGapMm + tFin));
    exitFlowAreaM2 = Math.max(
      1.0e-4,
      ((2 * Math.PI * rPocket * finH) / 1e6) * openFraction * 0.92
    );
    avgFlowPathM = Math.max(0.012, radialSpanMm / 1000);
    kTurn = 1.45;
  }

  const finSidesAreaMm2 = 2 * totalFinLengthMm * finH;
  const finTopAreaMm2 = totalFinLengthMm * tFin;

  const annulusAreaMm2 = Math.max(
    0,
    Math.PI * (rPocket * rPocket - rHubBoss * rHubBoss)
  );
  const channelBaseAreaMm2 = Math.max(
    0,
    baseAreaMm2 - totalFinLengthMm * tFin - Math.PI * rPocket * rPocket
  );

  const surfaceAreaCm2 =
    (finSidesAreaMm2 + finTopAreaMm2 + annulusAreaMm2 + channelBaseAreaMm2) / 100;

  const baseVolMm3 =
    baseAreaMm2 * tb + Math.PI * rHubBoss * rHubBoss * Math.min(5, finH * 0.25);
  const massGrams = ((baseVolMm3 + finMetalVolMm3) / 1e9) * mat.density * 1000;

  // 2. Model Aliran Selari: Saluran Sirip vs Aliran Pintas Atas (Open-Top Bypass)
  const finGapM = finGapMm / 1000;
  const finHM = finH / 1000;
  const dhM = (2 * finGapM * finHM) / Math.max(1e-5, finGapM + finHM);

  const kTurbCh =
    ((kTurn + 0.85) * 0.5 * AIR_DENSITY) / Math.max(1e-8, exitFlowAreaM2 * exitFlowAreaM2);
  const rLamCh =
    (24 * AIR_MU * avgFlowPathM) / Math.max(1e-10, dhM * dhM * exitFlowAreaM2);

  // Barrier Ring mengurangkan kebocoran pusaran hujung bilah ke atas (~18%)
  const ringBypassScale = params.barrierRing ? 0.82 : 1.0;
  const bypassAreaM2 = Math.max(1.0e-4, fan.sweptAreaM2 * 0.28 * ringBypassScale);
  const kBypass = (6.5 * 0.5 * AIR_DENSITY) / (bypassAreaM2 * bypassAreaM2);

  const calcSysDpAndBypass = (qTot: number) => {
    if (qTot <= 1e-7) return { dpSys: 0, qCh: 0, bypassFrac: 0 };
    let lq = 0;
    let hq = qTot;
    for (let k = 0; k < 18; k++) {
      const mq = 0.5 * (lq + hq);
      const dpC = rLamCh * mq + kTurbCh * mq * mq;
      const qb = qTot - mq;
      const dpB = kBypass * qb * qb;
      if (dpC < dpB) lq = mq;
      else hq = mq;
    }
    const qCh = 0.5 * (lq + hq);
    const dpSys = rLamCh * qCh + kTurbCh * qCh * qCh;
    return { dpSys, qCh, bypassFrac: (qTot - qCh) / qTot };
  };

  const calcFanP = (qM3s: number) =>
    evaluateFanAtAxialVelocity(Math.max(0.02, qM3s / fan.sweptAreaM2), params)
      .staticPressurePa;

  // 3. Bina Lengkung P-Q (25 titik) & Cari Titik Operasi
  const qMaxM3s = Math.max(1e-4, fan.freeDeliveryM3s);
  const pqCurve: PQPoint[] = [];
  let peakFanP = fan.shutoffPressurePa;

  if (buildPQCurve) {
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const q = (i / steps) * qMaxM3s;
      const pFan = calcFanP(q);
      if (pFan > peakFanP) peakFanP = pFan;
      const sys = calcSysDpAndBypass(q);
      pqCurve.push({
        cfm: q * CFM_PER_M3S,
        flowM3s: q,
        fanPressurePa: pFan,
        sysPressurePa: sys.dpSys,
        bypassPct: sys.bypassFrac * 100,
      });
    }
  }
  fan.maxStaticPressurePa = Math.max(fan.maxStaticPressurePa, peakFanP);

  let lo = 0.01 * qMaxM3s;
  let hi = qMaxM3s;
  for (let iter = 0; iter < 28; iter++) {
    const mid = 0.5 * (lo + hi);
    if (calcFanP(mid) > calcSysDpAndBypass(mid).dpSys) lo = mid;
    else hi = mid;
  }

  const opFlowM3s = Math.max(1e-5, 0.5 * (lo + hi));
  const opFlowCFM = opFlowM3s * CFM_PER_M3S;
  const opSys = calcSysDpAndBypass(opFlowM3s);
  const opChannelFlowM3s = Math.max(1e-6, opSys.qCh);
  const opChannelFlowCFM = opChannelFlowM3s * CFM_PER_M3S;
  const bypassFractionPct = opSys.bypassFrac * 100;

  const opAxialVelocityMs = opFlowM3s / fan.sweptAreaM2;
  const opBem = evaluateFanAtAxialVelocity(opAxialVelocityMs, params);
  const opStaticPressurePa = opSys.dpSys;
  const opChannelVelocityMs = opChannelFlowM3s / Math.max(1e-5, exitFlowAreaM2);

  // Syarat Free-Delivery lebih tepat: >= 2 stesen negatif ATAU purata alpha < -0.2° ATAU Q > 90% Q_max
  const isFreeDeliveryZone =
    !opBem.hasStall &&
    (opBem.negAlphaCount >= 2 || opBem.avgAlphaDeg < -0.2 || opFlowM3s / qMaxM3s > 0.9);
  const hasExtremeSweep = opBem.maxAbsSweepDeg > 45;

  // 4. Kuasa Elektrik 12V & Akustik v4.2 (TipSpeed + Broadband B + RSI GCD/Sweep Phase + Barrier Ring)
  const shaftPowerOpW = opBem.shaftPowerW;
  const electricalPowerW = 0.25 + shaftPowerOpW / 0.58;
  const current12VA = electricalPowerW / 12.0;

  const bladePassingFreqHz = (params.rpm / 60) * params.bladeCount;
  const rsiGcd = calcGcd(params.bladeCount, params.finCount);
  const clearProx = Math.max(0, Math.min(1.5, (2.5 - params.tipClearanceMm) / 1.5));
  const syncPen =
    rsiGcd === 1 ? 0.45 : Math.min(3.2, 0.9 + 0.55 * Math.log2(rsiGcd));

  // Pembatalan fasa RSI oleh sweep bilah (menurunkan tonal RSI sehingga 60% sekitar 30°)
  const absTipSweep = Math.abs(opBem.tipSweepDeg);
  const sweepPhaseFactor = 1 - 0.6 * Math.min(1, absTipSweep / 32);
  const rsiPenaltyDbA = clearProx * syncPen * sweepPhaseFactor;

  // Hingar broadband mengikut bilangan bilah & kesesakan kekisi (solidity)
  const bladeBroadbandDbA =
    8.0 * Math.log10(Math.max(3, params.bladeCount) / 7.0) +
    Math.max(0, (opBem.midSolidity - 1.05) * 4.2);

  // Kesan sweep terhadap hingar broadband: forward sederhana senyapkan aliran, sweep ekstrem menambah gelora
  const sweepBroadbandAdj =
    opBem.tipSweepDeg > 0
      ? -1.6 * Math.sin(Math.min(1, opBem.tipSweepDeg / 30) * Math.PI * 0.5) +
        Math.max(0, (opBem.tipSweepDeg - 40) * 0.14)
      : -0.6 * Math.sin(Math.min(1, absTipSweep / 25) * Math.PI * 0.5) +
        Math.max(0, (absTipSweep - 32) * 0.18);

  const ringNoiseAdj = params.barrierRing ? -1.2 : 0;

  const rawDbA =
    25.0 +
    48.0 * Math.log10(Math.max(0.25, fan.tipSpeedMs / 8.0)) +
    rsiPenaltyDbA +
    bladeBroadbandDbA +
    sweepBroadbandAdj +
    ringNoiseAdj +
    (opBem.hasStall ? 3.5 : 0);
  const noiseDbA = Math.min(68, Math.max(16, rawDbA));

  let noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising' = 'Senyap';
  if (noiseDbA >= 44) noiseLabel = 'Sangat Bising';
  else if (noiseDbA >= 36) noiseLabel = 'Bising';
  else if (noiseDbA >= 29) noiseLabel = 'Sederhana';

  // 5. Enjin Pemindahan Haba Dua-Zon (h_channel + h_impingement Anulus)
  const reynoldsNumber = (AIR_DENSITY * opChannelVelocityMs * dhM) / AIR_MU;
  const flowRegime: 'Laminar' | 'Peralihan' | 'Gelora' =
    reynoldsNumber > 4000
      ? 'Gelora'
      : reynoldsNumber > 2300
      ? 'Peralihan'
      : 'Laminar';

  const hubShadowFrac = Math.pow(rHub / Math.max(1, rTip), 2);
  const hubShadowPct = hubShadowFrac * 100;
  const dJetM = Math.max(0.008, 2 * (params.bladeSpanMm / 1000));
  const reJet = (AIR_DENSITY * opAxialVelocityMs * dJetM) / AIR_MU;
  const nuImp =
    0.42 *
    Math.pow(Math.max(50, reJet), 0.62) *
    Math.pow(AIR_PR, 0.42) *
    (1 - 0.55 * hubShadowFrac);
  const convectionHImpingement = Math.min(
    220,
    Math.max(12, (nuImp * AIR_K) / dJetM)
  );

  const reB = (AIR_DENSITY * opChannelVelocityMs * finGapM) / AIR_MU;
  const reStar = Math.max(0.01, reB * (finGapM / avgFlowPathM));
  const termDev = Math.pow((reStar * AIR_PR) / 2.0, -3);
  const termEnt = Math.pow(
    0.664 *
      Math.sqrt(reStar) *
      Math.pow(AIR_PR, 1 / 3) *
      Math.sqrt(1 + 3.65 / Math.sqrt(reStar)),
    -3
  );
  const nuLam = Math.pow(termDev + termEnt, -1 / 3);
  const nuTurb =
    reynoldsNumber > 2300
      ? 0.023 * Math.pow(reynoldsNumber, 0.8) * Math.pow(AIR_PR, 0.4) * (finGapM / dhM)
      : nuLam;

  const convectionHLocal = Math.min(
    260,
    Math.max(8, (Math.max(nuLam, nuTurb) * 1.1 * AIR_K) / Math.max(1e-4, finGapM))
  );

  const rEqBaseMm = Math.sqrt(baseAreaMm2 / Math.PI);
  const reachRatio = rEqBaseMm / Math.max(15, rPocket * 1.45);
  const flowUtil = reachRatio <= 1 ? 1 : 1 / Math.pow(reachRatio, 0.68);
  const airflowReachUtilPct = flowUtil * 100;
  const convectionHEff = convectionHLocal * flowUtil;

  const mFin = Math.sqrt(
    (2 * convectionHEff) / Math.max(1e-4, mat.kThermal * (tFin / 1000))
  );
  const mL = mFin * finHM;
  const finEff = mL > 0.01 ? Math.tanh(mL) / mL : 1.0;

  const aAnnulusM2 = annulusAreaMm2 / 1e6;
  const aChEffM2 = Math.max(
    1e-4,
    (channelBaseAreaMm2 + finEff * (finSidesAreaMm2 + finTopAreaMm2)) / 1e6
  );

  const uaImp = convectionHImpingement * aAnnulusM2;
  const uaCh = convectionHEff * aChEffM2;
  const uaTot = uaImp + uaCh;
  const impingementHeatSharePct = (uaImp / Math.max(1e-6, uaTot)) * 100;

  const mDotCh = Math.max(1e-5, AIR_DENSITY * opChannelFlowM3s);
  const cAirCh = mDotCh * AIR_CP;
  const ntu = uaTot / cAirCh;
  const rConvCal = 1 / Math.max(1e-4, cAirCh * (1 - Math.exp(-ntu)));

  const airTempRiseC =
    params.tdpWatts / (Math.max(1e-5, AIR_DENSITY * opFlowM3s) * AIR_CP);
  const airOutletTempC = params.ambientTempC + airTempRiseC;
  const airChannelTempRiseC = params.tdpWatts / cAirCh;
  const airChannelOutletTempC = params.ambientTempC + airChannelTempRiseC;

  // Rintangan Penyebaran Analitikal Lee-Song-Au (Bi berwajaran tapak)
  const aDieM2 = Math.pow(params.dieSizeMm / 1000, 2);
  const aBaseM2 = baseAreaMm2 / 1e6;
  const rSource = Math.sqrt(aDieM2 / Math.PI);
  const rSink = Math.max(rSource * 1.02, Math.sqrt(aBaseM2 / Math.PI));
  const epsGeom = Math.min(0.98, rSource / rSink);
  const tau = (tb / 1000) / rSink;
  const hSink = 1 / Math.max(1e-4, rConvCal * aBaseM2);
  const bi = (hSink * rSink) / mat.kThermal;
  const lamC = Math.PI + 1 / (Math.sqrt(Math.PI) * epsGeom);
  const phiC =
    (Math.tanh(lamC * tau) + lamC / Math.max(1e-4, bi)) /
    (1 + (lamC / Math.max(1e-4, bi)) * Math.tanh(lamC * tau));
  const psiAvg = 0.5 * Math.pow(1 - epsGeom, 1.5) * phiC;
  const rSpread = psiAvg / (Math.sqrt(Math.PI) * mat.kThermal * rSource);
  const rBase1D = (tb / 1000) / (mat.kThermal * aBaseM2);

  const rHs = rConvCal + rBase1D + rSpread;
  const rTim = params.timResistance;
  const rTotal = rHs + rTim;

  const junctionTempC = params.ambientTempC + params.tdpWatts * rTotal;
  const baseCenterTempC = params.ambientTempC + params.tdpWatts * rHs;
  const baseEdgeTempC = params.ambientTempC + params.tdpWatts * rConvCal * 0.72;
  const thermalMarginC = params.tMaxJunctionC - junctionTempC;

  const aspectRatio = finH / Math.max(0.35, finGapMm);
  let dfmMethod = 'Extrusion + CNC Pocket';
  if (params.materialId === 'adc12') {
    dfmMethod = aspectRatio > 7 ? 'Die-Cast (Berisiko) / CNC' : 'High-Pressure Die-Casting';
  } else if (params.topology === 'radial') {
    dfmMethod = finGapMm < 1.3 ? 'Skived Radial Fin' : 'Radial Extrusion + Lathe';
  } else if (params.materialId === 'cu-c110' || params.materialId === 'al-1050') {
    dfmMethod = 'Skived Fin + CNC Pocket';
  } else if (aspectRatio > 10 || tFin < 0.9) {
    dfmMethod = 'Skived Fin + CNC Pocket';
  }

  return {
    fan,
    pqCurve,
    opFlowM3s,
    opFlowCFM,
    opChannelFlowM3s,
    opChannelFlowCFM,
    opStaticPressurePa,
    opChannelVelocityMs,
    opAxialVelocityMs,
    bypassFractionPct,
    airflowReachUtilPct,
    opBem,
    isFreeDeliveryZone,
    hasExtremeSweep,
    shaftPowerOpW,
    electricalPowerW,
    current12VA,
    bladePassingFreqHz,
    rsiGcd,
    rsiPenaltyDbA,
    noiseDbA,
    noiseLabel,
    finHeightMm: finH,
    finGapMm,
    aspectRatio,
    surfaceAreaCm2,
    massGrams,
    reynoldsNumber,
    flowRegime,
    convectionHLocal,
    convectionHEff,
    convectionHImpingement,
    impingementHeatSharePct,
    hubShadowPct,
    finEfficiencyPct: finEff * 100,
    airTempRiseC,
    airOutletTempC,
    airChannelTempRiseC,
    airChannelOutletTempC,
    rTim,
    rSpread,
    rBase1D,
    rConvCal,
    rHs,
    rTotal,
    junctionTempC,
    baseCenterTempC,
    baseEdgeTempC,
    thermalMarginC,
    dfmMethod,
  };
}

/**
 * Enjin Fizik Utama v4.2 (Satu Sumber Kebenaran untuk 3D, Graf 2D, Naratif, & Laporan HTML)
 */
export function solveCoupledSystem(params: SlimCoolerParams): CoupledThermalResult {
  const core = solveSinglePoint(params, true);

  const finSweep: FinSweepPoint[] = [];
  const minN = params.topology === 'radial' ? 16 : 10;
  const maxN = params.topology === 'radial' ? 84 : 66;
  const finSteps = 10;
  for (let i = 0; i <= finSteps; i++) {
    const nTest = Math.round(minN + (i / finSteps) * (maxN - minN));
    const pt = solveSinglePoint({ ...params, finCount: nTest }, false);
    finSweep.push({
      finCount: nTest,
      tjC: pt.junctionTempC,
      bypassPct: pt.bypassFractionPct,
      dpPa: pt.opStaticPressurePa,
    });
  }

  const rpmSweep: RpmSweepPoint[] = [];
  const rpmList = [800, 1200, 1600, 2000, 2400, 3000, 3600, 4400, 5200, 6200];
  for (const rTest of rpmList) {
    const pt = solveSinglePoint({ ...params, rpm: rTest }, false);
    rpmSweep.push({
      rpm: rTest,
      tjC: pt.junctionTempC,
      cfm: pt.opFlowCFM,
      dba: pt.noiseDbA,
      powerW: pt.electricalPowerW,
    });
  }

  // Diagnostik Termal
  let thermalStatus: 'optimum' | 'warning' | 'critical' = 'optimum';
  let thermalMessage = `Penyejukan stabil — Tj ${core.junctionTempC.toFixed(1)}°C (Margin +${core.thermalMarginC.toFixed(1)}°C)`;
  if (core.junctionTempC > params.tMaxJunctionC) {
    thermalStatus = 'critical';
    thermalMessage = `Amaran Terma! Tj (${core.junctionTempC.toFixed(1)}°C) melebihi had ${params.tMaxJunctionC}°C`;
  } else if (core.thermalMarginC < 10) {
    thermalStatus = 'warning';
    thermalMessage = `Margin terma nipis (+${core.thermalMarginC.toFixed(1)}°C) — tingkatkan RPM atau luas sirip`;
  }

  // Diagnostik Aerodinamik Peka Mod (Auto-Twist vs Manual) + Sweep Ekstrem
  let aeroStatus: 'stable' | 'stall-risk' | 'free-delivery' | 'extreme-sweep' = 'stable';
  let aeroMessage = `Aliran bilah stabil (α = ${core.opBem.minAlphaDeg.toFixed(1)}°..${core.opBem.maxAlphaDeg.toFixed(1)}° · Λ_tip ${core.opBem.tipSweepDeg.toFixed(0)}°)`;
  if (core.opBem.hasStall) {
    aeroStatus = 'stall-risk';
    aeroMessage = params.autoTwist
      ? `Risiko stall pada titik operasi (α maks ${core.opBem.maxAlphaDeg.toFixed(1)}°) — kurangkan sudut α reka bentuk atau tambah forward sweep`
      : `Risiko stall pada titik operasi (α maks ${core.opBem.maxAlphaDeg.toFixed(1)}°) — kurangkan sudut twist manual atau aktifkan Auto-Twist`;
  } else if (core.isFreeDeliveryZone) {
    aeroStatus = 'free-delivery';
    aeroMessage = params.autoTwist
      ? `Zon Free-Delivery (α purata ${core.opBem.avgAlphaDeg.toFixed(1)}°) — naikkan sasaran Vz reka bentuk (Tab 2) agar bilah sepadan dengan rintangan rendah`
      : `Zon Free-Delivery (α purata ${core.opBem.avgAlphaDeg.toFixed(1)}°) — naikkan sudut twist manual (Pangkal/Hujung) agar bilah lebih berkesan pada rintangan rendah`;
  } else if (core.hasExtremeSweep) {
    aeroStatus = 'extreme-sweep';
    aeroMessage = `Sudut sweep hujung ekstrem (|Λ|=${core.opBem.maxAbsSweepDeg.toFixed(0)}° > 45°) — daya angkatan cos(Λ) menyusut & risiko lenturan bilah meningkat`;
  }

  const isHeaderOverload = core.current12VA > 1.0;

  let globalStatus: 'optimum' | 'warning' | 'critical' = 'optimum';
  let globalBadgeText = `Seimbang · Tj ${core.junctionTempC.toFixed(1)}°C`;

  if (thermalStatus === 'critical' || isHeaderOverload) {
    globalStatus = 'critical';
    globalBadgeText = isHeaderOverload
      ? `Arus >1.0A (${core.current12VA.toFixed(2)}A)`
      : `Terlebih Panas · Tj ${core.junctionTempC.toFixed(1)}°C`;
  } else if (
    thermalStatus === 'warning' ||
    aeroStatus !== 'stable' ||
    core.bypassFractionPct > 45
  ) {
    globalStatus = 'warning';
    if (aeroStatus === 'stall-risk') {
      globalBadgeText = `Amaran Stall · Tj ${core.junctionTempC.toFixed(1)}°C`;
    } else if (core.bypassFractionPct > 45) {
      globalBadgeText = `Sirip Tercekik (Bypass ${core.bypassFractionPct.toFixed(0)}%)`;
    } else if (aeroStatus === 'free-delivery') {
      globalBadgeText = `Zon Free-Delivery · Tj ${core.junctionTempC.toFixed(1)}°C`;
    } else if (aeroStatus === 'extreme-sweep') {
      globalBadgeText = `Sweep Ekstrem (${core.opBem.tipSweepDeg.toFixed(0)}°) · Tj ${core.junctionTempC.toFixed(1)}°C`;
    } else {
      globalBadgeText = `Margin Nipis · Tj ${core.junctionTempC.toFixed(1)}°C`;
    }
  }

  // Naratif Sebab-Akibat Dinamik
  const mat = MATERIALS[params.materialId];
  const spreadSharePct = (core.rSpread / core.rTotal) * 100;
  let narrativeText = '';

  if (core.bypassFractionPct > 45) {
    narrativeText = `Celah sirip terlalu sempit (${core.finGapMm.toFixed(2)} mm) menyebabkan rintangan hidraulik melonjak ke ${core.opStaticPressurePa.toFixed(1)} Pa dan ${core.bypassFractionPct.toFixed(0)}% udara terpantul keluar ke atas (bypass). Udara di celah sirip menjadi panas (${core.airChannelOutletTempC.toFixed(1)}°C); kurangkan bilangan sirip (N) untuk menurunkan Tj.`;
  } else if (core.opBem.hasStall) {
    narrativeText = `Sudut serangan bilah mencecah ${core.opBem.maxAlphaDeg.toFixed(1)}° melebihi had stall tempatan, menyebabkan pemisahan aliran pada rotor. Aliran operasi turun ke ${core.opFlowCFM.toFixed(1)} CFM dengan penalti bunyi (+3.5 dBA) kepada ~${core.noiseDbA.toFixed(0)} dBA.`;
  } else if (core.hasExtremeSweep) {
    narrativeText = `Amplitud sweep tinggi menghasilkan sudut sapuan hujung ${core.opBem.tipSweepDeg.toFixed(1)}° (|Λ| > 45°), menurunkan daya angkatan normal mengikut cos(Λ) sehingga aliran susut ke ${core.opFlowCFM.toFixed(1)} CFM dan menambah seretan crossflow. Julat sweep optimum ialah sekitar 20°–35° (senyap tanpa banyak kerugian tekanan).`;
  } else if (core.isFreeDeliveryZone) {
    const twistAdvice = params.autoTwist
      ? 'menaikkan sasaran Vz reka bentuk (Tab 2)'
      : 'menaikkan sudut twist manual Pangkal/Hujung (Tab 2)';
    narrativeText = `Rintangan sirip rendah (${core.opStaticPressurePa.toFixed(1)} Pa) meletakkan kipas di zon free-delivery (α purata ${core.opBem.avgAlphaDeg.toFixed(1)}°). Bilah masih menghasilkan tujahan melalui kamber aerofoil, tetapi ${twistAdvice} akan memulihkan sudut serangan optimum.`;
  } else if (core.opBem.midSolidity > 1.3) {
    narrativeText = `Kesesakan kekisi bilah tinggi (solidity σ=${core.opBem.midSolidity.toFixed(2)} > 1.3) akibat bilangan bilah atau kord terlalu lebar menyebabkan sekatan laluan antara bilah (Weinig blockage). Kuasa elektrik naik ke ${core.electricalPowerW.toFixed(2)} W dan hingar broadband meningkat kepada ~${core.noiseDbA.toFixed(0)} dBA.`;
  } else if (spreadSharePct > 32) {
    narrativeText = `Rintangan penyebaran haba (R_spread = ${core.rSpread.toFixed(2)} °C/W, ${spreadSharePct.toFixed(0)}% daripada jumlah) menjadi kekangan utama kerana tapak ${params.baseThicknessMm.toFixed(1)} mm (${mat.shortName}, k=${mat.kThermal} W/mK) & cip ${params.dieSizeMm}×${params.dieSizeMm} mm. Aktifkan Peta Haba 3D untuk melihat titik panas di tengah.`;
  } else if (core.airflowReachUtilPct < 75) {
    narrativeText = `Tapak heatsink (${params.baseWidthMm} mm) jauh lebih lebar berbanding poket kipas (Ø${core.fan.pocketDiameterMm.toFixed(0)} mm), menurunkan kecekapan capaian aliran di sirip luar kepada ${core.airflowReachUtilPct.toFixed(0)}%. Membesarkan tapak lagi hanya menambah jisim (${core.massGrams.toFixed(0)} g) dengan pulangan suhu kecil.`;
  } else {
    narrativeText = `Sistem seimbang (${core.opFlowCFM.toFixed(1)} CFM @ ${core.opStaticPressurePa.toFixed(1)} Pa; bypass ${core.bypassFractionPct.toFixed(0)}%; σ=${core.opBem.midSolidity.toFixed(2)}; Λ_tip=${core.opBem.tipSweepDeg.toFixed(0)}°). Perolakan dua-zon (h_ch=${core.convectionHEff.toFixed(0)} & h_imp=${core.convectionHImpingement.toFixed(0)} W/m²K) menghasilkan Tj ${core.junctionTempC.toFixed(1)}°C dan bunyi ~${core.noiseDbA.toFixed(0)} dBA.`;
  }

  const topoCode = params.topology === 'radial' ? 'RAD' : 'SQP';
  const matCode = params.materialId.toUpperCase().replace('-', '');
  const configCode = `${topoCode}-${matCode}-${Math.round(params.baseWidthMm)}x${Math.round(params.totalHeightMm)}-N${params.finCount}-B${params.bladeCount}-${params.rpm}RPM`;

  return {
    configCode,
    fan: {
      ...core.fan,
      stations: core.opBem.stations,
      midSolidity: core.opBem.midSolidity,
      tipSweepDeg: core.opBem.tipSweepDeg,
      maxAbsSweepDeg: core.opBem.maxAbsSweepDeg,
      minAlphaDeg: core.opBem.minAlphaDeg,
      maxAlphaDeg: core.opBem.maxAlphaDeg,
      hasStallRisk: core.opBem.hasStall,
    },
    pqCurve: core.pqCurve,
    finSweep,
    rpmSweep,
    opFlowM3s: core.opFlowM3s,
    opFlowCFM: core.opFlowCFM,
    opChannelFlowCFM: core.opChannelFlowCFM,
    opStaticPressurePa: core.opStaticPressurePa,
    opChannelVelocityMs: core.opChannelVelocityMs,
    opAxialVelocityMs: core.opAxialVelocityMs,
    bypassFractionPct: core.bypassFractionPct,
    airflowReachUtilPct: core.airflowReachUtilPct,
    opStalled: core.opBem.hasStall,
    isFreeDeliveryZone: core.isFreeDeliveryZone,
    hasExtremeSweep: core.hasExtremeSweep,
    shaftPowerOpW: core.shaftPowerOpW,
    electricalPowerW: core.electricalPowerW,
    current12VA: core.current12VA,
    bladePassingFreqHz: core.bladePassingFreqHz,
    rsiGcd: core.rsiGcd,
    rsiPenaltyDbA: core.rsiPenaltyDbA,
    noiseDbA: core.noiseDbA,
    noiseLabel: core.noiseLabel,
    finHeightMm: core.finHeightMm,
    finGapMm: core.finGapMm,
    aspectRatio: core.aspectRatio,
    surfaceAreaCm2: core.surfaceAreaCm2,
    massGrams: core.massGrams,
    reynoldsNumber: core.reynoldsNumber,
    flowRegime: core.flowRegime,
    convectionHLocal: core.convectionHLocal,
    convectionHEff: core.convectionHEff,
    convectionHImpingement: core.convectionHImpingement,
    impingementHeatSharePct: core.impingementHeatSharePct,
    hubShadowPct: core.hubShadowPct,
    finEfficiencyPct: core.finEfficiencyPct,
    airTempRiseC: core.airTempRiseC,
    airOutletTempC: core.airOutletTempC,
    airChannelTempRiseC: core.airChannelTempRiseC,
    airChannelOutletTempC: core.airChannelOutletTempC,
    breakdown: {
      rTim: core.rTim,
      rSpread: core.rSpread,
      rBase1D: core.rBase1D,
      rConvCal: core.rConvCal,
      rTotal: core.rTotal,
    },
    thermalResistance: core.rHs,
    timResistance: core.rTim,
    junctionTempC: core.junctionTempC,
    baseCenterTempC: core.baseCenterTempC,
    baseEdgeTempC: core.baseEdgeTempC,
    thermalMarginC: core.thermalMarginC,
    globalStatus,
    globalBadgeText,
    thermalStatus,
    thermalMessage,
    aeroStatus,
    aeroMessage,
    narrativeText,
    dfmMethod: core.dfmMethod,
  };
}
