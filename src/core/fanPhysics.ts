import { FanPerformance, SlimCoolerParams, StationResult } from './types';

export const AIR_DENSITY = 1.184; // kg/m^3 pada ~25-30°C
export const CFM_PER_M3S = 2118.88;

/**
 * Polar aerofoil Low-Re dengan pemulihan pasca-stall realistik (gaya Viterna)
 */
export function getLowRePolar(
  alphaDeg: number,
  camberPct = 6.0
): { cl: number; cd: number; stalled: boolean } {
  const stallAngle = 12.5;
  const zeroLiftAngle = -0.85 * camberPct;

  if (alphaDeg <= stallAngle && alphaDeg >= -8) {
    const cl = Math.min(1.65, 0.102 * (alphaDeg - zeroLiftAngle));
    const cd = 0.014 + 0.00045 * Math.pow(alphaDeg - 2.0, 2);
    return { cl, cd, stalled: false };
  }

  if (alphaDeg > stallAngle) {
    const excess = alphaDeg - stallAngle;
    const cl = Math.max(
      0.55,
      1.55 - 0.065 * Math.min(excess, 15.0) - 0.01 * Math.max(0, excess - 15.0)
    );
    const cd = Math.min(1.35, 0.08 + 0.022 * excess);
    return { cl, cd, stalled: true };
  }

  return { cl: -0.3, cd: 0.09, stalled: true };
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
 * Kord bilah pada stesen jejari u ∈ [0, 1] dengan Taper & Mid-Bulge
 */
export function getStationChordMm(u: number, params: SlimCoolerParams): number {
  const linear = params.rootChordMm * (1 + (params.taperRatio - 1) * u);
  const bulge = params.rootChordMm * params.midBulge * Math.sin(Math.PI * u);
  return Math.max(4, linear + bulge);
}

/**
 * Sudut pitch/twist fizikal bilah pada stesen f ∈ [0, 1].
 * Diasingkan daripada RPM operasi & rintangan sistem (guna designRpm & targetVz)
 * supaya geometri fizikal bilah kekal tetap semasa ujian perbandingan SWFS.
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
 * Menilai prestasi hibrid BEM + Pemulihan Pam Emparan (v4.1):
 * Menghapuskan artifak puncak berganda (double-hump) pada lengkung P-Q dengan
 * menggabungkan pemulihan emparan pada elemen bilah terpegun di zon aliran rendah
 * serta komponen pam jejari berlebar Gaussian 0.25.
 */
export function evaluateFanAtAxialVelocity(
  vzMs: number,
  params: SlimCoolerParams,
  rpmOverride?: number
): {
  staticPressurePa: number;
  shaftPowerW: number;
  hasStall: boolean;
  minAlphaDeg: number;
  maxAlphaDeg: number;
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
  const ringBonus = params.barrierRing ? 0.55 : 1.0;
  const tipLossFactor = Math.max(0.65, 1 - 1.35 * clearanceRatio * ringBonus);
  const maxBladeHM = Math.max(0.004, (params.rotorHeightMm - 1.2) / 1000);

  const vzSafe = Math.max(0.02, vzMs);
  const flowCoeff = vzSafe / Math.max(0.5, uTipMs);
  // Pemberat pemulihan emparan: kuat di zon shutoff (Q->0), melandai pada aliran tinggi
  const stallRecWeight = Math.exp(-Math.pow(flowCoeff / 0.32, 2));

  const stations: StationResult[] = [];
  let totalThrustN = 0;
  let totalCentrifCompN = 0;
  let totalTorqueNm = 0;
  let minAlphaDeg = 90;
  let maxAlphaDeg = -90;
  let stalledStations = 0;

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

    const phiRad = Math.atan2(vzSafe, Math.max(0.05, uSpeed));
    const phiDeg = (phiRad * 180) / Math.PI;
    const alphaDeg = twistDeg - phiDeg;

    const { cl, cd, stalled } = getLowRePolar(alphaDeg, camberPct);
    if (alphaDeg < minAlphaDeg) minAlphaDeg = alphaDeg;
    if (alphaDeg > maxAlphaDeg) maxAlphaDeg = alphaDeg;
    if (stalled) stalledStations++;

    const wSpeed = Math.hypot(uSpeed, vzSafe);
    const qDyn = 0.5 * AIR_DENSITY * wSpeed * wSpeed;
    const dL = qDyn * chordM * cl * drM;
    const dD = qDyn * chordM * cd * drM;

    const dT =
      params.bladeCount *
      (dL * Math.cos(phiRad) - dD * Math.sin(phiRad)) *
      tipLossFactor;
    const dQ =
      params.bladeCount * (dL * Math.sin(phiRad) + dD * Math.cos(phiRad)) * rM;

    totalThrustN += dT;
    totalTorqueNm += Math.max(0, dQ);

    // Pampasan pam emparan 3D pada elemen bilah terpegun di zon aliran rendah
    if (alphaDeg > 12.5) {
      const ex = alphaDeg - 12.5;
      const clStallRec =
        (1.55 - cl) * (0.88 + 0.018 * Math.min(ex, 25.0)) * stallRecWeight;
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
      cl,
      cd,
      isStalled: stalled,
    });
  }

  const dpBem = Math.max(0, totalThrustN / sweptAreaM2);
  const dpRec = Math.max(0, totalCentrifCompN / sweptAreaM2);

  // Komponen tekanan pam jejari asas (lebar Gaussian 0.25 -> pelana stall licin tanpa puncak surge)
  const midChord = getStationChordMm(0.5, params);
  const solidity =
    (params.bladeCount * midChord) /
    (2 * Math.PI * (params.hubRadiusMm + 0.5 * params.bladeSpanMm));
  const centrifWeight = Math.exp(-Math.pow(flowCoeff / 0.25, 2));
  const hFactor = Math.min(1.15, Math.max(0.6, params.rotorHeightMm / 16));
  const dpRadial =
    centrifWeight *
    0.24 *
    Math.min(1.35, 0.55 + 0.65 * solidity) *
    hFactor *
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
    minAlphaDeg,
    maxAlphaDeg,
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
    minAlphaDeg: designRes.minAlphaDeg,
    maxAlphaDeg: designRes.maxAlphaDeg,
    hasStallRisk: designRes.hasStall,
    stations: designRes.stations,
  };
}
