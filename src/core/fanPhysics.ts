import { FanPerformance, SlimCoolerParams, StationResult } from './types';

export const AIR_DENSITY = 1.184; // kg/m^3 pada ~25-30°C

/**
 * Polar NACA 4412 dengan kesan stall selepas 13.5 darjah
 */
export function getNaca4412Polar(alphaDeg: number): {
  cl: number;
  cd: number;
  stalled: boolean;
} {
  const stallAngle = 13.5;
  const zeroLiftAngle = -4.0;

  if (alphaDeg <= stallAngle && alphaDeg >= -8) {
    const cl = Math.min(1.55, 0.102 * (alphaDeg - zeroLiftAngle));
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
 * Koordinat 2D profil aerofoil NACA 4412 (0 <= x <= 1)
 */
export function getNaca4412Points(samples = 22): { x: number; y: number }[] {
  const m = 0.04; // maximum camber 4%
  const p = 0.4;  // location of max camber 40%
  const t = 0.12; // max thickness 12%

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

    let yc = 0;
    let dycDx = 0;
    if (x < p && p > 0) {
      yc = (m / (p * p)) * (2 * p * x - x * x);
      dycDx = ((2 * m) / (p * p)) * (p - x);
    } else {
      yc = (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x);
      dycDx = ((2 * m) / ((1 - p) * (1 - p))) * (p - x);
    }

    const theta = Math.atan(dycDx);
    upper.push({ x: x - yt * Math.sin(theta), y: yc + yt * Math.cos(theta) });
    lower.push({ x: x + yt * Math.sin(theta), y: yc - yt * Math.cos(theta) });
  }

  return [...upper, ...lower.reverse().slice(1)];
}

/**
 * Analisis BEM 7-stesen untuk rotor kipas profil slim
 */
export function evaluateEmbeddedFan(params: SlimCoolerParams): FanPerformance {
  const rHubM = params.hubRadiusMm / 1000;
  const rTipM = (params.hubRadiusMm + params.bladeSpanMm) / 1000;
  const fanDiameterMm = (params.hubRadiusMm + params.bladeSpanMm) * 2;
  const pocketDiameterMm = fanDiameterMm + 2 * params.tipClearanceMm;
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

  // Sudut rujukan tengah jika Auto-Twist dimatikan
  const rMidM = 0.5 * (rHubM + rTipM);
  const phiMidDeg = (Math.atan2(params.targetVz, omega * rMidM) * 180) / Math.PI;
  const fixedPitchDeg = phiMidDeg + params.targetAlphaDeg;

  const stations: StationResult[] = [];
  let totalThrustN = 0;
  let totalTorqueNm = 0;
  let maxAlphaDeg = -90;
  let hasStallRisk = false;

  // Kerugian kelegaan hujung (tip clearance loss factor)
  const clearanceRatio = params.tipClearanceMm / Math.max(10, params.bladeSpanMm);
  const tipLossFactor = Math.max(0.68, 1 - 1.35 * clearanceRatio);

  for (let i = 0; i < stationCount; i++) {
    const f = i / (stationCount - 1);
    const rMm = params.hubRadiusMm + f * params.bladeSpanMm;
    const rM = rMm / 1000;

    const chordMm = params.rootChordMm * (1 + (params.taperRatio - 1) * f);
    const chordM = chordMm / 1000;

    const uSpeed = omega * rM;
    const vzSpeed = Math.max(0.2, params.targetVz);
    const wSpeed = Math.hypot(uSpeed, vzSpeed);
    const phiRad = Math.atan2(vzSpeed, uSpeed);
    const phiDeg = (phiRad * 180) / Math.PI;

    const twistDeg = params.autoTwist
      ? phiDeg + params.targetAlphaDeg
      : fixedPitchDeg;
    const alphaDeg = twistDeg - phiDeg;

    const { cl, cd, stalled } = getNaca4412Polar(alphaDeg);
    if (alphaDeg > maxAlphaDeg) maxAlphaDeg = alphaDeg;
    if (stalled) hasStallRisk = true;

    const qDyn = 0.5 * AIR_DENSITY * wSpeed * wSpeed;
    const dL = qDyn * chordM * cl * drM;
    const dD = qDyn * chordM * cd * drM;

    const dT = params.bladeCount * (dL * Math.cos(phiRad) - dD * Math.sin(phiRad)) * tipLossFactor;
    const dQ = params.bladeCount * (dL * Math.sin(phiRad) + dD * Math.cos(phiRad)) * rM;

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

  // Skala aliran bebas (Free Delivery) & tekanan statik maksimum (Shutoff)
  // Mengambil kira nisbah ketinggian rotor slim terhadap kord
  const solidity =
    (params.bladeCount * params.rootChordMm * (0.5 + 0.5 * params.taperRatio)) /
    (2 * Math.PI * ((params.hubRadiusMm + params.bladeSpanMm * 0.5) || 1));
  const slimHeightFactor = Math.min(1.1, Math.max(0.62, params.rotorHeightMm / 16));

  const designFlowM3s = sweptAreaM2 * params.targetVz;
  const freeDeliveryM3s = designFlowM3s * 1.48;
  const freeDeliveryCFM = freeDeliveryM3s * 2118.88;

  // Tekanan statik shutoff daripada tujahan BEM + faktor solidity kipas slim
  const designDeltaP = Math.max(3, totalThrustN / sweptAreaM2);
  const maxStaticPressurePa = Math.max(
    6,
    designDeltaP * (1.75 + 0.45 * Math.min(1.2, solidity)) * slimHeightFactor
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
