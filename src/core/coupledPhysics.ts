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
  shaftPowerOpW: number;
  electricalPowerW: number;
  current12VA: number;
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
  finEfficiencyPct: number;
  airTempRiseC: number;
  airOutletTempC: number;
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
 * Penyelesai titik tunggal (digunakan oleh penyelesai utama, Fin Sweep & RPM Sweep)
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

  const rPocket = fan.pocketDiameterMm / 2;
  const rHubBoss = Math.max(6, params.hubRadiusMm * 0.78);

  // 1. Geometri Sirip & Laluan Keluar Peka Topologi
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
      }
      totalFinLengthMm += segLen;
    }

    finMetalVolMm3 = totalFinLengthMm * tFin * finH;
    const openFraction = Math.min(0.88, finGapMm / (finGapMm + tFin));
    // Square pocket: sirip selari menghalang sisi ±X; ~64% perimeter menyuap saluran ±Z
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
    // Radial: laluan keluar simetri 360° penuh (~92% efektif)
    exitFlowAreaM2 = Math.max(
      1.0e-4,
      ((2 * Math.PI * rPocket * finH) / 1e6) * openFraction * 0.92
    );
    avgFlowPathM = Math.max(0.012, radialSpanMm / 1000);
    kTurn = 1.45;
  }

  const finSidesAreaMm2 = 2 * totalFinLengthMm * finH;
  const finTopAreaMm2 = totalFinLengthMm * tFin;
  const exposedBaseAreaMm2 = Math.max(
    0,
    baseAreaMm2 - totalFinLengthMm * tFin - Math.PI * rHubBoss * rHubBoss
  );
  const surfaceAreaCm2 = (finSidesAreaMm2 + finTopAreaMm2 + exposedBaseAreaMm2) / 100;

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

  // Laluan pintas atas (udara terpantul keluar di atas poket apabila celah sirip tercekik)
  const bypassAreaM2 = Math.max(1.0e-4, fan.sweptAreaM2 * 0.28);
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

  // 4. Kuasa Elektrik 12V & Akustik
  const shaftPowerOpW = opBem.shaftPowerW;
  const electricalPowerW = 0.25 + shaftPowerOpW / 0.58;
  const current12VA = electricalPowerW / 12.0;

  const rawDbA =
    25.0 +
    48.0 * Math.log10(Math.max(0.25, fan.tipSpeedMs / 8.0)) +
    (opBem.hasStall ? 3.5 : 0);
  const noiseDbA = Math.min(68, Math.max(16, rawDbA));

  let noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising' = 'Senyap';
  if (noiseDbA >= 44) noiseLabel = 'Sangat Bising';
  else if (noiseDbA >= 36) noiseLabel = 'Bising';
  else if (noiseDbA >= 29) noiseLabel = 'Sederhana';

  // 5. Enjin Pemindahan Haba (Teertstra + Reach Decay + ε-NTU + Lee-Song-Au Spreading)
  const reynoldsNumber = (AIR_DENSITY * opChannelVelocityMs * dhM) / AIR_MU;
  const flowRegime: 'Laminar' | 'Peralihan' | 'Gelora' =
    reynoldsNumber > 4000
      ? 'Gelora'
      : reynoldsNumber > 2300
      ? 'Peralihan'
      : 'Laminar';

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
    Math.max(8, (Math.max(nuLam, nuTurb) * 1.12 * AIR_K) / Math.max(1e-4, finGapM))
  );

  // Kecekapan capaian aliran udara (mengesan zon mati pada tapak gergasi vs kipas kecil)
  const rEqBaseMm = Math.sqrt(baseAreaMm2 / Math.PI);
  const reachRatio = rEqBaseMm / Math.max(15, rPocket * 1.45);
  const flowUtil = reachRatio <= 1 ? 1 : 1 / Math.pow(reachRatio, 0.68);
  const airflowReachUtilPct = flowUtil * 100;
  const convectionHEff = convectionHLocal * flowUtil;

  // Kecekapan sirip
  const mFin = Math.sqrt((2 * convectionHEff) / Math.max(1e-4, mat.kThermal * (tFin / 1000)));
  const mL = mFin * finHM;
  const finEff = mL > 0.01 ? Math.tanh(mL) / mL : 1.0;

  const aEffM2 = Math.max(
    1e-4,
    (exposedBaseAreaMm2 + finEff * (finSidesAreaMm2 + finTopAreaMm2)) / 1e6
  );

  // ε-NTU menggunakan aliran saluran sebenar (aliran pintas atas tidak menyejukkan sirip!)
  const mDotCh = Math.max(1e-5, AIR_DENSITY * opChannelFlowM3s);
  const cAirCh = mDotCh * AIR_CP;
  const ntu = (convectionHEff * aEffM2) / cAirCh;
  const rConvCal = 1 / Math.max(1e-4, cAirCh * (1 - Math.exp(-ntu)));

  // Kenaikan suhu udara pukal keseluruhan kipas
  const airTempRiseC = params.tdpWatts / (Math.max(1e-5, AIR_DENSITY * opFlowM3s) * AIR_CP);
  const airOutletTempC = params.ambientTempC + airTempRiseC;

  // Rintangan Penyebaran Analitikal Lee-Song-Au (peka saiz die, saiz tapak, tb, k_logam)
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

  // Kaedah pengilangan DFM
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
    shaftPowerOpW,
    electricalPowerW,
    current12VA,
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
    finEfficiencyPct: finEff * 100,
    airTempRiseC,
    airOutletTempC,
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
 * Enjin Fizik Utama (Satu Sumber Kebenaran untuk 3D, Graf 2D, Naratif, & Laporan HTML)
 */
export function solveCoupledSystem(params: SlimCoolerParams): CoupledThermalResult {
  const core = solveSinglePoint(params, true);

  // Sapuan Bilangan Sirip (untuk graf lengkung-U pengoptimuman pada Tab 1)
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

  // Sapuan RPM Operasi (dengan geometri bilah fizikal tetap pada Tab 3)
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

  // Diagnostik & Status Global Tunggal
  let thermalStatus: 'optimum' | 'warning' | 'critical' = 'optimum';
  let thermalMessage = `Penyejukan stabil — Tj ${core.junctionTempC.toFixed(1)}°C (Margin +${core.thermalMarginC.toFixed(1)}°C)`;
  if (core.junctionTempC > params.tMaxJunctionC) {
    thermalStatus = 'critical';
    thermalMessage = `Amaran Terma! Tj (${core.junctionTempC.toFixed(1)}°C) melebihi had ${params.tMaxJunctionC}°C`;
  } else if (core.thermalMarginC < 10) {
    thermalStatus = 'warning';
    thermalMessage = `Margin terma nipis (+${core.thermalMarginC.toFixed(1)}°C) — tingkatkan RPM atau luas sirip`;
  }

  const aeroStatus = core.opBem.hasStall ? 'stall-risk' : 'stable';
  const aeroMessage = core.opBem.hasStall
    ? `Risiko stall pada titik operasi (α maks ${core.opBem.maxAlphaDeg.toFixed(1)}°) — semak twist atau RPM`
    : `Aliran bilah stabil pada titik operasi (α maks ${core.opBem.maxAlphaDeg.toFixed(1)}°)`;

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
    aeroStatus === 'stall-risk' ||
    core.bypassFractionPct > 45
  ) {
    globalStatus = 'warning';
    if (aeroStatus === 'stall-risk') {
      globalBadgeText = `Amaran Stall · Tj ${core.junctionTempC.toFixed(1)}°C`;
    } else if (core.bypassFractionPct > 45) {
      globalBadgeText = `Sirip Tercekik (Bypass ${core.bypassFractionPct.toFixed(0)}%)`;
    } else {
      globalBadgeText = `Margin Nipis · Tj ${core.junctionTempC.toFixed(1)}°C`;
    }
  }

  // Naratif Sebab-Akibat Dinamik (2–3 ayat kontekstual berfokus punca fizikal)
  const mat = MATERIALS[params.materialId];
  const spreadSharePct = (core.rSpread / core.rTotal) * 100;
  const convSharePct = (core.rConvCal / core.rTotal) * 100;
  let narrativeText = '';

  if (core.bypassFractionPct > 45) {
    narrativeText = `Celah sirip terlalu sempit (${core.finGapMm.toFixed(2)} mm) menyebabkan rintangan hidraulik melonjak kepada ${core.opStaticPressurePa.toFixed(1)} Pa dan ${core.bypassFractionPct.toFixed(0)}% udara terpantul keluar ke atas (bypass). Kurangkan bilangan sirip (N) atau nipiskan sirip supaya udara benar-benar menembusi saluran.`;
  } else if (core.opBem.hasStall) {
    narrativeText = `Sudut serangan bilah mencecah ${core.opBem.maxAlphaDeg.toFixed(1)}° (>12.5°), menyebabkan pemisahan aliran (stall) pada rotor. Ini menurunkan kecekapan tekanan statik serta menambah penalti bunyi (+3.5 dBA) kepada ~${core.noiseDbA.toFixed(0)} dBA.`;
  } else if (spreadSharePct > 32) {
    narrativeText = `Rintangan penyebaran haba (R_spread = ${core.rSpread.toFixed(2)} °C/W, ${spreadSharePct.toFixed(0)}% daripada jumlah) menjadi kekangan utama kerana gabungan tapak ${params.baseThicknessMm.toFixed(1)} mm (${mat.shortName}, k=${mat.kThermal} W/mK) dan cip ${params.dieSizeMm}×${params.dieSizeMm} mm. Aktifkan Peta Haba 3D untuk melihat haba tertumpu di tengah tapak.`;
  } else if (core.airflowReachUtilPct < 75) {
    narrativeText = `Tapak heatsink (${params.baseWidthMm} mm) jauh lebih lebar berbanding poket kipas (Ø${core.fan.pocketDiameterMm.toFixed(0)} mm), menyebabkan kecekapan capaian aliran di sirip luar jatuh kepada ${core.airflowReachUtilPct.toFixed(0)}%. Membesarkan tapak lagi tanpa membesarkan kipas hanya menambah jisim (${core.massGrams.toFixed(0)} g) dengan pulangan suhu yang kecil.`;
  } else if (core.noiseDbA >= 38) {
    narrativeText = `Pada ${params.rpm} RPM (Utip = ${core.fan.tipSpeedMs.toFixed(1)} m/s), penyejukan kuat (${core.opFlowCFM.toFixed(1)} CFM, Tj ${core.junctionTempC.toFixed(1)}°C) dicapai dengan kos akustik tinggi (~${core.noiseDbA.toFixed(0)} dBA) dan kuasa elektrik ${core.electricalPowerW.toFixed(2)} W. Semak graf sapuan RPM untuk mencari titik manis suhu vs bunyi.`;
  } else {
    narrativeText = `Sistem beroperasi secara seimbang: kipas membekalkan ${core.opFlowCFM.toFixed(1)} CFM @ ${core.opStaticPressurePa.toFixed(1)} Pa dengan aliran pintas rendah (${core.bypassFractionPct.toFixed(0)}%). Rintangan perolakan-kalorik menyumbang ${convSharePct.toFixed(0)}% (${core.rConvCal.toFixed(2)} °C/W), menghasilkan Tj ${core.junctionTempC.toFixed(1)}°C dan udara keluar ${core.airOutletTempC.toFixed(1)}°C.`;
  }

  const topoCode = params.topology === 'radial' ? 'RAD' : 'SQP';
  const matCode = params.materialId.toUpperCase().replace('-', '');
  const configCode = `${topoCode}-${matCode}-${Math.round(params.baseWidthMm)}x${Math.round(params.totalHeightMm)}-N${params.finCount}-B${params.bladeCount}-${params.rpm}RPM`;

  return {
    configCode,
    fan: {
      ...core.fan,
      stations: core.opBem.stations,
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
    shaftPowerOpW: core.shaftPowerOpW,
    electricalPowerW: core.electricalPowerW,
    current12VA: core.current12VA,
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
    finEfficiencyPct: core.finEfficiencyPct,
    airTempRiseC: core.airTempRiseC,
    airOutletTempC: core.airOutletTempC,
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
