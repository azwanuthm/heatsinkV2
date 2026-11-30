import { FanPerformance, SlimCoolerParams, StationResult } from './types';

export const AIR_DENSITY = 1.184; // kg/m^3 pada ~25-30°C
export const CFM_PER_M3S = 2118.88;

/**
 * Polar aerofoil Low-Re dengan kesan stall yang licin dan realistik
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
    const cl = Math.max(0.38, 1.55 - 0.085 * excess);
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
 * Positif = Forward Sweep (ke hadapan mengikut arah putaran).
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
 * Menilai prestasi BEM kipas pada sebarang halaju paksi Vz (m/s).
 * Menghasilkan tekanan statik (Pa), kuasa aci (W), dan status stall sebenar.
 */
export function evaluateFanAtAxialVelocity(
  vzMs: number,
  params: SlimCoolerParams
): {
  staticPressurePa: number;
  shaftPowerW: number;
  hasStall: boolean;
  maxAlphaDeg: number;
  stations: StationResult[];
} {
  const rHubM = params.hubRadiusMm / 1000;
  const rTipM = (params.hubRadiusMm + params.bladeSpanMm) / 1000;
  const omega = (params.rpm * 2 * Math.PI) / 60;
  const sweptAreaM2 = Math.max(1e-5, Math.PI * (rTipM * rTipM - rHubM * rHubM));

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

  // Kerugian kelegaan hujung dikurangkan jika Barrier Ring (Axial-Tech) aktif
  const clearanceRatio = params.tipClearanceMm / Math.max(8, params.bladeSpanMm);
  const ringBonus = params.barrierRing ? 0.55 : 1.0;
  const tipLossFactor = Math.max(0.65, 1 - 1.35 * clearanceRatio * ringBonus);

  // Kekangan unjuran ketinggian rotor slim terhadap kord berkesan
  const maxBladeHM = Math.max(0.004, (params.rotorHeightMm - 1.2) / 1000);

  const stations: StationResult[] = [];
  let totalThrustN = 0;
  let totalTorqueNm = 0;
  let maxAlphaDeg = -90;
  let hasStall = false;

  const vzSafe = Math.max(0.05, vzMs);

  for (let i = 0; i < stationCount; i++) {
    const f = i / (stationCount - 1);
    const rMm = params.hubRadiusMm + f * params.bladeSpanMm;
    const rM = rMm / 1000;
    const uSpeed = omega * rM;

    // Sudut bilah (twist): Auto-Twist direka pada targetVz, atau manual Root->Tip
    let twistDeg: number;
    if (params.autoTwist) {
      const phiDesignDeg = (Math.atan2(params.targetVz, Math.max(0.1, uSpeed)) * 180) / Math.PI;
      twistDeg = Math.min(72, Math.max(8, phiDesignDeg + params.targetAlphaDeg));
    } else {
      twistDeg = params.rootTwistDeg + (params.tipTwistDeg - params.rootTwistDeg) * f;
    }

    const twistRad = (twistDeg * Math.PI) / 180;
    const rawChordM = getStationChordMm(f, params) / 1000;
    const projectedH = rawChordM * Math.sin(twistRad);
    const chordM = projectedH > maxBladeHM ? (rawChordM * maxBladeHM) / projectedH : rawChordM;
    const chordMm = chordM * 1000;

    const camberPct =
      params.camberRootPct + (params.camberTipPct - params.camberRootPct) * f;

    const phiRad = Math.atan2(vzSafe, Math.max(0.1, uSpeed));
    const phiDeg = (phiRad * 180) / Math.PI;
    const alphaDeg = twistDeg - phiDeg;

    const { cl, cd, stalled } = getLowRePolar(alphaDeg, camberPct);
    if (alphaDeg > maxAlphaDeg) maxAlphaDeg = alphaDeg;
    if (stalled) hasStall = true;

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

  // Tekanan statik bersih daripada tujahan BEM (dengan kesan solidity bilah)
  const staticPressurePa = Math.max(0, totalThrustN / sweptAreaM2);
  const shaftPowerW = totalTorqueNm * omega;

  return {
    staticPressurePa,
    shaftPowerW,
    hasStall,
    maxAlphaDeg,
    stations,
  };
}

/**
 * Penilaian penuh kipas embedded: mencari Aliran Bebas (Q_max) dan Tekanan Shutoff (DeltaP_max)
 * secara terus daripada persamaan BEM mengikut Hukum Afiniti Kipas.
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

  // 1. Cari halaju aliran bebas (Vz_free) di mana DeltaP_fan merentasi 0 Pa
  let vzFree = 0.5;
  const stepVz = Math.max(0.15, tipSpeedMs * 0.03);
  while (vzFree < Math.max(25, tipSpeedMs * 1.4)) {
    const res = evaluateFanAtAxialVelocity(vzFree, params);
    if (res.staticPressurePa <= 0.05) break;
    vzFree += stepVz;
  }

  // Haluskan Vz_free dengan bisection 10 lelaran
  let lo = Math.max(0.1, vzFree - stepVz);
  let hi = vzFree;
  for (let k = 0; k < 10; k++) {
    const mid = 0.5 * (lo + hi);
    if (evaluateFanAtAxialVelocity(mid, params).staticPressurePa > 0.05) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const freeVzMs = 0.5 * (lo + hi);
  const freeDeliveryM3s = sweptAreaM2 * freeVzMs;
  const freeDeliveryCFM = freeDeliveryM3s * CFM_PER_M3S;

  // 2. Tekanan statik shutoff (Vz -> 0) & stesen pada titik reka bentuk
  const shutoffRes = evaluateFanAtAxialVelocity(0.08, params);
  const designRes = evaluateFanAtAxialVelocity(params.targetVz, params);

  return {
    fanDiameterMm,
    pocketDiameterMm,
    hubToTipRatio: rHubM / rTipM,
    sweptAreaM2,
    tipSpeedMs,
    freeDeliveryM3s,
    freeDeliveryCFM,
    maxStaticPressurePa: Math.max(shutoffRes.staticPressurePa, designRes.staticPressurePa),
    shaftPowerW: designRes.shaftPowerW,
    maxAlphaDeg: designRes.maxAlphaDeg,
    hasStallRisk: designRes.hasStall,
    stations: designRes.stations,
  };
}
