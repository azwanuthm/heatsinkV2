export type FinTopology = 'square-pocket' | 'radial';

export type SweepMode = 'straight' | 'forward' | 'progressive';

export type MaterialId = 'al-6063' | 'al-1050' | 'adc12' | 'cu-c110';

export type TimId = 'paste-std' | 'paste-high' | 'liquid-metal' | 'silicone-pad' | 'custom';

export type CameraView = 'isometric' | 'front' | 'side' | 'top';

export type StudioTab = 'heatsink' | 'fan' | 'thermal' | 'compare';

export type CadExportMode = 'step-multibody' | 'step-cfd';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  shortName: string;
  processTag: string;
  kThermal: number;    // W/(m·K)
  density: number;     // kg/m^3
  colorHex: string;
  metalness: number;
  roughness: number;
  tradeoffNote: string;
}

export interface TimSpec {
  id: TimId;
  name: string;
  shortName: string;
  rTim: number; // °C/W
  note: string;
}

export interface SlimCoolerParams {
  presetId: string;
  topology: FinTopology;
  materialId: MaterialId;

  // 1. Geometri Heatsink (mm)
  baseWidthMm: number;       // 40 - 160 mm
  baseLengthMm: number;      // 40 - 160 mm
  totalHeightMm: number;     // 12 - 75 mm
  baseThicknessMm: number;   // 2.0 - 15.0 mm
  finCount: number;          // 8 - 90 unit
  finThicknessMm: number;    // 0.4 - 4.0 mm
  cableSlot: boolean;        // Alur kabel PWM (paparan 3D sahaja; dikecualikan dari .STEP CFD)

  // 2. Geometri Kipas & Aerodinamik
  designRpm: number;         // RPM Reka Bentuk Bilah (untuk Auto-Twist sahaja)
  targetVz: number;          // Sasaran halaju paksi reka bentuk Vz (m/s)
  autoTwist: boolean;        // Mod Auto-Twist (Free Vortex)
  targetAlphaDeg: number;    // Sudut serangan sasaran reka bentuk (darjah)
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

  // 3. Sumber Haba & Titik Operasi
  rpm: number;               // RPM Operasi Ujian (600 - 8000 RPM)
  tdpWatts: number;          // 10 - 250 W
  dieSizeMm: number;         // Saiz cip silikon segi empat (10 - 45 mm)
  timId: TimId;              // Jenis TIM
  timResistance: number;     // R_TIM (°C/W)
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
  bypassPct: number;
}

export interface FinSweepPoint {
  finCount: number;
  tjC: number;
  bypassPct: number;
  dpPa: number;
}

export interface RpmSweepPoint {
  rpm: number;
  tjC: number;
  cfm: number;
  dba: number;
  powerW: number;
}

export interface FanPerformance {
  fanDiameterMm: number;
  pocketDiameterMm: number;
  rotatingRegionDiaMm: number;
  hubToTipRatio: number;
  sweptAreaM2: number;
  tipSpeedMs: number;
  freeDeliveryM3s: number;
  freeDeliveryCFM: number;
  maxStaticPressurePa: number;
  shutoffPressurePa: number;
  shaftPowerW: number;
  minAlphaDeg: number;
  maxAlphaDeg: number;
  hasStallRisk: boolean;
  stations: StationResult[];
}

export interface ThermalBreakdown {
  rTim: number;
  rSpread: number;
  rBase1D: number;
  rConvCal: number;
  rTotal: number;
}

export interface CoupledThermalResult {
  configCode: string;
  fan: FanPerformance;
  pqCurve: PQPoint[];
  finSweep: FinSweepPoint[];
  rpmSweep: RpmSweepPoint[];

  // Titik Operasi Sebenar
  opFlowM3s: number;
  opFlowCFM: number;
  opChannelFlowCFM: number;
  opStaticPressurePa: number;
  opChannelVelocityMs: number;
  opAxialVelocityMs: number;
  bypassFractionPct: number;
  airflowReachUtilPct: number;
  opStalled: boolean;
  isFreeDeliveryZone: boolean;

  // Kuasa Elektrik (12V DC) & Akustik (termasuk pembetulan RSI GCD & tipClearance)
  shaftPowerOpW: number;
  electricalPowerW: number;
  current12VA: number;
  bladePassingFreqHz: number;
  rsiGcd: number;
  rsiPenaltyDbA: number;
  noiseDbA: number;
  noiseLabel: 'Senyap' | 'Sederhana' | 'Bising' | 'Sangat Bising';

  // Metrik Geometri Heatsink
  finHeightMm: number;
  finGapMm: number;
  aspectRatio: number;
  surfaceAreaCm2: number;
  massGrams: number;

  // Prestasi Termal Dua-Zon (h_channel + h_impingement) & Dwi-Tout
  reynoldsNumber: number;
  flowRegime: 'Laminar' | 'Peralihan' | 'Gelora';
  convectionHLocal: number;
  convectionHEff: number;         // h_channel berkesan (Teertstra + reach decay)
  convectionHImpingement: number; // h_impingement anulus lantai poket (Martin + hub shadow)
  impingementHeatSharePct: number;// % sumbangan UA_imp terhadap UA_tot
  hubShadowPct: number;           // % luas poket ditutup hab motor
  finEfficiencyPct: number;
  airTempRiseC: number;           // Delta T_air campuran pukal (Q_fan)
  airOutletTempC: number;         // T_out campuran pukal (Q_fan)
  airChannelTempRiseC: number;    // Delta T_air celah sirip (Q_channel)
  airChannelOutletTempC: number;  // T_out celah sirip (Q_channel)
  breakdown: ThermalBreakdown;
  thermalResistance: number;      // R_hs = R_convCal + R_base1D + R_spread
  timResistance: number;
  junctionTempC: number;
  baseCenterTempC: number;
  baseEdgeTempC: number;
  thermalMarginC: number;

  // Status Global Tunggal & Naratif Sebab-Akibat
  globalStatus: 'optimum' | 'warning' | 'critical';
  globalBadgeText: string;
  thermalStatus: 'optimum' | 'warning' | 'critical';
  thermalMessage: string;
  aeroStatus: 'stable' | 'stall-risk' | 'free-delivery';
  aeroMessage: string;
  narrativeText: string;
  dfmMethod: string;
}

export interface ReferenceSnapshot {
  label: string;
  params: SlimCoolerParams;
  result: CoupledThermalResult;
}

export interface ParadoxScenario {
  id: string;
  title: string;
  badge: string;
  lesson: string;
  swfsTip: string;
  params: SlimCoolerParams;
}

export interface MiniChallenge {
  id: string;
  title: string;
  goalText: string;
  check: (p: SlimCoolerParams, r: CoupledThermalResult) => boolean;
}
