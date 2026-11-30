import { MATERIALS } from '../config/slimPresets';
import { evaluateEmbeddedFan, AIR_DENSITY } from './fanPhysics';
import { CoupledThermalResult, PQPoint, SlimCoolerParams } from './types';

const AIR_MU = 1.85e-5;    // Pa·s (kelikatan dinamik udara)
const AIR_K = 0.0263;      // W/(m·K) (kekonduksian terma udara)
const AIR_PR = 0.71;       // Nombor Prandtl udara
const CFM_PER_M3S = 2118.88;

/**
 * Enjin Fizik Termal-Bendalir Bersepadu (Coupled Fan P-Q + Fin Channel Thermal Solver)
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
  const rHubBoss = Math.max(6, params.hubRadiusMm * 0.85);

  // 1. Geometri Sirip, Celah & Luas Permukaan Berkesan
  let finGapMm = 2.0;
  let totalFinLengthMm = 0; // jumlah panjang linear semua segmen sirip
  let baseAreaMm2 = 0;
  let finMetalVolMm3 = 0;
  let exitFlowAreaM2 = 1e-4;
  let avgFlowPathM = 0.025;

  if (params.topology === 'square-pocket') {
    baseAreaMm2 = W * L;
    finGapMm = N > 1 ? Math.max(0.4, (W - N * tFin) / (N - 1)) : W;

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
    // Udara masuk paksi melalui kipas dan keluar melalui perimeter sirip (terutama 2 sisi terbuka + celah)
    const openFraction = Math.min(0.85, finGapMm / (finGapMm + tFin));
    const exitPerimeterMm = 2 * Math.PI * rPocket;
    exitFlowAreaM2 = Math.max(1.5e-4, ((exitPerimeterMm * finH) / 1e6) * openFraction);
    avgFlowPathM = Math.max(0.012, (0.5 * (W + L) * 0.5 - rPocket * 0.65) / 1000);
  } else {
    // Topologi Sirip Jejari (Radial)
    const rOuter = W / 2;
    baseAreaMm2 = Math.PI * rOuter * rOuter;
    const radialSpanMm = Math.max(4, rOuter - rPocket);
    totalFinLengthMm = N * radialSpanMm;

    const rMid = 0.5 * (rPocket + rOuter);
    finGapMm = Math.max(0.4, (2 * Math.PI * rMid) / N - tFin);
    finMetalVolMm3 = totalFinLengthMm * tFin * finH;

    const openFraction = Math.min(0.85, finGapMm / (finGapMm + tFin));
    exitFlowAreaM2 = Math.max(1.5e-4, ((2 * Math.PI * rPocket * finH) / 1e6) * openFraction);
    avgFlowPathM = Math.max(0.012, radialSpanMm / 1000);
  }

  // Luas permukaan pemindahan haba (dua sisi sirip + bahagian atas sirip + tapak terdedah)
  const finSidesAreaMm2 = 2 * totalFinLengthMm * finH;
  const finTopAreaMm2 = totalFinLengthMm * tFin;
  const exposedBaseAreaMm2 = Math.max(
    0,
    baseAreaMm2 - totalFinLengthMm * tFin - Math.PI * rHubBoss * rHubBoss
  );
  const surfaceAreaMm2 = finSidesAreaMm2 + finTopAreaMm2 + exposedBaseAreaMm2;
  const surfaceAreaCm2 = surfaceAreaMm2 / 100;
  const surfaceAreaM2 = surfaceAreaMm2 / 1e6;

  // Jisim logam (gram)
  const baseVolMm3 = baseAreaMm2 * tb + Math.PI * rHubBoss * rHubBoss * Math.min(6, finH * 0.35);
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
    ((kTurn + kExpansion) * 0.5 * AIR_DENSITY) / Math.max(1e-8, exitFlowAreaM2 * exitFlowAreaM2);

  // Kerugian geseran laminar Poiseuille di celah sirip sempit
  const rLaminar =
    (24 * AIR_MU * avgFlowPathM) /
    Math.max(1e-10, dhM * dhM * exitFlowAreaM2);

  const calcSysPressure = (qM3s: number) => rLaminar * qM3s + kTurb * qM3s * qM3s;

  // Model Lengkung P-Q Kipas (dengan sedikit lekukan stall pada kadar aliran rendah)
  const qMaxM3s = Math.max(1e-4, fan.freeDeliveryCFM / CFM_PER_M3S);
  const pMax = fan.maxStaticPressurePa;

  const calcFanPressure = (qM3s: number) => {
    const x = Math.min(1, Math.max(0, qM3s / qMaxM3s));
    // Profil P-Q kipas paksi realistik (sedikit bahu pada x ~ 0.35)
    const stallDip = 0.14 * Math.exp(-Math.pow((x - 0.32) / 0.16, 2));
    const p = pMax * (1 - 0.35 * x - 0.65 * x * x - stallDip * (1 - x));
    return Math.max(0, p);
  };

  // 3. Bina Lengkung P-Q (25 titik) & Cari Titik Operasi Sebenar (Bisection)
  const pqCurve: PQPoint[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const q = (i / steps) * qMaxM3s;
    pqCurve.push({
      cfm: q * CFM_PER_M3S,
      flowM3s: q,
      fanPressurePa: calcFanPressure(q),
      sysPressurePa: calcSysPressure(q),
    });
  }

  let lo = 0;
  let hi = qMaxM3s;
  for (let iter = 0; iter < 32; iter++) {
    const mid = 0.5 * (lo + hi);
    if (calcFanPressure(mid) > calcSysPressure(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const opFlowM3s = 0.5 * (lo + hi);
  const opFlowCFM = opFlowM3s * CFM_PER_M3S;
  const opStaticPressurePa = calcFanPressure(opFlowM3s);
  const opChannelVelocityMs = opFlowM3s / Math.max(1e-5, exitFlowAreaM2);

  // 4. Pengiraan Pemindahan Haba Perolakan & Rintangan Terma
  const reynoldsNumber = (AIR_DENSITY * opChannelVelocityMs * dhM) / AIR_MU;

  // Korelasi Nusselt saluran plat selari (berkembang + pergolakan aliran impingemen kipas)
  const gzInv = (avgFlowPathM / Math.max(1e-5, dhM)) / Math.max(1, reynoldsNumber * AIR_PR);
  const nuLaminar = 7.54 + (0.03 / Math.max(0.002, gzInv)) / (1 + 0.016 * Math.pow(1 / Math.max(0.002, gzInv), 0.66));
  const nuTurb =
    reynoldsNumber > 2300
      ? 0.023 * Math.pow(reynoldsNumber, 0.8) * Math.pow(AIR_PR, 0.4)
      : nuLaminar;
  const impingementBoost = 1.22; // kesan pusaran udara kipas embedded
  const nu = Math.min(65, Math.max(4.5, (reynoldsNumber > 2300 ? nuTurb : nuLaminar) * impingementBoost));

  const convectionH = Math.min(220, Math.max(12, (nu * AIR_K) / Math.max(1e-4, dhM)));

  // Kecekapan sirip (Fin Efficiency)
  const mParam = Math.sqrt((2 * convectionH) / Math.max(1e-4, mat.kThermal * (tFin / 1000)));
  const mL = mParam * finHM;
  const finEff = mL > 0.01 ? Math.tanh(mL) / mL : 1.0;

  // Luas berkesan = A_base + eta_f * A_fins
  const aFinM2 = (finSidesAreaMm2 + finTopAreaMm2) / 1e6;
  const aBaseM2 = exposedBaseAreaMm2 / 1e6;
  const effectiveAreaM2 = Math.max(1e-4, aBaseM2 + finEff * aFinM2);

  // Rintangan perolakan + konduksi tapak + penyebaran (spreading resistance)
  const rConv = 1 / (convectionH * effectiveAreaM2);
  const rBaseCond = (tb / 1000) / (mat.kThermal * Math.max(1e-4, baseAreaMm2 / 1e6));
  const rSpread = 0.085 * (200 / mat.kThermal); // anggaran spreading daripada die 25x25mm
  const thermalResistance = rConv + rBaseCond + rSpread;

  const timResistance = 0.12; // Thermal paste standard (°C/W)
  const junctionTempC =
    params.ambientTempC + params.tdpWatts * (thermalResistance + timResistance);
  const thermalMarginC = params.tMaxJunctionC - junctionTempC;

  // 5. Status & DFM
  const aspectRatio = finH / Math.max(0.4, finGapMm);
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
    thermalMessage = `Margin terma nipis (+${thermalMarginC.toFixed(1)}°C) — tingkatkan RPM atau sirip`;
  }

  const aeroStatus = fan.hasStallRisk ? 'stall-risk' : 'stable';
  const aeroMessage = fan.hasStallRisk
    ? `Risiko stall dikesan (α maks ${fan.maxAlphaDeg.toFixed(1)}°) — aktifkan Auto-Twist`
    : `Aliran bilah stabil (α maks ${fan.maxAlphaDeg.toFixed(1)}° — tiada risiko stall)`;

  return {
    fan,
    pqCurve,
    opFlowM3s,
    opFlowCFM,
    opStaticPressurePa,
    opChannelVelocityMs,
    finHeightMm: finH,
    finGapMm,
    aspectRatio,
    surfaceAreaCm2,
    massGrams,
    reynoldsNumber,
    convectionH,
    finEfficiencyPct: finEff * 100,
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
