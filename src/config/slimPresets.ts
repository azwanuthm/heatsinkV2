import {
  MaterialId,
  MaterialSpec,
  MiniChallenge,
  ParadoxScenario,
  SlimCoolerParams,
  TimId,
  TimSpec,
} from '../core/types';

/**
 * 4 Bahan Logam Industri Sebenar (tanpa warna kosmetik biru/hitam)
 * Setiap bahan mempunyai trade-off k, ketumpatan, & proses pengilangan sebenar.
 */
export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  'al-6063': {
    id: 'al-6063',
    name: 'Aluminium 6063-T5 (Extruded)',
    shortName: 'Al-6063-T5',
    processTag: 'Extrusion Piawai',
    kThermal: 201,
    density: 2700,
    colorHex: '#cbd5e1',
    metalness: 0.72,
    roughness: 0.28,
    tradeoffNote: 'Penanda aras industri — seimbang dari segi kos, jisim, dan konduksi.',
  },
  'al-1050': {
    id: 'al-1050',
    name: 'Aluminium 1050 (Skived / Forged)',
    shortName: 'Al-1050',
    processTag: 'Skived / Cold-Forged',
    kThermal: 229,
    density: 2710,
    colorHex: '#e2e8f0',
    metalness: 0.78,
    roughness: 0.22,
    tradeoffNote: 'Aloi tulen berkonduksi tinggi; sesuai untuk sirip nipis skived/radial.',
  },
  adc12: {
    id: 'adc12',
    name: 'Aluminium ADC12 (Die-Cast)',
    shortName: 'Al-ADC12',
    processTag: 'High-Pressure Die-Cast',
    kThermal: 96,
    density: 2740,
    colorHex: '#94a3b8',
    metalness: 0.48,
    roughness: 0.46,
    tradeoffNote: 'Kos rendah untuk bentuk rumit, tetapi k rendah (96 W/mK) → R_spread tinggi!',
  },
  'cu-c110': {
    id: 'cu-c110',
    name: 'Kuprum Elektrolitik C11000',
    shortName: 'Kuprum C110',
    processTag: 'Skived / Soldered Cu',
    kThermal: 385,
    density: 8960,
    colorHex: '#c87544',
    metalness: 0.85,
    roughness: 0.24,
    tradeoffNote: 'Konduksi tertinggi (385 W/mK) untuk 1U/TDP tinggi, tetapi 3.3× lebih berat.',
  },
};

export const TIM_OPTIONS: Record<TimId, TimSpec> = {
  'paste-std': {
    id: 'paste-std',
    name: 'Pes Terma Piawai (4 W/mK)',
    shortName: 'Pes Piawai',
    rTim: 0.08,
    note: 'Rintangan sentuhan lazim OEM (~0.08 °C/W).',
  },
  'paste-high': {
    id: 'paste-high',
    name: 'Pes Prestasi Tinggi (12 W/mK)',
    shortName: 'Pes Pro',
    rTim: 0.045,
    note: 'Gred Noctua NT-H2 / Kryonaut (~0.045 °C/W).',
  },
  'liquid-metal': {
    id: 'liquid-metal',
    name: 'Logam Cecair Ga-In (73 W/mK)',
    shortName: 'Liquid Metal',
    rTim: 0.02,
    note: 'Rintangan minimum (~0.02 °C/W); elakkan sentuhan langsung dengan Aluminium.',
  },
  'silicone-pad': {
    id: 'silicone-pad',
    name: 'Pad Silikon 1.0 mm (3 W/mK)',
    shortName: 'Pad Silikon',
    rTim: 0.18,
    note: 'Lazim pada chipset/VRM; rintangan tinggi (~0.18 °C/W).',
  },
  custom: {
    id: 'custom',
    name: 'Tersuai (Manual)',
    shortName: 'Tersuai',
    rTim: 0.08,
    note: 'Laras nilai R_TIM secara manual mengikut tetapan Contact Resistance SWFS.',
  },
};

export interface SlimPreset {
  id: string;
  label: string;
  subtitle: string;
  params: SlimCoolerParams;
}

export const SLIM_PRESETS: SlimPreset[] = [
  {
    id: 'sff-square-28',
    label: 'SFF Square 28mm',
    subtitle: 'Al-6063 Extruded · 65W',
    params: {
      presetId: 'sff-square-28',
      topology: 'square-pocket',
      materialId: 'al-6063',
      baseWidthMm: 92,
      baseLengthMm: 92,
      totalHeightMm: 28,
      baseThicknessMm: 5.0,
      finCount: 28,
      finThicknessMm: 1.2,
      cableSlot: true,
      designRpm: 2400,
      rpm: 2400,
      targetVz: 3.4,
      autoTwist: true,
      targetAlphaDeg: 4.5,
      rootTwistDeg: 46,
      tipTwistDeg: 20,
      bladeCount: 7,
      hubRadiusMm: 15,
      bladeSpanMm: 21,
      rootChordMm: 15,
      taperRatio: 1.25,
      midBulge: 0.2,
      sweepMode: 'forward',
      sweepMm: 8.0,
      camberRootPct: 8.0,
      camberTipPct: 5.0,
      thickRootPct: 7.0,
      thickTipPct: 4.0,
      barrierRing: false,
      tipClearanceMm: 1.5,
      rotorHeightMm: 16,
      tdpWatts: 65,
      dieSizeMm: 25,
      timId: 'paste-std',
      timResistance: 0.08,
      ambientTempC: 30,
      tMaxJunctionC: 85,
    },
  },
  {
    id: 'radial-slim-32',
    label: 'Radial Slim 32mm',
    subtitle: 'Al-1050 Skived · 65W',
    params: {
      presetId: 'radial-slim-32',
      topology: 'radial',
      materialId: 'al-1050',
      baseWidthMm: 96,
      baseLengthMm: 96,
      totalHeightMm: 32,
      baseThicknessMm: 5.5,
      finCount: 56,
      finThicknessMm: 0.9,
      cableSlot: false,
      designRpm: 2600,
      rpm: 2600,
      targetVz: 3.6,
      autoTwist: true,
      targetAlphaDeg: 5.0,
      rootTwistDeg: 48,
      tipTwistDeg: 22,
      bladeCount: 9,
      hubRadiusMm: 13,
      bladeSpanMm: 18,
      rootChordMm: 13.5,
      taperRatio: 1.22,
      midBulge: 0.22,
      sweepMode: 'progressive',
      sweepMm: 8.5,
      camberRootPct: 8.5,
      camberTipPct: 5.5,
      thickRootPct: 6.5,
      thickTipPct: 4.0,
      barrierRing: true,
      tipClearanceMm: 1.2,
      rotorHeightMm: 18,
      tdpWatts: 65,
      dieSizeMm: 25,
      timId: 'paste-std',
      timResistance: 0.08,
      ambientTempC: 30,
      tMaxJunctionC: 85,
    },
  },
  {
    id: 'chipset-adc12-20',
    label: 'Chipset 20mm',
    subtitle: 'Al-ADC12 Die-Cast · 35W',
    params: {
      presetId: 'chipset-adc12-20',
      topology: 'square-pocket',
      materialId: 'adc12',
      baseWidthMm: 76,
      baseLengthMm: 76,
      totalHeightMm: 20,
      baseThicknessMm: 4.0,
      finCount: 22,
      finThicknessMm: 1.3,
      cableSlot: true,
      designRpm: 2800,
      rpm: 2800,
      targetVz: 3.0,
      autoTwist: true,
      targetAlphaDeg: 4.5,
      rootTwistDeg: 42,
      tipTwistDeg: 18,
      bladeCount: 7,
      hubRadiusMm: 12,
      bladeSpanMm: 16,
      rootChordMm: 12,
      taperRatio: 1.2,
      midBulge: 0.15,
      sweepMode: 'forward',
      sweepMm: 6.0,
      camberRootPct: 7.5,
      camberTipPct: 4.5,
      thickRootPct: 6.0,
      thickTipPct: 3.5,
      barrierRing: false,
      tipClearanceMm: 1.5,
      rotorHeightMm: 12,
      tdpWatts: 35,
      dieSizeMm: 16,
      timId: 'paste-std',
      timResistance: 0.1,
      ambientTempC: 30,
      tMaxJunctionC: 85,
    },
  },
  {
    id: 'server-1u-26',
    label: 'Pelayan 1U 26mm',
    subtitle: 'Kuprum C11000 · 125W',
    params: {
      presetId: 'server-1u-26',
      topology: 'square-pocket',
      materialId: 'cu-c110',
      baseWidthMm: 108,
      baseLengthMm: 108,
      totalHeightMm: 26,
      baseThicknessMm: 4.5,
      finCount: 38,
      finThicknessMm: 0.9,
      cableSlot: true,
      designRpm: 3800,
      rpm: 3800,
      targetVz: 4.8,
      autoTwist: true,
      targetAlphaDeg: 5.5,
      rootTwistDeg: 50,
      tipTwistDeg: 24,
      bladeCount: 9,
      hubRadiusMm: 15,
      bladeSpanMm: 24,
      rootChordMm: 15,
      taperRatio: 1.25,
      midBulge: 0.22,
      sweepMode: 'progressive',
      sweepMm: 10.0,
      camberRootPct: 9.0,
      camberTipPct: 6.0,
      thickRootPct: 6.5,
      thickTipPct: 4.0,
      barrierRing: true,
      tipClearanceMm: 1.0,
      rotorHeightMm: 16,
      tdpWatts: 125,
      dieSizeMm: 30,
      timId: 'paste-high',
      timResistance: 0.06,
      ambientTempC: 35,
      tMaxJunctionC: 90,
    },
  },
];

/**
 * 4 Senario Paradoks Kejuruteraan untuk diuji & disahkan dalam SWFS
 */
export const PARADOX_SCENARIOS: ParadoxScenario[] = [
  {
    id: 'choked-fins',
    title: 'Paradoks 1: Sirip Terlalu Rapat (Tercekik)',
    badge: 'Aliran Pintas >60%',
    lesson:
      'Menambah bilangan sirip kepada 56 unit menaikkan luas permukaan, tetapi celah sempit (<0.5 mm) mencekik aliran dan memaksa udara melompat keluar ke atas (bypass) — menyebabkan Tj melonjak panas!',
    swfsTip:
      'Dalam SWFS, paparkan Flow Trajectories berwarna halaju: anda akan nampak pusaran udara memantul keluar di atas poket tanpa menembusi celah sirip.',
    params: {
      ...SLIM_PRESETS[0].params,
      presetId: 'paradox-choked',
      finCount: 56,
      finThicknessMm: 1.2,
    },
  },
  {
    id: 'spreading-limit',
    title: 'Paradoks 2: Tapak Besar Nipis (Had Penyebaran)',
    badge: 'R_spread Dominan',
    lesson:
      'Tapak gergasi 160×160 mm dengan ketebalan nipis 3.0 mm (ADC12) & cip kecil 16 mm kelihatan hebat di atas kertas (>1800 cm²), tetapi haba gagal mengalir ke sirip luar — aktifkan Peta Haba 3D untuk melihat titik panas terperangkap di tengah!',
    swfsTip:
      'Dalam SWFS, aktifkan Surface Plot suhu logam: suhu sirip di bucu luar hampir menyamai suhu ambien (sirip membazir jisim).',
    params: {
      ...SLIM_PRESETS[0].params,
      presetId: 'paradox-spreading',
      materialId: 'adc12',
      baseWidthMm: 160,
      baseLengthMm: 160,
      baseThicknessMm: 3.0,
      finCount: 28,
      dieSizeMm: 16,
    },
  },
  {
    id: 'blade-stall',
    title: 'Paradoks 3: Bilah Curam Tanpa Auto-Twist (Stall)',
    badge: 'Risiko Stall',
    lesson:
      'Mematikan Auto-Twist dan menetapkan sudut bilah terlalu curam (56°→46°) menyebabkan sudut serangan melebihi 12.5°. Aliran terpisah daripada bilah (stall), tekanan statik jatuh, dan bunyi akustik meningkat.',
    swfsTip:
      'Dalam SWFS (Rotating Region), semak Cut Plot tekanan & halaju relatif pada bilah — zon pemisahan aliran jelas kelihatan di belakang leading edge.',
    params: {
      ...SLIM_PRESETS[0].params,
      presetId: 'paradox-stall',
      autoTwist: false,
      rootTwistDeg: 56,
      tipTwistDeg: 46,
      rpm: 2400,
    },
  },
  {
    id: 'copper-tradeoff',
    title: 'Paradoks 4: Kuprum 3.3× Berat, Penurunan Suhu Kecil',
    badge: 'Trade-off Jisim',
    lesson:
      'Menukar SFF 92mm (65W, die 25mm) kepada Kuprum C11000 menaikkan jisim dari ~217g ke ~720g (+230%), tetapi Tj hanya turun beberapa darjah kerana rintangan perolakan udara (R_conv) masih menjadi kekangan utama.',
    swfsTip:
      'Bandingkan pecahan R_spread vs R_conv: Kuprum hanya berbaloi apabila fluks haba die sangat tinggi (TDP >100W atau die kecil).',
    params: {
      ...SLIM_PRESETS[0].params,
      presetId: 'paradox-copper',
      materialId: 'cu-c110',
    },
  },
];

/**
 * 3 Cabaran Mini P&P Interaktif (status lulus/gagal dikira secara langsung)
 */
export const MINI_CHALLENGES: MiniChallenge[] = [
  {
    id: 'silent-sff',
    title: 'Cabaran 1: SFF Senyap Profil 25mm',
    goalText: 'TDP ≥ 65W, H ≤ 25mm, Tj < 75°C & Bunyi ≤ 30 dBA',
    check: (p, r) =>
      p.tdpWatts >= 65 &&
      p.totalHeightMm <= 25 &&
      r.junctionTempC < 75 &&
      r.noiseDbA <= 30,
  },
  {
    id: 'lightweight-100w',
    title: 'Cabaran 2: Penyejuk 100W Ringan (<300g)',
    goalText: 'TDP ≥ 100W, Jisim < 300g, Tj < 82°C & Tiada Stall',
    check: (p, r) =>
      p.tdpWatts >= 100 &&
      r.massGrams < 300 &&
      r.junctionTempC < 82 &&
      !r.opStalled,
  },
  {
    id: 'low-bypass-radial',
    title: 'Cabaran 3: Kecekapan Aliran Tinggi',
    goalText: 'Aliran Pintas (Bypass) < 15%, Tj < 68°C & Arus < 0.30A',
    check: (_p, r) =>
      r.bypassFractionPct < 15 &&
      r.junctionTempC < 68 &&
      r.current12VA < 0.3,
  },
];
