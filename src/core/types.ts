export type FinTopology = 'square-pocket' | 'radial';

export type SweepMode = 'straight' | 'forward' | 'progressive';

export type MaterialId = 'al-6063-silver' | 'al-6063-blue' | 'al-6061-black' | 'cu-c11000';

export type CameraView = 'isometric' | 'front' | 'side' | 'top';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  shortName: string;
  kThermal: number;    // W/(m·K)
  density: number;     // kg/m^3
  colorHex: string;
  metalness: number;
  roughness: number;
}

export interface SlimCoolerParams {
  presetId: string;
  topology: FinTopology;
  materialId: MaterialId;

  // Envelop & Heatsink (mm) - Julat luas untuk eksperimen ekstrem SWFS
  baseWidthMm: number;       // 40 - 160 mm
  baseLengthMm: number;      // 40 - 160 mm
  totalHeightMm: number;     // 12 - 75 mm
  baseThicknessMm: number;   // 2.0 - 15.0 mm
  finCount: number;          // 8 - 90 unit
  finThicknessMm: number;    // 0.4 - 4.0 mm
  cableSlot: boolean;        // Alur kabel pada sirip

  // Kipas Embedded & Aerodinamik Terperinci
  rpm: number;               // 600 - 8000 RPM
  targetVz: number;          // 1.0 - 12.0 m/s
  autoTwist: boolean;        // Mod Auto-Twist (Free Vortex)
  targetAlphaDeg: number;    // 1.0 - 12.0 darjah
  rootTwistDeg: number;      // Twist manual pangkal (15 - 70°)
  tipTwistDeg: number;       // Twist manual hujung (8 - 50°)
  bladeCount: number;        // 3 - 15 bilah
  hubRadiusMm: number;       // 7 - 32 mm
  bladeSpanMm: number;       // 8 - 55 mm
  rootChordMm: number;       // 6 - 40 mm
  taperRatio: number;        // 0.6 - 1.8x
  midBulge: number;          // 0.0 - 0.5x
  sweepMode: SweepMode;      // 'straight' | 'forward' | 'progressive'
  sweepMm: number;           // -25 hingga +25 mm
  camberRootPct: number;     // 2.0 - 14.0 %
  camberTipPct: number;      // 2.0 - 12.0 %
  thickRootPct: number;      // 3.0 - 14.0 %
  thickTipPct: number;       // 2.5 - 10.0 %
  barrierRing: boolean;      // Gelang hujung bilah (Axial-Tech Ring)
  tipClearanceMm: number;    // 0.5 - 6.0 mm
  rotorHeightMm: number;     // 6 - 50 mm

  // Beban Termal
  tdpWatts: number;          // 10 - 250 W
  ambientTempC: number;      // 15 - 50 °C
  tMaxJunctionC: number;     // Had suhu simpang selamat (°C)
}

export interface StationResult {
  index: number;
  label: string;
  rFraction: number;
  rMm: number;
  chordMm: number;
  uSpeed: number;
  vzSpeed: number;
  wSpeed: number;
  phiDeg: number;
  alphaDeg: number;
  twistDeg: number;
  cl: number;
  cd: number;
  isStalled: boolean;
}

export interface PQPoint {
  cfm: number;
  flowM3s: number;
  fanPressurePa: number;
  sysPressurePa: number;
}

export interface FanPerformance {
  fanDiameterMm: number;
  pocketDiameterMm: number;
  hubToTipRatio: number;
  sweptAreaM2: number;
  tipSpeedMs: number;
  freeDeliveryM3s: number;
  freeDeliveryCFM: number;
  maxStaticPressurePa: number;
  shaftPowerW: number;
  maxAlphaDeg: number;
  hasStallRisk: boolean;
  stations: StationResult[];
}

export interface CoupledThermalResult {
  fan: FanPerformance;
  pqCurve: PQPoint[];

  // Titik Operasi Sebenar (Persilangan BEM P-Q vs Rintangan Sirip)
  opFlowM3s: number;
  opFlowCFM: number;
  opStaticPressurePa: number;
  opChannelVelocityMs: number;
  opAxialVelocityMs: number;
  opStalled: boolean;

  // Kuasa Elektrik (12V DC) & Akustik
  shaftPowerOpW: number;
  electricalPowerW: number;
  current12VA: number;
  noiseDbA: number;
  noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising';

  // Metrik Geometri Heatsink
  finHeightMm: number;
  finGapMm: number;
  aspectRatio: number;
  surfaceAreaCm2: number;
  massGrams: number;

  // Prestasi Termal & Aliran Bendalir (Setara SWFS)
  reynoldsNumber: number;
  flowRegime: 'Laminar' | 'Peralihan' | 'Gelora';
  convectionH: number;
  finEfficiencyPct: number;
  airTempRiseC: number;        // Delta T_air = TDP / (m_dot * Cp)
  airOutletTempC: number;      // T_out = T_amb + Delta T_air
  thermalResistance: number;   // R_hs (e-NTU conv+caloric + base + spreading)
  timResistance: number;       // R_TIM
  junctionTempC: number;       // T_j
  thermalMarginC: number;

  // Status & Pengesyoran
  thermalStatus: 'optimum' | 'warning' | 'critical';
  thermalMessage: string;
  aeroStatus: 'stable' | 'stall-risk';
  aeroMessage: string;
  dfmMethod: string;
}
