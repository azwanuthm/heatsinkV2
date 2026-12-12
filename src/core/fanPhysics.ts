import { FanPerformance, SlimCoolerParams, StationResult } from './types';

export const AIR_DENSITY = 1.184; // kg/m^3 pada ~25-30°C
export const AIR_MU_FAN = 1.85e-5; // Pa·s
export const CFM_PER_M3S = 2118.88;

/**
 * Polar aerofoil Low-Re v4.2:
 * - Mengambil kira anjakan stall mengikut arah Sweep (+Fwd menunda stall, -Bwd mempercepat stall)
 * - Mengambil kira seretan bentuk & had stall mengikut Ketebalan Bilah (t/c)
 * - Mengambil kira pemisahan lapisan sempadan apabila Camber ekstrem (>9.5%)
 */
export function getLowRePolar(
  alphaDeg: number,
  camberPct = 6.0,
  thickPct = 6.0,
  sweepDeg = 0.0
): { cl: number; cd: number; stalled: boolean; stallAngleDeg: number } {
  const sweepStallShift =
    sweepDeg >= 0
      ? sweepDeg <= 42
        ? Math.min(3.0, 0.1 * sweepDeg)
        : Math.max(0.5, 3.0 - 0.08 * (sweepDeg - 42))
      : Math.max(-2.5, 0.09 * sweepDeg);

  const thickStallShift =
    thickPct < 4.5
      ? -0.65 * (4.5 - thickPct)
      : Math.min(1.0, 0.25 * (thickPct - 4.5)) - Math.max(0, 0.25 * (thickPct - 9.5));

  const camberStallPenalty = Math.max(0, 0.65 * (camberPct - 9.0));
  const stallAngleDeg = Math.max(
    7.0,
    Math.min(16.0, 12.5 + sweepStallShift + thickStallShift - camberStallPenalty)
  );

  // Camber > 9.5% mengalami pemisahan aliran pada sisi sedutan (kecekapan menurun)
  const effCamber =
    camberPct <= 9.5 ? camberPct : Math.max(5.5, 9.5 - 0.45 * (camberPct - 9.5));
  const zeroLiftAngle = -0.82 * effCamber;

  // Seretan profil asas: ketebalan (form drag) + pemisahan camber ekstrem + crossflow sweep
  const cd0Thick = 0.011 + 0.0018 * thickPct + 0.00055 * thickPct * thickPct;
  const cd0Camber = 0.0065 * Math.pow(Math.max(0, camberPct - 9.0), 1.55);
  const cdSweep = 0.00016 * Math.pow(Math.max(0, Math.abs(sweepDeg) - 28.0), 1.6);
  const cdBase = cd0Thick + cd0Camber + cdSweep;

  if (alphaDeg <= stallAngleDeg && alphaDeg >= -8) {
    const clSlope =
      0.102 *
      (1 - Math.max(0, (thickPct - 8.5) * 0.028)) *
      (1 - Math.max(0, (camberPct - 9.5) * 0.032));
    const clMax = Math.min(1.66, 1.48 + 0.025 * Math.min(effCamber, 9.5));
    const cl = Math.min(clMax, clSlope * (alphaDeg - zeroLiftAngle));
    const cd = cdBase + 0.00048 * Math.pow(alphaDeg - 2.0, 2);
    return { cl, cd, stalled: false, stallAngleDeg };
  }

  if (alphaDeg > stallAngleDeg) {
    const excess = alphaDeg - stallAngleDeg;
    const clPeak = Math.min(1.65, 0.102 * (stallAngleDeg - zeroLiftAngle));
    const cl = Math.max(
      0.48,
      clPeak - 0.068 * Math.min(excess, 15.0) - 0.01 * Math.max(0, excess - 15.0)
    );
    const cd = Math.min(1.45, cdBase + 0.065 + 0.024 * excess);
    return { cl, cd, stalled: true, stallAngleDeg };
  }

  return { cl: -0.3, cd: cdBase + 0.09, stalled: true, stallAngleDeg };
}

/**
 * Koordinat 2D profil aerofoil nipis (Circular-Arc Camber + NACA Thickness)
 * 0 <= x <= 1 (x = 0 ialah Leading Edge bulat, x = 1 ialah Trailing Edge tajam)
 */
export function getThinAirfoilPoints(
  camberPct = 6.0,
  thickPct = 6.0,
  samples = 22
): { x: number; y: number }[] {
  const f = camberPct / 100;
  const t = Math.max(0.025, thickPct / 100);

  const upper: { x: number; y: number }[] = [];
  const lower: { x: number; y: number }[] = [];

  for (let i = 0; i <= samples; i++) {
    const beta = (i / samples) * Math.PI;
    const x = 0.5 * (1 - Math.cos(beta));

    const yt =
      5 *
      t *
      (0.2969 * Math.sqrt(x) -
        0.126 * x -
        0.3516 * x * x +
        0.2843 * x * x * x -
        0.1015 * x * x * x * x);

    const yc = 4 * f * x * (1 - x);
    const dycDx = 4 * f * (1 - 2 * x);
    const theta = Math.atan(dycDx);

    upper.push({ x: x - yt * Math.sin(theta), y: yc + yt * Math.cos(theta) });
    lower.push({ x: x + yt * Math.sin(theta), y: yc - yt * Math.cos(theta) });
  }

  return [...upper, ...lower.reverse().slice(1)];
}

/**
 * Lengkungan sapuan sabit (Sweep) dalam mm.
 * Positif = Forward Sweep (ke hadapan mengikut arah putaran CW).
 */
export function getBladeSweepMm(u: number, params: SlimCoolerParams): number {
  const uPos = Math.max(0, u);
  if (params.sweepMode === 'straight') return 0;
  if (params.sweepMode === 'forward') {
    return params.sweepMm * Math.pow(uPos, 1.55);
  }
  return (
    params.sweepMm *
    (-0.45 * Math.sin(Math.PI * uPos) + 1.15 * Math.pow(uPos, 2.2))
  );
}

/**
 * Sudut sapuan tempatan Lambda(r) = atan(d(sweep)/dr) dalam radian
 */
export function getLocalSweepRad(f: number, params: SlimCoolerParams): number {
  if (params.sweepMode === 'straight' || Math.abs(params.sweepMm) < 1e-4) return 0;
  const du = 0.01;
  const u0 = Math.max(0, f - du);
  const u1 = Math.min(1, f + du);
  const ds = getBladeSweepMm(u1, params) - getBladeSweepMm(u0, params);
  const dr = (u1 - u0) * Math.max(4, params.bladeSpanMm);
  return Math.atan2(ds, dr);
}

/**
 * Kord bilah pada stesen jejari u ∈ [0, 1] dengan Taper & Mid-Bulge
 */
export function getStationChordMm(u: number, params: SlimCoolerParams): number {
  const linear = params.rootChordMm * (1 + (params.taperRatio - 1) * u);
  const bulge = params.rootChordMm * params.midBulge * Math.sin(Math.PI * u);
  return Math.max(4, linear + bulge);
}

/**
 * Sudut pitch/twist fizikal bilah pada stesen f ∈ [0, 1].
 * Diasingkan daripada RPM operasi & rintangan sistem supaya geometri bilah kekal tetap.
 */
export function getPhysicalBladeTwistDeg(
  f: number,
  params: SlimCoolerParams
): number {
  if (params.autoTwist) {
    const rM = (params.hubRadiusMm + f * params.bladeSpanMm) / 1000;
    const omegaDes = (params.designRpm * 2 * Math.PI) / 60;
    const uDes = omegaDes * rM;
    const phiDesDeg =
      (Math.atan2(params.targetVz, Math.max(0.1, uDes)) * 180) / Math.PI;
    return Math.min(68, Math.max(10, phiDesDeg + params.targetAlphaDeg));
  }
  return params.rootTwistDeg + (params.tipTwistDeg - params.rootTwistDeg) * f;
}

/**
 * Menilai prestasi hibrid BEM 3D + Pemulihan Pam Emparan (v4.2):
 * - Simple Sweep Theory (cos Lambda) + Crossflow Drag + Anjakan Stall Sweep
 * - Weinig Cascade Solidity Blockage apabila sigma > 0.85
 * - Ketebalan & Camber Ekstrem dalam Polar Low-Re
 * - Geseran Viskos Gelang Berputar (Barrier Ring) pada kuasa aci
 */
export function evaluateFanAtAxialVelocity(
  vzMs: number,
  params: SlimCoolerParams,
  rpmOverride?: number
): {
  staticPressurePa: number;
  shaftPowerW: number;
  hasStall: boolean;
  negAlphaCount: number;
  avgAlphaDeg: number;
  minAlphaDeg: number;
  maxAlphaDeg: number;
  midSolidity: number;
  tipSweepDeg: number;
  maxAbsSweepDeg: number;
  stations: StationResult[];
} {
  const activeRpm = rpmOverride ?? params.rpm;
  const rHubM = params.hubRadiusMm / 1000;
  const spanM = params.bladeSpanMm / 1000;
  const rTipM = rHubM + spanM;
  const omega = (activeRpm * 2 * Math.PI) / 60;
  const sweptAreaM2 = Math.max(1e-5, Math.PI * (rTipM * rTipM - rHubM * rHubM));
  const uTipMs = omega * rTipM;

  const stationCount = 7;
  const drM = spanM / stationCount;
  const labels = [
    'Pangkal (Root)',
    '17% Span',
    '33% Span',
    'Tengah (Mid)',
    '67% Span',
    '83% Span',
    'Hujung (Tip)',
  ];

  const clearanceRatio = params.tipClearanceMm / Math.max(8, params.bladeSpanMm);
  const ringBonus = params.barrierRing ? 0.42 : 1.0;
  const tipLossFactor = Math.max(0.65, 1 - 1.35 * clearanceRatio * ringBonus);
  const maxBladeHM = Math.max(0.004, (params.rotorHeightMm - 1.2) / 1000);

  const vzSafe = Math.max(0.02, vzMs);
  const flowCoeff = vzSafe / Math.max(0.5, uTipMs);
  const stallRecWeight = Math.exp(-Math.pow(flowCoeff / 0.32, 2));

  const stations: StationResult[] = [];
  let totalThrustN = 0;
  let totalCentrifCompN = 0;
  let totalTorqueNm = 0;
  let minAlphaDeg = 90;
  let maxAlphaDeg = -90;
  let sumAlphaDeg = 0;
  let stalledStations = 0;
  let negAlphaCount = 0;
  let maxAbsSweepDeg = 0;

  for (let i = 0; i < stationCount; i++) {
    const f = i / (stationCount - 1);
    const rMm = params.hubRadiusMm + f * params.bladeSpanMm;
    const rM = rMm / 1000;
    const uSpeed = omega * rM;

    const twistDeg = getPhysicalBladeTwistDeg(f, params);
    const twistRad = (twistDeg * Math.PI) / 180;

    const rawChordM = getStationChordMm(f, params) / 1000;
    const projectedH = rawChordM * Math.sin(twistRad);
    const chordM =
      projectedH > maxBladeHM ? (rawChordM * maxBladeHM) / projectedH : rawChordM;
    const chordMm = chordM * 1000;

    const camberPct =
      params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;
    const thickPct =
      params.thickRootPct + (params.thickTipPct - params.thickRootPct) * f;

    const sweepRad = getLocalSweepRad(f, params);
    const sweepDeg = (sweepRad * 180) / Math.PI;
    if (Math.abs(sweepDeg) > maxAbsSweepDeg) maxAbsSweepDeg = Math.abs(sweepDeg);
    const cosSweep = Math.max(0.45, Math.cos(sweepRad));

    // Gangguan kekisi bilah (Weinig Cascade Interference) apabila solidity tempatan > 0.85
    const solidityLoc = (params.bladeCount * chordMm) / (2 * Math.PI * rMm);
    let cascadeLiftEff = 1.0;
    let cascadeCdExtra = 0.0;
    if (solidityLoc > 0.85) {
      const exS = solidityLoc - 0.85;
      cascadeLiftEff = 1 / (1 + 0.95 * Math.pow(exS, 1.55));
      cascadeCdExtra = 0.045 * Math.pow(exS, 1.6);
    }

    const phiRad = Math.atan2(vzSafe, Math.max(0.05, uSpeed));
    const phiDeg = (phiRad * 180) / Math.PI;
    const alphaDeg = twistDeg - phiDeg;

    sumAlphaDeg += alphaDeg;
    if (alphaDeg < minAlphaDeg) minAlphaDeg = alphaDeg;
    if (alphaDeg > maxAlphaDeg) maxAlphaDeg = alphaDeg;
    if (alphaDeg < -0.5) negAlphaCount++;

    const { cl: clRaw, cd: cdRaw, stalled, stallAngleDeg } = getLowRePolar(
      alphaDeg,
      camberPct,
      thickPct,
      sweepDeg
    );
    if (stalled) stalledStations++;

    // Terapkan Simple Sweep cos(Lambda) dan faktor kekisi bilah
    const clEff = clRaw * cosSweep * cascadeLiftEff;
    const cdEff = cdRaw + cascadeCdExtra;

    const wSpeed = Math.hypot(uSpeed, vzSafe);
    const qDyn = 0.5 * AIR_DENSITY * wSpeed * wSpeed;
    const dL = qDyn * chordM * clEff * drM;
    const dD = qDyn * chordM * cdEff * drM;

    const dT =
      params.bladeCount *
      (dL * Math.cos(phiRad) - dD * Math.sin(phiRad)) *
      tipLossFactor;
    const dQ =
      params.bladeCount * (dL * Math.sin(phiRad) + dD * Math.cos(phiRad)) * rM;

    totalThrustN += dT;
    totalTorqueNm += Math.max(0, dQ);

    // Pampasan pam emparan 3D pada elemen bilah terpegun di zon aliran rendah
    if (alphaDeg > stallAngleDeg) {
      const ex = alphaDeg - stallAngleDeg;
      const clStallRec =
        Math.max(0, 1.55 - clRaw) *
        (0.88 + 0.018 * Math.min(ex, 25.0)) *
        stallRecWeight *
        cosSweep *
        cascadeLiftEff;
      const dLRec = qDyn * chordM * clStallRec * drM;
      totalCentrifCompN +=
        params.bladeCount * dLRec * Math.cos(phiRad) * tipLossFactor;
    }

    stations.push({
      index: i,
      label: labels[i],
      rFraction: f,
      rMm,
      chordMm,
      uSpeed,
      vzSpeed: vzSafe,
      wSpeed,
      phiDeg,
      alphaDeg,
      twistDeg,
      sweepDeg,
      stallAngleDeg,
      solidity: solidityLoc,
      cl: clEff,
      cd: cdEff,
      isStalled: stalled,
    });
  }

  // Tambahan tork geseran viskos permukaan luar gelang berputar (Barrier Ring)
  if (params.barrierRing) {
    const ringHM = Math.min(maxBladeHM, (params.rotorHeightMm * 0.72) / 1000);
    const reRing = (AIR_DENSITY * uTipMs * rTipM) / AIR_MU_FAN;
    const cfRing = 0.074 / Math.pow(Math.max(1000, reRing), 0.2);
    const ringAreaM2 = 2 * Math.PI * (rTipM + 0.0012) * ringHM;
    totalTorqueNm +=
      0.5 * AIR_DENSITY * uTipMs * uTipMs * cfRing * ringAreaM2 * rTipM * 2.2;
  }

  const dpBem = Math.max(0, totalThrustN / sweptAreaM2);
  const dpRec = Math.max(0, totalCentrifCompN / sweptAreaM2);

  const midSolidity = stations[3].solidity;
  const tipSweepDeg = stations[6].sweepDeg;
  const solEffRad =
    Math.min(1.25, 0.55 + 0.65 * midSolidity) /
    (1 + 0.55 * Math.pow(Math.max(0, midSolidity - 1.1), 1.6));
  const centrifWeight = Math.exp(-Math.pow(flowCoeff / 0.25, 2));
  const hFactor = Math.min(1.15, Math.max(0.6, params.rotorHeightMm / 16));
  const outerCosSweep = Math.max(
    0.55,
    Math.cos((stations[5].sweepDeg * Math.PI) / 180)
  );
  const dpRadial =
    centrifWeight *
    0.24 *
    solEffRad *
    hFactor *
    outerCosSweep *
    tipLossFactor *
    0.5 *
    AIR_DENSITY *
    uTipMs *
    uTipMs;

  const staticPressurePa = dpBem + dpRec + dpRadial;
  const shaftPowerW = totalTorqueNm * omega;

  return {
    staticPressurePa,
    shaftPowerW,
    hasStall: stalledStations >= 2,
    negAlphaCount,
    avgAlphaDeg: sumAlphaDeg / stationCount,
    minAlphaDeg,
    maxAlphaDeg,
    midSolidity,
    tipSweepDeg,
    maxAbsSweepDeg,
    stations,
  };
}

/**
 * Penilaian penuh kipas embedded: mencari Aliran Bebas (Q_max) dan Tekanan Shutoff (DeltaP_0)
 */
export function evaluateEmbeddedFan(
  params: SlimCoolerParams,
  rpmOverride?: number
): FanPerformance {
  const activeRpm = rpmOverride ?? params.rpm;
  const rHubM = params.hubRadiusMm / 1000;
  const rTipM = (params.hubRadiusMm + params.bladeSpanMm) / 1000;
  const fanDiameterMm = (params.hubRadiusMm + params.bladeSpanMm) * 2;
  const ringExtraMm = params.barrierRing ? 2.4 : 0;
  const pocketDiameterMm = fanDiameterMm + ringExtraMm + 2 * params.tipClearanceMm;
  const rotatingRegionDiaMm = fanDiameterMm + ringExtraMm + params.tipClearanceMm;

  const omega = (activeRpm * 2 * Math.PI) / 60;
  const sweptAreaM2 = Math.max(1e-5, Math.PI * (rTipM * rTipM - rHubM * rHubM));
  const tipSpeedMs = omega * rTipM;

  let vzFree = 0.4;
  const stepVz = Math.max(0.15, tipSpeedMs * 0.03);
  while (vzFree < Math.max(25, tipSpeedMs * 1.4)) {
    const res = evaluateFanAtAxialVelocity(vzFree, params, activeRpm);
    if (res.staticPressurePa <= 0.05) break;
    vzFree += stepVz;
  }

  let lo = Math.max(0.05, vzFree - stepVz);
  let hi = vzFree;
  for (let k = 0; k < 10; k++) {
    const mid = 0.5 * (lo + hi);
    if (evaluateFanAtAxialVelocity(mid, params, activeRpm).staticPressurePa > 0.05) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const freeVzMs = 0.5 * (lo + hi);
  const freeDeliveryM3s = sweptAreaM2 * freeVzMs;
  const freeDeliveryCFM = freeDeliveryM3s * CFM_PER_M3S;

  const shutoffRes = evaluateFanAtAxialVelocity(0.02, params, activeRpm);
  const designRes = evaluateFanAtAxialVelocity(params.targetVz, params, activeRpm);

  return {
    fanDiameterMm,
    pocketDiameterMm,
    rotatingRegionDiaMm,
    hubToTipRatio: rHubM / rTipM,
    sweptAreaM2,
    tipSpeedMs,
    freeDeliveryM3s,
    freeDeliveryCFM,
    shutoffPressurePa: shutoffRes.staticPressurePa,
    maxStaticPressurePa: Math.max(shutoffRes.staticPressurePa, designRes.staticPressurePa),
    shaftPowerW: designRes.shaftPowerW,
    midSolidity: designRes.midSolidity,
    tipSweepDeg: designRes.tipSweepDeg,
    maxAbsSweepDeg: designRes.maxAbsSweepDeg,
    minAlphaDeg: designRes.minAlphaDeg,
    maxAlphaDeg: designRes.maxAlphaDeg,
    hasStallRisk: designRes.hasStall,
    stations: designRes.stations,
  };
}
