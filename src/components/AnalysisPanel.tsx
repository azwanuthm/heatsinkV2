import { useState } from 'react';
import { getThinAirfoilPoints } from '../core/fanPhysics';
import { CoupledThermalResult, SlimCoolerParams } from '../core/types';
import { AlertTriangle, CheckCircle2, Flame, Wind, Zap, Volume2 } from 'lucide-react';

interface Props {
  params: SlimCoolerParams;
  result: CoupledThermalResult;
}

export default function AnalysisPanel({ params, result }: Props) {
  const [activeTab, setActiveTab] = useState<'thermal' | 'aero'>('thermal');
  const [stationIdx, setStationIdx] = useState<number>(3);

  const station = result.fan.stations[stationIdx] || result.fan.stations[0];
  const camberAtSt =
    params.camberRootPct + (params.camberTipPct - params.camberRootPct) * station.rFraction;
  const thickAtSt =
    params.thickRootPct + (params.thickTipPct - params.thickRootPct) * station.rFraction;
  const airfoilPts = getThinAirfoilPoints(camberAtSt, thickAtSt, 24);
  const svgAirfoil = airfoilPts
    .map((p) => `${(22 + p.x * 215).toFixed(1)},${(54 - p.y * 215).toFixed(1)}`)
    .join(' ');

  // Skala Segi Tiga Halaju (pada titik operasi sebenar)
  const maxU = Math.max(station.uSpeed, 12);
  const scale = 118 / maxU;
  const uLen = Math.min(128, Math.max(46, station.uSpeed * scale));
  const vzLen = Math.min(62, Math.max(18, station.vzSpeed * scale * 1.5));
  const x0 = 50;
  const y0 = 86;
  const xU = x0 + uLen;
  const yVz = y0 - vzLen;

  // Skala Graf P-Q Bersepadu
  const pqW = 248;
  const pqH = 122;
  const padL = 32;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = pqW - padL - padR;
  const plotH = pqH - padT - padB;

  const maxCFM = Math.max(5, result.fan.freeDeliveryCFM * 1.08);
  const maxP = Math.max(10, result.fan.maxStaticPressurePa * 1.15);

  const toX = (cfm: number) => padL + (Math.min(cfm, maxCFM) / maxCFM) * plotW;
  const toY = (pa: number) => padT + plotH - (Math.min(pa, maxP) / maxP) * plotH;

  const fanPath = result.pqCurve
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.fanPressurePa).toFixed(1)}`
    )
    .join(' ');

  const sysPath = result.pqCurve
    .filter((pt) => pt.sysPressurePa <= maxP * 1.08)
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.sysPressurePa).toFixed(1)}`
    )
    .join(' ');

  const opX = toX(result.opFlowCFM);
  const opY = toY(result.opStaticPressurePa);

  const isHeaderOverload = result.current12VA > 1.0;

  return (
    <aside className="pointer-events-auto flex max-h-[calc(100vh-2rem)] w-[312px] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/92 p-3.5 shadow-lg backdrop-blur-md cad-scroll">
      {/* Tab Pemilih */}
      <div className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        <button
          onClick={() => setActiveTab('thermal')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${
            activeTab === 'thermal'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          Termal & P-Q
        </button>
        <button
          onClick={() => setActiveTab('aero')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${
            activeTab === 'aero'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Wind className="h-3.5 w-3.5" />
          Aerodinamik
        </button>
      </div>

      {activeTab === 'thermal' ? (
        <div className="space-y-2.5">
          {/* Graf Lengkung P-Q Kipas vs Rintangan Sirip */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
            <div className="mb-1 flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-slate-800">
                Titik Operasi P-Q (BEM)
              </span>
              <span className="text-[10px] font-semibold text-blue-600">
                {result.opFlowCFM.toFixed(1)} CFM @ {result.opStaticPressurePa.toFixed(1)} Pa
              </span>
            </div>

            <svg viewBox={`0 0 ${pqW} ${pqH}`} className="h-28 w-full">
              {[0.25, 0.5, 0.75, 1].map((f) => {
                const y = padT + plotH * (1 - f);
                return (
                  <g key={f}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={pqW - padR}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray="2 2"
                    />
                    <text
                      x={padL - 4}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[8px]"
                    >
                      {(maxP * f).toFixed(0)}
                    </text>
                  </g>
                );
              })}

              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#94a3b8" strokeWidth="1" />
              <line
                x1={padL}
                y1={padT + plotH}
                x2={pqW - padR}
                y2={padT + plotH}
                stroke="#94a3b8"
                strokeWidth="1"
              />

              <path d={fanPath} fill="none" stroke="#2563eb" strokeWidth="2.2" />
              <path d={sysPath} fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="4 2" />

              <line
                x1={opX}
                y1={opY}
                x2={opX}
                y2={padT + plotH}
                stroke="#2563eb"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle cx={opX} cy={opY} r="4.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />

              <text x={pqW / 2 + 10} y={pqH - 4} textAnchor="middle" className="fill-slate-500 text-[8.5px]">
                Kadar Aliran Udara (CFM)
              </text>
              <text
                x={9}
                y={pqH / 2 - 4}
                textAnchor="middle"
                transform={`rotate(-90 9 ${pqH / 2 - 4})`}
                className="fill-slate-500 text-[8.5px]"
              >
                Tekanan (Pa)
              </text>
            </svg>

            <div className="mt-1 flex items-center justify-center gap-4 text-[10px] text-slate-600">
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 bg-blue-600" /> Kipas (P-Q)
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-amber-500" /> Rintangan Sirip
              </span>
            </div>
          </div>

          {/* Kad Metrik Utama (Baris 1: Suhu & Rintangan) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
              <div className="text-[10px] text-slate-500">Suhu Simpang (Tj)</div>
              <div
                className={`text-base font-bold ${
                  result.thermalStatus === 'critical'
                    ? 'text-red-600'
                    : result.thermalStatus === 'warning'
                    ? 'text-amber-600'
                    : 'text-slate-900'
                }`}
              >
                {result.junctionTempC.toFixed(1)} °C
              </div>
              <div className="text-[9.5px] text-slate-500">
                Had {params.tMaxJunctionC}°C ({params.tdpWatts}W)
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
              <div className="text-[10px] text-slate-500">Rintangan Terma (ε-NTU)</div>
              <div className="text-base font-bold text-slate-900">
                {result.thermalResistance.toFixed(2)}
                <span className="ml-0.5 text-[10px] font-medium text-slate-500">°C/W</span>
              </div>
              <div className="text-[9.5px] text-slate-500">
                h = {result.convectionH.toFixed(0)} W/m²K · η {result.finEfficiencyPct.toFixed(0)}%
              </div>
            </div>

            {/* Baris 2: Kuasa & Akustik + Aliran & Udara Keluar */}
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span className="flex items-center gap-1">
                  <Zap className="h-3 w-3 text-amber-500" /> Kuasa 12V
                </span>
                <span className="flex items-center gap-0.5">
                  <Volume2 className="h-3 w-3 text-slate-400" /> Akustik
                </span>
              </div>
              <div
                className={`mt-0.5 text-xs font-bold ${
                  isHeaderOverload ? 'text-red-600' : 'text-slate-800'
                }`}
              >
                {result.electricalPowerW.toFixed(2)} W ({result.current12VA.toFixed(2)} A)
              </div>
              <div className="text-[9.5px] text-slate-500">
                ~{result.noiseDbA.toFixed(0)} dBA · {result.noiseLabel}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="text-[10px] text-slate-500">Udara Keluar & Aliran</div>
              <div className="mt-0.5 text-xs font-bold text-slate-800">
                Tout {result.airOutletTempC.toFixed(1)}°C (+{result.airTempRiseC.toFixed(1)}K)
              </div>
              <div className="text-[9.5px] text-slate-500">
                Vch {result.opChannelVelocityMs.toFixed(1)} m/s · {result.flowRegime} ({Math.round(result.reynoldsNumber)})
              </div>
            </div>

            {/* Baris 3: Geometri & DFM */}
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="text-[10px] text-slate-500">Luas & Jisim</div>
              <div className="text-xs font-bold text-slate-800">
                {result.surfaceAreaCm2.toFixed(0)} cm² · {result.massGrams.toFixed(0)} g
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="text-[10px] text-slate-500">Celah Sirip & AR</div>
              <div className="text-xs font-bold text-slate-800">
                {result.finGapMm.toFixed(2)} mm · AR {result.aspectRatio.toFixed(1)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-100/80 px-2.5 py-1.5 text-[10.5px] text-slate-600">
            <span>Kaedah Pengilangan:</span>
            <span className="font-semibold text-slate-800">{result.dfmMethod}</span>
          </div>

          {/* Lencana Status Termal */}
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-medium ${
              result.thermalStatus === 'optimum'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : result.thermalStatus === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {result.thermalStatus === 'optimum' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{result.thermalMessage}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Kepala Aerodinamik + Pemilih Stesen */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Keratan Aerofoil & Halaju
              </h3>
              <p className="text-[10.5px] text-slate-500">
                Jejari: {station.rMm.toFixed(1)} mm · Kord: {station.chordMm.toFixed(1)} mm
              </p>
            </div>
            <select
              value={stationIdx}
              onChange={(e) => setStationIdx(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              {result.fan.stations.map((s, idx) => (
                <option key={s.index} value={idx}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Profil Aerofoil 2D */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
            <svg viewBox="0 0 260 84" className="h-20 w-full">
              <line
                x1="14"
                y1="54"
                x2="246"
                y2="54"
                stroke="#cbd5e1"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <polygon
                points={svgAirfoil}
                fill="rgba(56, 189, 248, 0.22)"
                stroke="#0284c7"
                strokeWidth="1.8"
              />
            </svg>
            <div className="flex justify-between px-1 text-[10px] text-slate-500">
              <span>Camber: {camberAtSt.toFixed(1)}%</span>
              <span>Tebal: {thickAtSt.toFixed(1)}%</span>
              <span>CL: {station.cl.toFixed(2)}</span>
            </div>
          </div>

          {/* Segi Tiga Halaju (U, Vz, W) pada Titik Operasi Sebenar */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
            <div className="mb-1 flex items-center justify-between text-[10.5px]">
              <span className="font-bold text-slate-800">Segi Tiga Halaju (Operasi)</span>
              <span className="text-slate-500">
                φ={station.phiDeg.toFixed(1)}° | β={station.twistDeg.toFixed(1)}°
              </span>
            </div>

            <svg viewBox="0 0 240 105" className="h-24 w-full">
              <line x1={x0} y1={y0} x2={xU} y2={y0} stroke="#2563eb" strokeWidth="2.2" />
              <line x1={xU} y1={y0} x2={xU} y2={yVz} stroke="#10b981" strokeWidth="2.2" />
              <line x1={x0} y1={y0} x2={xU} y2={yVz} stroke="#7c3aed" strokeWidth="2.2" />

              <text
                x={(x0 + xU) / 2}
                y={y0 + 13}
                textAnchor="middle"
                className="fill-blue-700 text-[9.5px] font-semibold"
              >
                U = {station.uSpeed.toFixed(1)} m/s
              </text>
              <text
                x={xU + 5}
                y={(y0 + yVz) / 2 + 3}
                className="fill-emerald-700 text-[9.5px] font-semibold"
              >
                Vz = {station.vzSpeed.toFixed(1)}
              </text>
              <text
                x={(x0 + xU) / 2 - 14}
                y={(y0 + yVz) / 2 - 6}
                textAnchor="end"
                className="fill-violet-700 text-[9.5px] font-semibold"
              >
                W = {station.wSpeed.toFixed(1)}
              </text>
            </svg>
          </div>

          {/* Ringkasan Halaju Hujung & Kuasa Aci */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="text-[10px] text-slate-500">Halaju Hujung (Utip)</div>
              <div className="text-xs font-bold text-slate-800">
                {result.fan.tipSpeedMs.toFixed(1)} m/s
              </div>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="text-[10px] text-slate-500">Kuasa Aci (Operasi)</div>
              <div className="text-xs font-bold text-slate-800">
                {result.shaftPowerOpW.toFixed(2)} W
              </div>
            </div>
          </div>

          {/* Lencana Status Aerodinamik */}
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-medium ${
              result.aeroStatus === 'stable'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {result.aeroStatus === 'stable' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{result.aeroMessage}</span>
          </div>
        </div>
      )}
    </aside>
  );
}
