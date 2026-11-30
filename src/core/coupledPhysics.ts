import { MATERIALS } from '../config/slimPresets';
import {
  AIR_DENSITY,
  CFM_PER_M3S,
  evaluateEmbeddedFan,
  evaluateFanAtAxialVelocity,
} from './fanPhysics';
import { CoupledThermalResult, PQPoint, SlimCoolerParams } from './types';

const AIR_MU = 1.85e-5;    // Pa·s (kelikatan dinamik udara)
const AIR_K = 0.0263;      // W/(m·K) (kekonduksian terma udara)
const AIR_CP = 1007.0;     // J/(kg·K) (muatan haba tentu udara)
const AIR_PR = 0.71;       // Nombor Prandtl udara

/**
 * Enjin Fizik Termal-Bendalir Bersepadu (Setara Fenomena Sebenar SWFS):
 * 1) Lengkung P-Q Kipas dijana terus daripada BEM pada 25 titik kadar aliran (Hukum Afiniti)
 * 2) Lengkung Rintangan Sirip menggabungkan geseran laminar berkembang + belokan 90° impingement
 * 3) Pemindahan Haba menggunakan korelasi Teertstra (developing plate-fin) + kaedah tepat ε-NTU
 *    (mengambil kira pemanasan udara / rintangan kalorik secara automatik)
 */
export function solveCoupledSystem(params: SlimCoolerParams): CoupledThermalResult {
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

  // 1. Geometri Sirip, Celah & Luas Permukaan Berkesan
  let finGapMm = 2.0;
  let totalFinLengthMm = 0;
  let baseAreaMm2 = 0;
  let finMetalVolMm3 = 0;
  let exitFlowAreaM2 = 1e-4;
  let avgFlowPathM = 0.022;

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
    const exitPerimeterMm = 2 * Math.PI * rPocket;
    exitFlowAreaM2 = Math.max(1.2e-4, ((exitPerimeterMm * finH) / 1e6) * openFraction);
    avgFlowPathM = Math.max(0.012, (0.5 * (W + L) * 0.5 - rPocket * 0.6) / 1000);
  } else {
    const rOuter = W / 2;
    baseAreaMm2 = Math.PI * rOuter * rOuter;
    const radialSpanMm = Math.max(4, rOuter - rPocket);
    totalFinLengthMm = N * radialSpanMm;

    const rMid = 0.5 * (rPocket + rOuter);
    finGapMm = Math.max(0.35, (2 * Math.PI * rMid) / N - tFin);
    finMetalVolMm3 = totalFinLengthMm * tFin * finH;

    const openFraction = Math.min(0.88, finGapMm / (finGapMm + tFin));
    exitFlowAreaM2 = Math.max(1.2e-4, ((2 * Math.PI * rPocket * finH) / 1e6) * openFraction);
    avgFlowPathM = Math.max(0.012, radialSpanMm / 1000);
  }

  const finSidesAreaMm2 = 2 * totalFinLengthMm * finH;
  const finTopAreaMm2 = totalFinLengthMm * tFin;
  const exposedBaseAreaMm2 = Math.max(
    0,
    baseAreaMm2 - totalFinLengthMm * tFin - Math.PI * rHubBoss * rHubBoss
  );
  const surfaceAreaMm2 = finSidesAreaMm2 + finTopAreaMm2 + exposedBaseAreaMm2;
  const surfaceAreaCm2 = surfaceAreaMm2 / 100;

  const baseVolMm3 =
    baseAreaMm2 * tb + Math.PI * rHubBoss * rHubBoss * Math.min(5, finH * 0.25);
  const totalMetalVolM3 = (baseVolMm3 + finMetalVolMm3) / 1e9;
  const massGrams = totalMetalVolM3 * mat.density * 1000;

  // 2. Model Rintangan Sistem Sirip: DeltaP_sys(Q) = R_lam * Q + K_turb * Q^2
  const finGapM = finGapMm / 1000;
  const finHM = finH / 1000;
  const dhM = (2 * finGapM * finHM) / Math.max(1e-5, finGapM + finHM);

  // Kerugian belokan 90° (impingement kipas embedded ke sirip) + kehilangan masuk/keluar
  const kTurn = 1.65;
  const kExpansion = 0.85;
  const kTurb =
    ((kTurn + kExpansion) * 0.5 * AIR_DENSITY) /
    Math.max(1e-8, exitFlowAreaM2 * exitFlowAreaM2);

  // Kerugian geseran laminar Poiseuille di celah sirip
  const rLaminar =
    (24 * AIR_MU * avgFlowPathM) / Math.max(1e-10, dhM * dhM * exitFlowAreaM2);

  const calcSysPressure = (qM3s: number) => rLaminar * qM3s + kTurb * qM3s * qM3s;

  const calcFanPressureAtQ = (qM3s: number) => {
    const vz = Math.max(0.05, qM3s / fan.sweptAreaM2);
    return evaluateFanAtAxialVelocity(vz, params).staticPressurePa;
  };

  // 3. Bina Lengkung P-Q sebenar daripada BEM (25 titik)
  const qMaxM3s = Math.max(1e-4, fan.freeDeliveryM3s);
  const pqCurve: PQPoint[] = [];
  const steps = 24;
  let peakFanP = 0;

  for (let i = 0; i <= steps; i++) {
    const q = (i / steps) * qMaxM3s;
    const pFan = calcFanPressureAtQ(q);
    if (pFan > peakFanP) peakFanP = pFan;
    pqCurve.push({
      cfm: q * CFM_PER_M3S,
      flowM3s: q,
      fanPressurePa: pFan,
      sysPressurePa: calcSysPressure(q),
    });
  }

  // Kemas kini tekanan maksimum sebenar pada lengkung
  fan.maxStaticPressurePa = Math.max(fan.maxStaticPressurePa, peakFanP);

  // Cari Titik Operasi Sebenar (Persilangan BEM P-Q & Rintangan Sirip)
  let lo = 0.01 * qMaxM3s;
  let hi = qMaxM3s;
  for (let iter = 0; iter < 30; iter++) {
    const mid = 0.5 * (lo + hi);
    if (calcFanPressureAtQ(mid) > calcSysPressure(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const opFlowM3s = Math.max(1e-5, 0.5 * (lo + hi));
  const opFlowCFM = opFlowM3s * CFM_PER_M3S;
  const opAxialVelocityMs = opFlowM3s / fan.sweptAreaM2;
  const opBem = evaluateFanAtAxialVelocity(opAxialVelocityMs, params);
  const opStaticPressurePa = opBem.staticPressurePa;
  const opChannelVelocityMs = opFlowM3s / Math.max(1e-5, exitFlowAreaM2);

  // 4. Kuasa Elektrik (12V DC) & Anggaran Bunyi Akustik (dBA) pada Titik Operasi
  const shaftPowerOpW = opBem.shaftPowerW;
  // Motor BLDC kipas slim: kecekapan ~58% + litar pemacu/geseran galas ~0.25 W
  const electricalPowerW = 0.25 + shaftPowerOpW / 0.58;
  const current12VA = electricalPowerW / 12.0;

  // Korelasi akustik berasaskan Tip Speed (U_tip) + penalti stall (+3.5 dBA)
  const rawDbA =
    25.0 +
    48.0 * Math.log10(Math.max(0.25, fan.tipSpeedMs / 8.0)) +
    (opBem.hasStall ? 3.5 : 0);
  const noiseDbA = Math.min(68, Math.max(16, rawDbA));

  let noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising' = 'Senyap';
  if (noiseDbA >= 44) noiseLabel = 'Sangat Bising';
  else if (noiseDbA >= 36) noiseLabel = 'Bising';
  else if (noiseDbA >= 29) noiseLabel = 'Sederhana';

  // 5. Enjin Pemindahan Haba (Teertstra Developing Flow + Kaedah Tepat ε-NTU)
  const reynoldsNumber = (AIR_DENSITY * opChannelVelocityMs * dhM) / AIR_MU;
  const flowRegime: 'Laminar' | 'Peralihan' | 'Gelora' =
    reynoldsNumber > 4000
      ? 'Gelora'
      : reynoldsNumber > 2300
      ? 'Peralihan'
      : 'Laminar';

  // Korelasi Teertstra / Muzychka-Yovanovich untuk saluran sirip plat selari
  const reB = (AIR_DENSITY * opChannelVelocityMs * finGapM) / AIR_MU;
  const reStar = Math.max(0.01, reB * (finGapM / avgFlowPathM));
  const termFullyDev = Math.pow((reStar * AIR_PR) / 2.0, -3);
  const termDeveloping = Math.pow(
    0.664 *
      Math.sqrt(reStar) *
      Math.pow(AIR_PR, 1 / 3) *
      Math.sqrt(1 + 3.65 / Math.sqrt(reStar)),
    -3
  );
  const nuLaminarTeertstra = Math.pow(termFullyDev + termDeveloping, -1 / 3);

  // Peralihan ke korelasi gelora jika Re > 2300
  const nuTurb =
    reynoldsNumber > 2300
      ? 0.023 * Math.pow(reynoldsNumber, 0.8) * Math.pow(AIR_PR, 0.4) * (finGapM / dhM)
      : nuLaminarTeertstra;

  const impingementBoost = 1.15; // kesan pusaran aliran paksi kipas embedded
  const nuB =
    (reynoldsNumber > 2300 ? Math.max(nuLaminarTeertstra, nuTurb) : nuLaminarTeertstra) *
    impingementBoost;

  const convectionH = Math.min(260, Math.max(8, (nuB * AIR_K) / Math.max(1e-4, finGapM)));

  // Kecekapan sirip (Fin Efficiency)
  const mParam = Math.sqrt((2 * convectionH) / Math.max(1e-4, mat.kThermal * (tFin / 1000)));
  const mL = mParam * finHM;
  const finEff = mL > 0.01 ? Math.tanh(mL) / mL : 1.0;

  const aFinM2 = (finSidesAreaMm2 + finTopAreaMm2) / 1e6;
  const aBaseM2 = exposedBaseAreaMm2 / 1e6;
  const effectiveAreaM2 = Math.max(1e-4, aBaseM2 + finEff * aFinM2);

  // Kaedah Tepat ε-NTU (Menggabungkan rintangan perolakan + pemanasan udara kalorik)
  const mDotKgS = Math.max(1e-5, AIR_DENSITY * opFlowM3s);
  const cAirWPerK = mDotKgS * AIR_CP;
  const ntu = (convectionH * effectiveAreaM2) / cAirWPerK;
  const effectiveness = 1 - Math.exp(-ntu);
  const rConvCaloric = 1 / Math.max(1e-4, cAirWPerK * effectiveness);

  // Kenaikan suhu udara pukal (mudah disahkan dalam SWFS Outlet Goal)
  const airTempRiseC = params.tdpWatts / cAirWPerK;
  const airOutletTempC = params.ambientTempC + airTempRiseC;

  // Rintangan konduksi tapak + penyebaran (Lee-Song-Au approximation untuk die ~28x28mm)
  const rBaseCond = (tb / 1000) / (mat.kThermal * Math.max(1e-4, baseAreaMm2 / 1e6));
  const thicknessSpreadFactor = Math.max(0.55, Math.min(1.35, 5.0 / Math.max(2.0, tb)));
  const rSpread = 0.075 * (200 / mat.kThermal) * thicknessSpreadFactor;

  const thermalResistance = rConvCaloric + rBaseCond + rSpread;
  const timResistance = 0.08; // Pes terma standard (~0.08 °C/W)
  const junctionTempC =
    params.ambientTempC + params.tdpWatts * (thermalResistance + timResistance);
  const thermalMarginC = params.tMaxJunctionC - junctionTempC;

  // 6. Status, DFM & Mesej Diagnostik
  const aspectRatio = finH / Math.max(0.35, finGapMm);
  let dfmMethod = 'Extrusion + CNC Pocket';
  if (params.topology === 'radial') {
    dfmMethod = finGapMm < 1.3 ? 'Skived Radial Fin' : 'Radial Extrusion + Lathe';
  } else if (aspectRatio > 10 || tFin < 0.9) {
    dfmMethod = 'Skived Fin + CNC Pocket';
  }

  let thermalStatus: 'optimum' | 'warning' | 'critical' = 'optimum';
  let thermalMessage = `Penyejukan stabil — Tj ${junctionTempC.toFixed(1)}°C (Margin +${thermalMarginC.toFixed(1)}°C)`;
  if (junctionTempC > params.tMaxJunctionC) {
    thermalStatus = 'critical';
    thermalMessage = `Amaran Terma! Tj (${junctionTempC.toFixed(1)}°C) melebihi had ${params.tMaxJunctionC}°C`;
  } else if (thermalMarginC < 10) {
    thermalStatus = 'warning';
    thermalMessage = `Margin terma nipis (+${thermalMarginC.toFixed(1)}°C) — tingkatkan RPM atau luas sirip`;
  }

  const aeroStatus = opBem.hasStall ? 'stall-risk' : 'stable';
  const aeroMessage = opBem.hasStall
    ? `Risiko stall pada titik operasi (α maks ${opBem.maxAlphaDeg.toFixed(1)}°) — semak twist atau RPM`
    : `Aliran bilah stabil pada titik operasi (α maks ${opBem.maxAlphaDeg.toFixed(1)}°)`;

  return {
    fan: {
      ...fan,
      stations: opBem.stations,
      maxAlphaDeg: opBem.maxAlphaDeg,
      hasStallRisk: opBem.hasStall,
    },
    pqCurve,
    opFlowM3s,
    opFlowCFM,
    opStaticPressurePa,
    opChannelVelocityMs,
    opAxialVelocityMs,
    opStalled: opBem.hasStall,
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
    convectionH,
    finEfficiencyPct: finEff * 100,
    airTempRiseC,
    airOutletTempC,
    thermalResistance,
    timResistance,
    junctionTempC,
    thermalMarginC,
    thermalStatus,
    thermalMessage,
    aeroStatus,
    aeroMessage,
    dfmMethod,
  };
}
