import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Volume2,
  Zap,
} from 'lucide-react';
import { getThinAirfoilPoints } from '../core/fanPhysics';
import {
  CoupledThermalResult,
  ReferenceSnapshot,
  SlimCoolerParams,
  StudioTab,
} from '../core/types';

interface Props {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  refA: ReferenceSnapshot | null;
  isWidescreen: boolean;
  onToggleWidescreen: () => void;
}

function DeltaPill({
  curr,
  refVal,
  unit,
  lowerIsBetter,
  decimals = 1,
}: {
  curr: number;
  refVal?: number;
  unit: string;
  lowerIsBetter: boolean;
  decimals?: number;
}) {
  if (refVal === undefined) return null;
  const diff = curr - refVal;
  if (Math.abs(diff) < Math.pow(10, -decimals) * 0.5) {
    return (
      <span className="ml-1 rounded bg-slate-700 px-1 py-0.5 text-[8.5px] font-semibold text-slate-300">
        0{unit}
      </span>
    );
  }
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? '+' : '';
  return (
    <span
      className={`ml-1 rounded px-1 py-0.5 text-[8.5px] font-bold ${
        good ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/25 text-red-300'
      }`}
    >
      {sign}
      {diff.toFixed(decimals)}
      {unit}
    </span>
  );
}

/**
 * Graf 1: Lengkung P-Q Bersepadu + Hover Crosshair + Tindanan Kunci (A)
 */
function PqChartSvg({
  result,
  refA,
  heightClass = 'h-32',
}: {
  result: CoupledThermalResult;
  refA: ReferenceSnapshot | null;
  heightClass?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 280;
  const H = 136;
  const pL = 34;
  const pR = 12;
  const pT = 12;
  const pB = 22;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const maxCFM = Math.max(
    6,
    result.fan.freeDeliveryCFM * 1.08,
    refA ? refA.result.fan.freeDeliveryCFM * 1.08 : 0
  );
  const maxP = Math.max(
    12,
    result.fan.maxStaticPressurePa * 1.15,
    refA ? refA.result.fan.maxStaticPressurePa * 1.15 : 0
  );

  const toX = (c: number) => pL + (Math.min(c, maxCFM) / maxCFM) * pw;
  const toY = (p: number) => pT + ph - (Math.min(p, maxP) / maxP) * ph;

  const fanPath = result.pqCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.fanPressurePa).toFixed(1)}`)
    .join(' ');
  const sysPath = result.pqCurve
    .filter((pt) => pt.sysPressurePa <= maxP * 1.06)
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.sysPressurePa).toFixed(1)}`)
    .join(' ');

  const refFanPath = refA
    ? refA.result.pqCurve
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.fanPressurePa).toFixed(1)}`)
        .join(' ')
    : '';
  const refSysPath = refA
    ? refA.result.pqCurve
        .filter((pt) => pt.sysPressurePa <= maxP * 1.06)
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.sysPressurePa).toFixed(1)}`)
        .join(' ')
    : '';

  const hoverPt = hoverIdx !== null ? result.pqCurve[hoverIdx] : null;

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
      <div className="mb-1 flex items-center justify-between gap-1">
        <span className="text-[11px] font-bold text-slate-800">Lengkung P-Q (BEM + Emparan)</span>
        <span className="text-[10px] font-semibold text-blue-600">
          {hoverPt
            ? `${hoverPt.cfm.toFixed(1)} CFM · Kipas ${hoverPt.fanPressurePa.toFixed(1)} Pa`
            : `${result.opFlowCFM.toFixed(1)} CFM @ ${result.opStaticPressurePa.toFixed(1)} Pa`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`w-full ${heightClass}`}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const frac = Math.max(0, Math.min(1, (relX - pL) / pw));
          const idx = Math.round(frac * (result.pqCurve.length - 1));
          setHoverIdx(idx);
        }}
      >
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const y = pT + ph * (1 - f);
          return (
            <g key={f}>
              <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#e2e8f0" strokeDasharray="2 2" />
              <text x={pL - 4} y={y + 3} textAnchor="end" className="fill-slate-400 text-[8px]">
                {(maxP * f).toFixed(0)}
              </text>
            </g>
          );
        })}

        <line x1={pL} y1={pT} x2={pL} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />
        <line x1={pL} y1={pT + ph} x2={W - pR} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />

        {refA && (
          <>
            <path d={refFanPath} fill="none" stroke="#9333ea" strokeWidth="1.6" strokeDasharray="5 3" opacity="0.7" />
            <path d={refSysPath} fill="none" stroke="#a855f7" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.55" />
            <circle
              cx={toX(refA.result.opFlowCFM)}
              cy={toY(refA.result.opStaticPressurePa)}
              r="3.6"
              fill="#9333ea"
              stroke="#ffffff"
              strokeWidth="1.2"
            />
          </>
        )}

        <path d={fanPath} fill="none" stroke="#2563eb" strokeWidth="2.2" />
        <path d={sysPath} fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="4 2" />

        {hoverPt && (
          <>
            <line
              x1={toX(hoverPt.cfm)}
              y1={pT}
              x2={toX(hoverPt.cfm)}
              y2={pT + ph}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle cx={toX(hoverPt.cfm)} cy={toY(hoverPt.fanPressurePa)} r="3.2" fill="#2563eb" />
          </>
        )}

        <circle
          cx={toX(result.opFlowCFM)}
          cy={toY(result.opStaticPressurePa)}
          r="4.5"
          fill="#2563eb"
          stroke="#ffffff"
          strokeWidth="1.6"
        />

        <text x={W / 2 + 10} y={H - 4} textAnchor="middle" className="fill-slate-500 text-[8.5px]">
          Aliran Udara (CFM)
        </text>
        <text
          x={9}
          y={H / 2 - 4}
          textAnchor="middle"
          transform={`rotate(-90 9 ${H / 2 - 4})`}
          className="fill-slate-500 text-[8.5px]"
        >
          Tekanan (Pa)
        </text>
      </svg>

      <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-[9.5px] text-slate-600">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-blue-600" /> Kipas (Shutoff {result.fan.shutoffPressurePa.toFixed(0)} Pa)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-amber-500" /> Sirip
        </span>
        {refA && (
          <span className="flex items-center gap-1 text-purple-700 font-semibold">
            <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-purple-600" /> Rujukan (A)
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Graf 2: Sapuan Bilangan Sirip (Lengkung-U Tj & Bypass vs N)
 */
function FinSweepChartSvg({
  params,
  result,
  refA,
  heightClass = 'h-28',
}: {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  refA: ReferenceSnapshot | null;
  heightClass?: string;
}) {
  const W = 280;
  const H = 124;
  const pL = 34;
  const pR = 26;
  const pT = 12;
  const pB = 22;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const pts = result.finSweep;
  const minN = pts[0]?.finCount ?? 10;
  const maxN = pts[pts.length - 1]?.finCount ?? 66;
  const minT = Math.min(...pts.map((p) => p.tjC), params.ambientTempC + 10) - 4;
  const maxT = Math.max(...pts.map((p) => p.tjC), params.tMaxJunctionC + 5) + 4;

  const toX = (n: number) => pL + ((n - minN) / Math.max(1, maxN - minN)) * pw;
  const toYT = (t: number) => pT + ph - ((t - minT) / Math.max(10, maxT - minT)) * ph;
  const toYB = (b: number) => pT + ph - (Math.min(100, b) / 100) * ph;

  const tjPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.finCount).toFixed(1)} ${toYT(p.tjC).toFixed(1)}`)
    .join(' ');
  const bypPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.finCount).toFixed(1)} ${toYB(p.bypassPct).toFixed(1)}`)
    .join(' ');

  const refPath = refA
    ? refA.result.finSweep
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.finCount).toFixed(1)} ${toYT(p.tjC).toFixed(1)}`)
        .join(' ')
    : '';

  const curX = toX(Math.max(minN, Math.min(maxN, params.finCount)));
  const curY = toYT(result.junctionTempC);

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-800">
          Pengoptimuman Bilangan Sirip (Lengkung-U)
        </span>
        <span className="text-[9.5px] font-semibold text-amber-700">
          Bypass {result.bypassFractionPct.toFixed(0)}%
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${heightClass}`}>
        <line x1={pL} y1={pT} x2={pL} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />
        <line x1={pL} y1={pT + ph} x2={W - pR} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />

        <line
          x1={pL}
          y1={toYT(params.tMaxJunctionC)}
          x2={W - pR}
          y2={toYT(params.tMaxJunctionC)}
          stroke="#ef4444"
          strokeWidth="1"
          strokeDasharray="3 2"
          opacity="0.65"
        />
        <text x={pL - 3} y={toYT(params.tMaxJunctionC) + 3} textAnchor="end" className="fill-red-500 text-[7.5px]">
          {params.tMaxJunctionC}°
        </text>

        {refA && (
          <path d={refPath} fill="none" stroke="#9333ea" strokeWidth="1.5" strokeDasharray="4 3" opacity="0.7" />
        )}

        <path d={bypPath} fill="none" stroke="#f59e0b" strokeWidth="1.4" strokeDasharray="3 2" />
        <path d={tjPath} fill="none" stroke="#2563eb" strokeWidth="2.2" />

        <circle cx={curX} cy={curY} r="4.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />

        <text x={W / 2} y={H - 4} textAnchor="middle" className="fill-slate-500 text-[8.5px]">
          Bilangan Sirip (N: {minN} → {maxN})
        </text>
        <text x={9} y={H / 2 - 4} textAnchor="middle" transform={`rotate(-90 9 ${H / 2 - 4})`} className="fill-blue-700 text-[8px]">
          Tj (°C)
        </text>
        <text x={W - 6} y={H / 2 - 4} textAnchor="middle" transform={`rotate(90 ${W - 6} ${H / 2 - 4})`} className="fill-amber-600 text-[7.5px]">
          Bypass %
        </text>
      </svg>

      <div className="mt-0.5 flex items-center justify-center gap-3 text-[9.5px] text-slate-500">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-blue-600" /> Suhu Tj
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-amber-500" /> Pintas Atas (%)
        </span>
      </div>
    </div>
  );
}

/**
 * Graf 3: Sapuan RPM (Tj & Bunyi dBA vs RPM Operasi — Bilah Tetap)
 */
function RpmSweepChartSvg({
  params,
  result,
  heightClass = 'h-28',
}: {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  heightClass?: string;
}) {
  const W = 280;
  const H = 124;
  const pL = 34;
  const pR = 28;
  const pT = 12;
  const pB = 22;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const pts = result.rpmSweep;
  const minR = pts[0]?.rpm ?? 800;
  const maxR = pts[pts.length - 1]?.rpm ?? 6200;
  const minT = Math.min(...pts.map((p) => p.tjC), params.ambientTempC + 10) - 4;
  const maxT = Math.max(...pts.map((p) => p.tjC), params.tMaxJunctionC + 4) + 4;

  const toX = (r: number) => pL + ((Math.max(minR, Math.min(maxR, r)) - minR) / (maxR - minR)) * pw;
  const toYT = (t: number) => pT + ph - ((t - minT) / Math.max(10, maxT - minT)) * ph;
  const toYD = (d: number) => pT + ph - ((Math.max(15, Math.min(65, d)) - 15) / 50) * ph;

  const tjPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.rpm).toFixed(1)} ${toYT(p.tjC).toFixed(1)}`)
    .join(' ');
  const dbaPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.rpm).toFixed(1)} ${toYD(p.dba).toFixed(1)}`)
    .join(' ');

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-800">Sapuan RPM: Suhu Tj vs Bunyi</span>
        <span className="text-[9.5px] font-semibold text-slate-600">
          {params.rpm} RPM · ~{result.noiseDbA.toFixed(0)} dBA
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${heightClass}`}>
        <line x1={pL} y1={pT} x2={pL} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />
        <line x1={pL} y1={pT + ph} x2={W - pR} y2={pT + ph} stroke="#94a3b8" strokeWidth="1" />

        <path d={dbaPath} fill="none" stroke="#10b981" strokeWidth="1.6" strokeDasharray="4 2" />
        <path d={tjPath} fill="none" stroke="#2563eb" strokeWidth="2.2" />

        <circle cx={toX(params.rpm)} cy={toYT(result.junctionTempC)} r="4.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
        <circle cx={toX(params.rpm)} cy={toYD(result.noiseDbA)} r="3.4" fill="#10b981" stroke="#ffffff" strokeWidth="1.2" />

        <text x={W / 2} y={H - 4} textAnchor="middle" className="fill-slate-500 text-[8.5px]">
          Kelajuan Operasi ({minR} → {maxR} RPM)
        </text>
        <text x={9} y={H / 2 - 4} textAnchor="middle" transform={`rotate(-90 9 ${H / 2 - 4})`} className="fill-blue-700 text-[8px]">
          Tj (°C)
        </text>
        <text x={W - 6} y={H / 2 - 4} textAnchor="middle" transform={`rotate(90 ${W - 6} ${H / 2 - 4})`} className="fill-emerald-700 text-[7.5px]">
          dBA
        </text>
      </svg>

      <div className="mt-0.5 flex items-center justify-center gap-3 text-[9.5px] text-slate-500">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-blue-600" /> Suhu Tj (°C)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-emerald-500" /> Bunyi (dBA)
        </span>
      </div>
    </div>
  );
}

/**
 * Pecahan Rintangan Terma + Ringkasan Perolakan Dua-Zon (h_channel vs h_impingement)
 */
function ThermalBreakdownCard({ result }: { result: CoupledThermalResult }) {
  const bd = result.breakdown;
  const pct = (v: number) => (v / Math.max(1e-4, bd.rTotal)) * 100;

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="font-bold text-slate-800">Pecahan Rintangan Terma</span>
        <span className="font-semibold text-slate-600">
          R_tot = {bd.rTotal.toFixed(3)} °C/W
        </span>
      </div>

      <div className="flex h-3.5 w-full overflow-hidden rounded-full border border-slate-200 bg-white">
        <div style={{ width: `${pct(bd.rTim)}%` }} className="bg-slate-500" title="R_TIM" />
        <div style={{ width: `${pct(bd.rSpread)}%` }} className="bg-red-500" title="R_spread (Lee-Song-Au)" />
        <div style={{ width: `${pct(bd.rBase1D)}%` }} className="bg-amber-400" title="R_base (1D)" />
        <div style={{ width: `${pct(bd.rConvCal)}%` }} className="bg-blue-600" title="R_conv+cal (Dua-Zon ε-NTU)" />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-600">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-blue-600" /> Perolakan+Kalorik
          </span>
          <span className="font-semibold text-slate-900">{bd.rConvCal.toFixed(3)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-red-500" /> Penyebaran
          </span>
          <span className="font-semibold text-slate-900">{bd.rSpread.toFixed(3)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-slate-500" /> Sentuhan TIM
          </span>
          <span className="font-semibold text-slate-900">{bd.rTim.toFixed(3)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-amber-400" /> Konduksi Tapak
          </span>
          <span className="font-semibold text-slate-900">{bd.rBase1D.toFixed(3)}</span>
        </div>
      </div>

      {/* Ringkasan Model Perolakan Dua-Zon */}
      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-200/70 pt-2 text-[9.5px]">
        <div className="rounded-lg bg-white px-2 py-1 border border-slate-100">
          <div className="text-slate-400">h_channel (Sirip)</div>
          <div className="font-bold text-slate-800">
            {result.convectionHEff.toFixed(0)} W/m²K · η {result.finEfficiencyPct.toFixed(0)}%
          </div>
        </div>
        <div className="rounded-lg bg-white px-2 py-1 border border-slate-100">
          <div className="text-slate-400">h_imp (Poket Anulus)</div>
          <div className="font-bold text-blue-700">
            {result.convectionHImpingement.toFixed(0)} W/m²K ({result.impingementHeatSharePct.toFixed(1)}% UA)
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Panel Aerodinamik: Keratan Aerofoil 2D + Segi Tiga Halaju + Taburan Alpha + Info RSI
 */
function AeroDetailCard({
  params,
  result,
  stationIdx,
  onSelectStation,
}: {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
  stationIdx: number;
  onSelectStation: (idx: number) => void;
}) {
  const station = result.fan.stations[stationIdx] || result.fan.stations[0];
  const camberAtSt =
    params.camberRootPct + (params.camberTipPct - params.camberRootPct) * station.rFraction;
  const thickAtSt =
    params.thickRootPct + (params.thickTipPct - params.thickRootPct) * station.rFraction;
  const airfoilPts = getThinAirfoilPoints(camberAtSt, thickAtSt, 24);
  const svgAirfoil = airfoilPts
    .map((p) => `${(22 + p.x * 215).toFixed(1)},${(54 - p.y * 215).toFixed(1)}`)
    .join(' ');

  const maxU = Math.max(station.uSpeed, 12);
  const scale = 115 / maxU;
  const uLen = Math.min(126, Math.max(46, station.uSpeed * scale));
  const vzLen = Math.min(58, Math.max(18, station.vzSpeed * scale * 1.5));
  const x0 = 50;
  const y0 = 84;
  const xU = x0 + uLen;
  const yVz = y0 - vzLen;

  return (
    <div className="space-y-2.5">
      <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
        <div className="mb-1 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[11px] font-bold text-slate-900">Keratan Aerofoil &amp; Halaju</h3>
            <p className="text-[9.5px] text-slate-500">
              r={station.rMm.toFixed(1)}mm · Kord={station.chordMm.toFixed(1)}mm · Λ={station.sweepDeg.toFixed(0)}° · σ={station.solidity.toFixed(2)}
            </p>
          </div>
          <select
            value={stationIdx}
            onChange={(e) => onSelectStation(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 outline-none focus:border-blue-500"
          >
            {result.fan.stations.map((s, idx) => (
              <option key={s.index} value={idx}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <svg viewBox="0 0 260 76" className="h-16 w-full">
          <line x1="14" y1="50" x2="246" y2="50" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3 3" />
          <polygon points={svgAirfoil} fill="rgba(56, 189, 248, 0.22)" stroke="#0284c7" strokeWidth="1.8" />
        </svg>

        <div className="flex justify-between px-1 text-[9.5px] text-slate-500">
          <span>Camber: {camberAtSt.toFixed(1)}%</span>
          <span>Tebal: {thickAtSt.toFixed(1)}%</span>
          <span>CL: {station.cl.toFixed(2)}</span>
          <span
            className={
              station.isStalled
                ? 'font-bold text-red-600'
                : station.alphaDeg < 0
                ? 'font-bold text-amber-600'
                : 'text-emerald-600 font-semibold'
            }
          >
            {station.isStalled ? 'STALL' : station.alphaDeg < 0 ? 'Free-Deliv.' : 'Stabil'}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
        <div className="mb-1 flex items-center justify-between text-[10.5px]">
          <span className="font-bold text-slate-800">Segi Tiga Halaju (Operasi)</span>
          <span className="text-slate-500">
            φ={station.phiDeg.toFixed(1)}° | β={station.twistDeg.toFixed(1)}°
          </span>
        </div>
        <svg viewBox="0 0 240 100" className="h-20 w-full">
          <line x1={x0} y1={y0} x2={xU} y2={y0} stroke="#2563eb" strokeWidth="2.2" />
          <line x1={xU} y1={y0} x2={xU} y2={yVz} stroke="#10b981" strokeWidth="2.2" />
          <line x1={x0} y1={y0} x2={xU} y2={yVz} stroke="#7c3aed" strokeWidth="2.2" />
          <text x={(x0 + xU) / 2} y={y0 + 13} textAnchor="middle" className="fill-blue-700 text-[9px] font-semibold">
            U = {station.uSpeed.toFixed(1)} m/s
          </text>
          <text x={xU + 4} y={(y0 + yVz) / 2 + 3} className="fill-emerald-700 text-[9px] font-semibold">
            Vz = {station.vzSpeed.toFixed(1)}
          </text>
          <text x={(x0 + xU) / 2 - 12} y={(y0 + yVz) / 2 - 5} textAnchor="end" className="fill-violet-700 text-[9px] font-semibold">
            W = {station.wSpeed.toFixed(1)}
          </text>
        </svg>
      </div>

      <div className="rounded-xl border border-slate-100 bg-slate-50/75 p-2.5">
        <div className="mb-1 flex items-center justify-between text-[10px]">
          <span className="font-bold text-slate-800">Taburan Sudut Serangan (α) Sepanjang Span</span>
          <span className="font-semibold text-red-500">Had Stall ~{station.stallAngleDeg.toFixed(1)}°</span>
        </div>
        <div className="space-y-1">
          {result.fan.stations.map((s) => {
            const pct = Math.min(100, Math.max(4, (Math.max(0, s.alphaDeg) / 18) * 100));
            return (
              <div key={s.index} className="flex items-center gap-2 text-[9.5px]">
                <span className="w-12 shrink-0 text-slate-500">
                  {s.index === 0 ? 'Root' : s.index === 6 ? 'Tip' : `${Math.round(s.rFraction * 100)}%`}
                </span>
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      s.isStalled ? 'bg-red-500' : s.alphaDeg < 0 ? 'bg-amber-400' : 'bg-blue-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                  <div className="absolute bottom-0 top-0 w-0.5 bg-red-600/80" style={{ left: `${Math.min(96, (s.stallAngleDeg / 18) * 100).toFixed(1)}%` }} />
                </div>
                <span
                  className={`w-9 text-right font-semibold ${
                    s.isStalled ? 'text-red-600' : s.alphaDeg < 0 ? 'text-amber-600' : 'text-slate-700'
                  }`}
                >
                  {s.alphaDeg.toFixed(1)}°
                </span>
              </div>
            );
          })}
        </div>

        {/* Ringkasan Akustik RSI & Teduhan Hab */}
        <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-[9.5px] text-slate-600">
          <span>
            RSI: <strong>BPF {Math.round(result.bladePassingFreqHz)}Hz</strong> · GCD={result.rsiGcd} (+{result.rsiPenaltyDbA.toFixed(1)}dBA)
          </span>
          <span>Λ_tip: <strong>{result.fan.tipSweepDeg.toFixed(0)}°</strong> · σ={result.fan.midSolidity.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Jadual Perbandingan A vs B (untuk Tab 4 Uji & Banding)
 */
function CompareTableCard({
  result,
  refA,
}: {
  result: CoupledThermalResult;
  refA: ReferenceSnapshot | null;
}) {
  if (!refA) {
    return (
      <div className="rounded-xl border border-dashed border-purple-200 bg-purple-50/40 p-3 text-center text-[11px] text-purple-800">
        Klik butang <strong>Kunci (A)</strong> di bar atas atau panel kiri untuk membandingkan jadual KPI A vs B secara sebelah-menyebelah.
      </div>
    );
  }

  const a = refA.result;
  const rows: {
    label: string;
    valA: string;
    valB: string;
    diff: number;
    unit: string;
    lowerBetter: boolean;
    dec: number;
  }[] = [
    {
      label: 'Suhu Simpang (Tj)',
      valA: `${a.junctionTempC.toFixed(1)}°C`,
      valB: `${result.junctionTempC.toFixed(1)}°C`,
      diff: result.junctionTempC - a.junctionTempC,
      unit: '°C',
      lowerBetter: true,
      dec: 1,
    },
    {
      label: 'Rintangan (R_hs)',
      valA: `${a.thermalResistance.toFixed(3)}`,
      valB: `${result.thermalResistance.toFixed(3)}`,
      diff: result.thermalResistance - a.thermalResistance,
      unit: '',
      lowerBetter: true,
      dec: 3,
    },
    {
      label: 'Aliran Operasi',
      valA: `${a.opFlowCFM.toFixed(1)} CFM`,
      valB: `${result.opFlowCFM.toFixed(1)} CFM`,
      diff: result.opFlowCFM - a.opFlowCFM,
      unit: '',
      lowerBetter: false,
      dec: 1,
    },
    {
      label: 'Aliran Pintas',
      valA: `${a.bypassFractionPct.toFixed(0)}%`,
      valB: `${result.bypassFractionPct.toFixed(0)}%`,
      diff: result.bypassFractionPct - a.bypassFractionPct,
      unit: '%',
      lowerBetter: true,
      dec: 0,
    },
    {
      label: 'Akustik (dBA)',
      valA: `${a.noiseDbA.toFixed(1)}`,
      valB: `${result.noiseDbA.toFixed(1)}`,
      diff: result.noiseDbA - a.noiseDbA,
      unit: '',
      lowerBetter: true,
      dec: 1,
    },
    {
      label: 'Jisim Logam',
      valA: `${a.massGrams.toFixed(0)} g`,
      valB: `${result.massGrams.toFixed(0)} g`,
      diff: result.massGrams - a.massGrams,
      unit: 'g',
      lowerBetter: true,
      dec: 0,
    },
  ];

  return (
    <div className="rounded-xl border border-purple-200/80 bg-white p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
        <span className="font-bold text-purple-900">Jadual Perbandingan A vs B</span>
        <span className="text-[9.5px] text-slate-500">Hijau = Lebih Baik</span>
      </div>
      <table className="w-full text-[10px]">
        <thead>
          <tr className="border-b border-slate-100 text-slate-500">
            <th className="py-1 text-left font-semibold">Metrik</th>
            <th className="py-1 text-right font-semibold text-purple-700">A</th>
            <th className="py-1 text-right font-semibold text-blue-700">B</th>
            <th className="py-1 text-right font-semibold">Δ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const good = r.lowerBetter ? r.diff < 0 : r.diff > 0;
            const neutral = Math.abs(r.diff) < Math.pow(10, -r.dec) * 0.5;
            return (
              <tr key={r.label} className="border-b border-slate-50">
                <td className="py-1 text-slate-700">{r.label}</td>
                <td className="py-1 text-right text-slate-500">{r.valA}</td>
                <td className="py-1 text-right font-bold text-slate-900">{r.valB}</td>
                <td
                  className={`py-1 text-right font-bold ${
                    neutral ? 'text-slate-400' : good ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {neutral ? '0' : `${r.diff > 0 ? '+' : ''}${r.diff.toFixed(r.dec)}${r.unit}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function AnalysisPanel({
  activeTab,
  onSelectTab,
  params,
  result,
  refA,
  isWidescreen,
  onToggleWidescreen,
}: Props) {
  const [stationIdx, setStationIdx] = useState<number>(3);
  const refR = refA?.result;
  const isHeaderOverload = result.current12VA > 1.0;

  if (isWidescreen) {
    return (
      <section className="pointer-events-auto fixed bottom-4 left-[360px] right-4 top-4 z-40 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/97 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
              Paparan Telemetri Layar Lebar v4.2 (Panel Kiri Aktif — Laras Slider Secara Langsung)
            </p>
            <h2 className="text-sm font-bold text-slate-900">
              {result.configCode}{' '}
              {refA && (
                <span className="ml-2 text-xs font-semibold text-purple-700">
                  vs Rujukan A ({refA.result.configCode})
                </span>
              )}
            </h2>
          </div>
          <button
            onClick={onToggleWidescreen}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            Tutup Layar Lebar (Esc)
          </button>
        </div>

        <div className="cad-scroll flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-4 gap-3 rounded-2xl bg-slate-900 p-3.5 text-white">
            <div>
              <div className="text-[10px] text-slate-400">Suhu Simpang (Tj)</div>
              <div className="flex items-baseline text-lg font-bold">
                <span
                  className={
                    result.thermalStatus === 'critical'
                      ? 'text-red-400'
                      : result.thermalStatus === 'warning'
                      ? 'text-amber-300'
                      : 'text-white'
                  }
                >
                  {result.junctionTempC.toFixed(1)}°C
                </span>
                <DeltaPill curr={result.junctionTempC} refVal={refR?.junctionTempC} unit="°C" lowerIsBetter />
              </div>
              <div className="text-[10px] text-slate-400">
                R_hs {result.thermalResistance.toFixed(3)} · Tout Celah {result.airChannelOutletTempC.toFixed(1)}° / Pukal {result.airOutletTempC.toFixed(1)}°
              </div>
            </div>

            <div>
              <div className="text-[10px] text-slate-400">Titik Operasi P-Q</div>
              <div className="flex items-baseline text-lg font-bold">
                <span>{result.opFlowCFM.toFixed(1)} CFM</span>
                <DeltaPill curr={result.opFlowCFM} refVal={refR?.opFlowCFM} unit="" lowerIsBetter={false} />
              </div>
              <div className="text-[10px] text-slate-400">
                ΔP {result.opStaticPressurePa.toFixed(1)} Pa · Bypass {result.bypassFractionPct.toFixed(0)}%
              </div>
            </div>

            <div>
              <div className="text-[10px] text-slate-400">Kuasa 12V &amp; Akustik RSI</div>
              <div className="flex items-baseline text-lg font-bold">
                <span className={isHeaderOverload ? 'text-red-400' : 'text-white'}>
                  {result.electricalPowerW.toFixed(2)} W
                </span>
                <DeltaPill curr={result.noiseDbA} refVal={refR?.noiseDbA} unit="dB" lowerIsBetter />
              </div>
              <div className="text-[10px] text-slate-400">
                {result.current12VA.toFixed(2)}A · ~{result.noiseDbA.toFixed(0)} dBA (GCD={result.rsiGcd}, BPF {Math.round(result.bladePassingFreqHz)}Hz)
              </div>
            </div>

            <div>
              <div className="text-[10px] text-slate-400">Dua-Zon &amp; Jisim</div>
              <div className="flex items-baseline text-lg font-bold">
                <span>{result.massGrams.toFixed(0)} g</span>
                <DeltaPill curr={result.massGrams} refVal={refR?.massGrams} unit="g" lowerIsBetter decimals={0} />
              </div>
              <div className="text-[10px] text-slate-400">
                h_ch {result.convectionHEff.toFixed(0)} / h_imp {result.convectionHImpingement.toFixed(0)} W/m²K ({result.impingementHeatSharePct.toFixed(1)}% UA)
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
            <strong>Naratif Sebab-Akibat:</strong> {result.narrativeText}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <PqChartSvg result={result} refA={refA} heightClass="h-44" />
            <FinSweepChartSvg params={params} result={result} refA={refA} heightClass="h-44" />
            <RpmSweepChartSvg params={params} result={result} heightClass="h-40" />
            <div className="space-y-3">
              <ThermalBreakdownCard result={result} />
              <CompareTableCard result={result} refA={refA} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <aside className="pointer-events-auto flex max-h-[calc(100vh-2rem)] w-[320px] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/92 p-3 shadow-lg backdrop-blur-md cad-scroll">
      {/* Kad Metrik Gelap (bg-slate-900) */}
      <div className="rounded-xl bg-slate-900 p-3 text-white shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Telemetri Langsung · v4.2
          </span>
          <button
            onClick={onToggleWidescreen}
            title="Besarkan Graf ke Mod Layar Lebar"
            className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-blue-300 transition hover:bg-slate-700 hover:text-white"
          >
            <Maximize2 className="h-3 w-3" />
            Besarkan
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onSelectTab('heatsink')}
            className="rounded-lg bg-slate-800/85 p-2 text-left transition hover:bg-slate-800"
          >
            <div className="text-[9.5px] text-slate-400">Suhu Simpang (Tj)</div>
            <div className="flex items-baseline">
              <span
                className={`text-base font-bold ${
                  result.thermalStatus === 'critical'
                    ? 'text-red-400'
                    : result.thermalStatus === 'warning'
                    ? 'text-amber-300'
                    : 'text-white'
                }`}
              >
                {result.junctionTempC.toFixed(1)}°C
              </span>
              <DeltaPill curr={result.junctionTempC} refVal={refR?.junctionTempC} unit="°" lowerIsBetter />
            </div>
            <div className="text-[9px] text-slate-400">
              R_hs {result.thermalResistance.toFixed(2)} °C/W · {result.massGrams.toFixed(0)}g
            </div>
          </button>

          <button
            onClick={() => onSelectTab('thermal')}
            className="rounded-lg bg-slate-800/85 p-2 text-left transition hover:bg-slate-800"
          >
            <div className="text-[9.5px] text-slate-400">Titik Operasi P-Q</div>
            <div className="flex items-baseline">
              <span className="text-base font-bold text-sky-300">
                {result.opFlowCFM.toFixed(1)}
              </span>
              <span className="ml-0.5 text-[9.5px] text-slate-400">CFM</span>
              <DeltaPill curr={result.opFlowCFM} refVal={refR?.opFlowCFM} unit="" lowerIsBetter={false} />
            </div>
            <div className="text-[9px] text-slate-400">
              {result.opStaticPressurePa.toFixed(1)} Pa · Bypass {result.bypassFractionPct.toFixed(0)}%
            </div>
          </button>

          <button
            onClick={() => onSelectTab('fan')}
            className="rounded-lg bg-slate-800/85 p-2 text-left transition hover:bg-slate-800"
          >
            <div className="flex items-center justify-between text-[9.5px] text-slate-400">
              <span className="flex items-center gap-0.5">
                <Zap className="h-2.5 w-2.5 text-amber-400" /> 12V
              </span>
              <span className="flex items-center gap-0.5">
                <Volume2 className="h-2.5 w-2.5 text-slate-400" /> RSI
              </span>
            </div>
            <div className="mt-0.5 text-xs font-bold">
              <span className={isHeaderOverload ? 'text-red-400' : 'text-white'}>
                {result.electricalPowerW.toFixed(2)}W ({result.current12VA.toFixed(2)}A)
              </span>
            </div>
            <div className="text-[9px] text-slate-400">
              ~{result.noiseDbA.toFixed(0)} dBA · GCD={result.rsiGcd}
            </div>
          </button>

          <button
            onClick={() => onSelectTab('thermal')}
            className="rounded-lg bg-slate-800/85 p-2 text-left transition hover:bg-slate-800"
          >
            <div className="text-[9.5px] text-slate-400">Tout Celah / Pukal</div>
            <div className="mt-0.5 text-xs font-bold text-white">
              {result.airChannelOutletTempC.toFixed(1)}° / {result.airOutletTempC.toFixed(1)}°C
            </div>
            <div className="text-[9px] text-slate-400">
              Vch {result.opChannelVelocityMs.toFixed(1)} m/s · {result.flowRegime}
            </div>
          </button>
        </div>
      </div>

      {/* Kotak Naratif Sebab-Akibat Dinamik */}
      <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-[10.5px] leading-snug text-blue-950">
        {result.narrativeText}
      </div>

      {/* Pemetaan 1-ke-1 Graf Mengikut Tab Kiri Semasa */}
      {activeTab === 'heatsink' && (
        <>
          <ThermalBreakdownCard result={result} />
          <FinSweepChartSvg params={params} result={result} refA={refA} />
          <div className="flex items-center justify-between rounded-lg bg-slate-100/90 px-2.5 py-1.5 text-[10px] text-slate-600">
            <span>DFM: <strong className="text-slate-800">{result.dfmMethod}</strong></span>
            <span>Luas: <strong className="text-slate-800">{result.surfaceAreaCm2.toFixed(0)} cm²</strong></span>
          </div>
        </>
      )}

      {activeTab === 'fan' && (
        <AeroDetailCard
          params={params}
          result={result}
          stationIdx={stationIdx}
          onSelectStation={setStationIdx}
        />
      )}

      {activeTab === 'thermal' && (
        <>
          <PqChartSvg result={result} refA={refA} />
          <RpmSweepChartSvg params={params} result={result} />
        </>
      )}

      {activeTab === 'compare' && (
        <>
          <CompareTableCard result={result} refA={refA} />
          <PqChartSvg result={result} refA={refA} heightClass="h-28" />
        </>
      )}

      {/* Lencana Diagnostik Ringkas */}
      <div
        className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-[10.5px] font-medium ${
          result.globalStatus === 'optimum'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : result.globalStatus === 'warning'
            ? 'border-amber-200 bg-amber-50 text-amber-800'
            : 'border-red-200 bg-red-50 text-red-800'
        }`}
      >
        {result.globalStatus === 'optimum' ? (
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        ) : (
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        )}
        <span>
          {activeTab === 'fan' ? result.aeroMessage : result.thermalMessage}
        </span>
      </div>
    </aside>
  );
}
