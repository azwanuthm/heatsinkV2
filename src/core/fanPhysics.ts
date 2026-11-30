import { FanPerformance, SlimCoolerParams, StationResult } from './types';

export const AIR_DENSITY = 1.184; // kg/m^3 pada ~25-30°C

/**
 * Polar aerofoil Low-Re dengan kesan stall
 */
export function getNaca4412Polar(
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
    const cl = Math.max(0.42, 1.55 - 0.085 * excess);
    const cd = 0.08 + 0.018 * excess;
    return { cl, cd, stalled: true };
  }

  return { cl: -0.35, cd: 0.09, stalled: true };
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

    // Garis camber arka bulat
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
 * Positif = Forward Sweep (ke hadapan mengikut arah putaran +Z).
 * Negatif = Backward Sweep (ke belakang -Z).
 */
export function getBladeSweepMm(u: number, params: SlimCoolerParams): number {
  const uPos = Math.max(0, u);
  if (params.sweepMode === 'straight') return 0;
  if (params.sweepMode === 'forward') {
    // Sabit licin progresif terus ke hujung bilah (tiada patah balik)
    return params.sweepMm * Math.pow(uPos, 1.55);
  }
  // 'progressive' (Gaya Noctua NF-A12x25): undur sedikit di pangkal, sapu kuat ke hadapan di hujung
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
 * Analisis BEM 7-stesen untuk rotor kipas profil slim
 */
export function evaluateEmbeddedFan(params: SlimCoolerParams): FanPerformance {
  const rHubM = params.hubRadiusMm / 1000;
  const rTipM = (params.hubRadiusMm + params.bladeSpanMm) / 1000;
  const fanDiameterMm = (params.hubRadiusMm + params.bladeSpanMm) * 2;
  const ringExtraMm = params.barrierRing ? 2.4 : 0;
  const pocketDiameterMm = fanDiameterMm + ringExtraMm + 2 * params.tipClearanceMm;
  const omega = (params.rpm * 2 * Math.PI) / 60;

  const sweptAreaM2 = Math.max(1e-5, Math.PI * (rTipM * rTipM - rHubM * rHubM));
  const tipSpeedMs = omega * rTipM;

  const stationCount = 7;
  const drM = (rTipM - rHubM) / stationCount;
  const labels = [
    'Pangkal (Root)',
    '17% Span',
    '33% Span',
    'Tengah (Mid)',
    '67% Span',
    '83% Span',
    'Hujung (Tip)',
  ];

  const stations: StationResult[] = [];
  let totalThrustN = 0;
  let totalTorqueNm = 0;
  let maxAlphaDeg = -90;
  let hasStallRisk = false;

  // Kerugian kelegaan hujung dikurangkan jika Barrier Ring (Axial-Tech) diaktifkan
  const clearanceRatio = params.tipClearanceMm / Math.max(8, params.bladeSpanMm);
  const ringBonus = params.barrierRing ? 0.55 : 1.0;
  const tipLossFactor = Math.max(0.65, 1 - 1.35 * clearanceRatio * ringBonus);

  for (let i = 0; i < stationCount; i++) {
    const f = i / (stationCount - 1);
    const rMm = params.hubRadiusMm + f * params.bladeSpanMm;
    const rM = rMm / 1000;

    const chordMm = getStationChordMm(f, params);
    const chordM = chordMm / 1000;
    const camberPct =
      params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;

    const uSpeed = omega * rM;
    const vzSpeed = Math.max(0.2, params.targetVz);
    const wSpeed = Math.hypot(uSpeed, vzSpeed);
    const phiRad = Math.atan2(vzSpeed, uSpeed);
    const phiDeg = (phiRad * 180) / Math.PI;

    const twistDeg = params.autoTwist
      ? Math.min(72, Math.max(8, phiDeg + params.targetAlphaDeg))
      : params.rootTwistDeg + (params.tipTwistDeg - params.rootTwistDeg) * f;
    const alphaDeg = twistDeg - phiDeg;

    const { cl, cd, stalled } = getNaca4412Polar(alphaDeg, camberPct);
    if (alphaDeg > maxAlphaDeg) maxAlphaDeg = alphaDeg;
    if (stalled) hasStallRisk = true;

    const qDyn = 0.5 * AIR_DENSITY * wSpeed * wSpeed;
    const dL = qDyn * chordM * cl * drM;
    const dD = qDyn * chordM * cd * drM;

    const dT =
      params.bladeCount *
      (dL * Math.cos(phiRad) - dD * Math.sin(phiRad)) *
      tipLossFactor;
    const dQ =
      params.bladeCount * (dL * Math.sin(phiRad) + dD * Math.cos(phiRad)) * rM;

    totalThrustN += Math.max(0, dT);
    totalTorqueNm += Math.max(0, dQ);

    stations.push({
      index: i,
      label: labels[i],
      rFraction: f,
      rMm,
      chordMm,
      uSpeed,
      vzSpeed,
      wSpeed,
      phiDeg,
      alphaDeg,
      twistDeg,
      cl,
      cd,
      isStalled: stalled,
    });
  }

  const midChord = getStationChordMm(0.5, params);
  const solidity =
    (params.bladeCount * midChord) /
    (2 * Math.PI * (params.hubRadiusMm + params.bladeSpanMm * 0.5 || 1));
  const slimHeightFactor = Math.min(1.15, Math.max(0.58, params.rotorHeightMm / 16));

  const designFlowM3s = sweptAreaM2 * params.targetVz;
  const freeDeliveryM3s = designFlowM3s * 1.48;
  const freeDeliveryCFM = freeDeliveryM3s * 2118.88;

  const designDeltaP = Math.max(3, totalThrustN / sweptAreaM2);
  const maxStaticPressurePa = Math.max(
    6,
    designDeltaP * (1.75 + 0.45 * Math.min(1.3, solidity)) * slimHeightFactor
  );

  const shaftPowerW = totalTorqueNm * omega;

  return {
    fanDiameterMm,
    pocketDiameterMm,
    hubToTipRatio: rHubM / rTipM,
    sweptAreaM2,
    tipSpeedMs,
    freeDeliveryCFM,
    maxStaticPressurePa,
    shaftPowerW,
    maxAlphaDeg,
    hasStallRisk,
    stations,
  };
}
