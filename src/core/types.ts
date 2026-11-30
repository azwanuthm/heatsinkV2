export type FinTopology = 'square-pocket' | 'radial';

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

  // Envelop & Heatsink (mm)
  baseWidthMm: number;       // Lebar X (atau Diameter luar bagi radial)
  baseLengthMm: number;      // Panjang Z (sama dengan lebar bagi radial)
  totalHeightMm: number;     // Ketinggian maksimum envelop (tapak + sirip)
  baseThicknessMm: number;   // Ketebalan tapak (tb)
  finCount: number;          // Bilangan sirip (selari atau jejari)
  finThicknessMm: number;    // Ketebalan sirip (t)
  cableSlot: boolean;        // Alur kabel pada sirip

  // Kipas Embedded & Aerodinamik
  rpm: number;               // Kelajuan putaran (RPM)
  targetVz: number;          // Sasaran halaju paksi Vz (m/s)
  autoTwist: boolean;        // Mod Auto-Twist (Free Vortex)
  targetAlphaDeg: number;    // Sudut serangan sasaran (darjah)
  bladeCount: number;        // Bilangan bilah (B)
  hubRadiusMm: number;       // Jejari hab motor (mm)
  bladeSpanMm: number;       // Panjang bilah / span (mm)
  rootChordMm: number;       // Kord pangkal bilah (mm)
  taperRatio: number;        // Nisbah kembangan hujung (tip/root)
  sweepMm: number;           // Sapuan sabit (+Fwd / -Bwd) mm
  tipClearanceMm: number;    // Kelegaan hujung bilah ke dinding poket (mm)
  rotorHeightMm: number;     // Ketinggian hab & bilah rotor (mm)

  // Beban Termal
  tdpWatts: number;          // Kuasa haba cip (W)
  ambientTempC: number;      // Suhu ambien (°C)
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

  // Titik Operasi Sebenar (Persilangan P-Q Kipas vs Rintangan Sirip)
  opFlowM3s: number;
  opFlowCFM: number;
  opStaticPressurePa: number;
  opChannelVelocityMs: number;

  // Metrik Geometri Heatsink
  finHeightMm: number;
  finGapMm: number;
  aspectRatio: number;
  surfaceAreaCm2: number;
  massGrams: number;

  // Prestasi Termal
  reynoldsNumber: number;
  convectionH: number;       // W/(m^2·K)
  finEfficiencyPct: number;
  thermalResistance: number; // °C/W (heatsink + spreading)
  timResistance: number;     // °C/W
  junctionTempC: number;     // °C
  thermalMarginC: number;    // T_max - T_j

  // Status & Pengesyoran
  thermalStatus: 'optimum' | 'warning' | 'critical';
  thermalMessage: string;
  aeroStatus: 'stable' | 'stall-risk';
  aeroMessage: string;
  dfmMethod: string;
}
