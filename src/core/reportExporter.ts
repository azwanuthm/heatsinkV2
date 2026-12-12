import { MATERIALS, TIM_OPTIONS } from '../config/slimPresets';
import { triggerDownload } from './cadExporter';
import { CoupledThermalResult, ReferenceSnapshot, SlimCoolerParams } from './types';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function deltaBadge(
  curr: number,
  refVal: number | undefined,
  unit: string,
  lowerIsBetter: boolean,
  decimals = 1
): string {
  if (refVal === undefined) return '';
  const diff = curr - refVal;
  if (Math.abs(diff) < Math.pow(10, -decimals) * 0.5) {
    return `<span class="delta neutral">0 ${unit} vs A</span>`;
  }
  const improved = lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? '+' : '';
  return `<span class="delta ${improved ? 'good' : 'bad'}">${sign}${diff.toFixed(decimals)} ${unit} vs A</span>`;
}

function buildPqSvg(result: CoupledThermalResult, refA: ReferenceSnapshot | null): string {
  const W = 680;
  const H = 230;
  const pL = 52;
  const pR = 20;
  const pT = 18;
  const pB = 34;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const maxCFM = Math.max(
    8,
    result.fan.freeDeliveryCFM * 1.08,
    refA ? refA.result.fan.freeDeliveryCFM * 1.08 : 0
  );
  const maxP = Math.max(
    15,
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

  let refSvg = '';
  if (refA) {
    const rFan = refA.result.pqCurve
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.fanPressurePa).toFixed(1)}`)
      .join(' ');
    const rSys = refA.result.pqCurve
      .filter((pt) => pt.sysPressurePa <= maxP * 1.06)
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.cfm).toFixed(1)} ${toY(pt.sysPressurePa).toFixed(1)}`)
      .join(' ');
    refSvg = `
      <path d="${rFan}" fill="none" stroke="#9333ea" stroke-width="1.8" stroke-dasharray="6 4" opacity="0.75"/>
      <path d="${rSys}" fill="none" stroke="#a855f7" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.6"/>
      <circle cx="${toX(refA.result.opFlowCFM).toFixed(1)}" cy="${toY(refA.result.opStaticPressurePa).toFixed(1)}" r="4.5" fill="#9333ea" stroke="#fff" stroke-width="1.5"/>
    `;
  }

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = pT + ph * (1 - f);
      return `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W - pR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <text x="${pL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10">${(maxP * f).toFixed(0)}</text>`;
    })
    .join('');

  const xTicks = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const x = pL + pw * f;
      return `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#64748b" font-size="10">${(maxCFM * f).toFixed(0)}</text>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0">
    ${gridLines}
    <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#64748b" stroke-width="1.2"/>
    <line x1="${pL}" y1="${pT + ph}" x2="${W - pR}" y2="${pT + ph}" stroke="#64748b" stroke-width="1.2"/>
    ${xTicks}
    ${refSvg}
    <path d="${fanPath}" fill="none" stroke="#2563eb" stroke-width="2.5"/>
    <path d="${sysPath}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>
    <circle cx="${toX(result.opFlowCFM).toFixed(1)}" cy="${toY(result.opStaticPressurePa).toFixed(1)}" r="5.5" fill="#2563eb" stroke="#fff" stroke-width="2"/>
    <text x="${W / 2 + 15}" y="${H - 1}" text-anchor="middle" fill="#334155" font-size="10.5" font-weight="600">Kadar Aliran Udara (CFM)</text>
    <text x="14" y="${H / 2}" text-anchor="middle" transform="rotate(-90 14 ${H / 2})" fill="#334155" font-size="10.5" font-weight="600">Tekanan Statik (Pa)</text>
  </svg>`;
}

function buildSchematicSvg(params: SlimCoolerParams, result: CoupledThermalResult): string {
  const W = 320;
  const H = 180;
  const cx = 92;
  const cy = 92;
  const scale = 130 / Math.max(params.baseWidthMm, params.baseLengthMm, 60);
  const bw = params.baseWidthMm * scale;
  const bl = (params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm) * scale;
  const rP = (result.fan.pocketDiameterMm / 2) * scale;
  const rF = (result.fan.fanDiameterMm / 2) * scale;
  const rH = params.hubRadiusMm * scale;
  const dieW = params.dieSizeMm * scale;

  const topBody =
    params.topology === 'radial'
      ? `<circle cx="${cx}" cy="${cy}" r="${(bw / 2).toFixed(1)}" fill="#e2e8f0" stroke="#475569" stroke-width="1.4"/>`
      : `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(cy - bl / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bl.toFixed(1)}" fill="#e2e8f0" stroke="#475569" stroke-width="1.4" rx="2"/>`;

  const sx = 248;
  const syBase = 138;
  const sW = 108;
  const sScaleH = 72 / Math.max(params.totalHeightMm, 20);
  const sTb = params.baseThicknessMm * sScaleH;
  const sH = params.totalHeightMm * sScaleH;
  const sRotH = params.rotorHeightMm * sScaleH;
  const sPocketW = Math.min(sW * 0.78, (result.fan.pocketDiameterMm / params.baseWidthMm) * sW);

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0">
    <text x="${cx}" y="16" text-anchor="middle" fill="#334155" font-size="10" font-weight="700">Pelan Atas (${params.baseWidthMm}×${params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm} mm)</text>
    ${topBody}
    <rect x="${(cx - dieW / 2).toFixed(1)}" y="${(cy - dieW / 2).toFixed(1)}" width="${dieW.toFixed(1)}" height="${dieW.toFixed(1)}" fill="rgba(239,68,68,0.18)" stroke="#ef4444" stroke-dasharray="3 2" stroke-width="1.2"/>
    <circle cx="${cx}" cy="${cy}" r="${rP.toFixed(1)}" fill="#fff" stroke="#0284c7" stroke-width="1.3" stroke-dasharray="4 2"/>
    <circle cx="${cx}" cy="${cy}" r="${rF.toFixed(1)}" fill="rgba(37,99,235,0.1)" stroke="#2563eb" stroke-width="1.2"/>
    <circle cx="${cx}" cy="${cy}" r="${rH.toFixed(1)}" fill="#1e293b"/>
    <text x="${cx}" y="172" text-anchor="middle" fill="#64748b" font-size="9">Poket Ø${result.fan.pocketDiameterMm.toFixed(1)} · Kipas Ø${result.fan.fanDiameterMm.toFixed(0)} · Die ${params.dieSizeMm}mm</text>

    <text x="${sx}" y="16" text-anchor="middle" fill="#334155" font-size="10" font-weight="700">Keratan Sisi (H=${params.totalHeightMm} mm)</text>
    <rect x="${(sx - sW / 2).toFixed(1)}" y="${(syBase - sH).toFixed(1)}" width="${sW.toFixed(1)}" height="${(sH - sTb).toFixed(1)}" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>
    <rect x="${(sx - sPocketW / 2).toFixed(1)}" y="${(syBase - sH - 1).toFixed(1)}" width="${sPocketW.toFixed(1)}" height="${(sH - sTb + 1).toFixed(1)}" fill="#f8fafc" stroke="#0284c7" stroke-dasharray="3 2" stroke-width="1"/>
    <rect x="${(sx - sPocketW * 0.44).toFixed(1)}" y="${(syBase - sTb - sRotH - 3).toFixed(1)}" width="${(sPocketW * 0.88).toFixed(1)}" height="${sRotH.toFixed(1)}" fill="#1e293b" rx="2"/>
    <rect x="${(sx - sW / 2).toFixed(1)}" y="${(syBase - sTb).toFixed(1)}" width="${sW.toFixed(1)}" height="${sTb.toFixed(1)}" fill="#94a3b8" stroke="#334155" stroke-width="1.2"/>
    <rect x="${(sx - 18).toFixed(1)}" y="${syBase}" width="36" height="6" fill="#ef4444" rx="1"/>
    <text x="${sx}" y="172" text-anchor="middle" fill="#64748b" font-size="9">tb=${params.baseThicknessMm}mm · Sirip=${result.finHeightMm.toFixed(1)}mm · Rotor=${params.rotorHeightMm}mm</text>
  </svg>`;
}

/**
 * Laporan Perbandingan .HTML 1-Klik Luar Talian v4.2 (Struktur Dua Zon, 0 CDN, 0 LaTeX mentah)
 */
export function exportOfflineHTMLReport(
  params: SlimCoolerParams,
  result: CoupledThermalResult,
  refA: ReferenceSnapshot | null
): void {
  const mat = MATERIALS[params.materialId];
  const tim = TIM_OPTIONS[params.timId];
  const refR = refA?.result;
  const nowStr = new Date().toLocaleString('ms-MY', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const bd = result.breakdown;
  const pct = (v: number) => ((v / Math.max(1e-4, bd.rTotal)) * 100).toFixed(1);

  const statusColor =
    result.globalStatus === 'optimum'
      ? '#059669'
      : result.globalStatus === 'warning'
      ? '#d97706'
      : '#dc2626';

  const stationRows = result.fan.stations
    .map((s) => {
      const barW = Math.min(100, Math.max(4, (Math.max(0, s.alphaDeg) / 16) * 100));
      const barCol = s.isStalled ? '#dc2626' : s.alphaDeg < 0 ? '#d97706' : '#2563eb';
      return `<tr>
        <td>${esc(s.label)}</td>
        <td>${s.rMm.toFixed(1)}</td>
        <td>${s.chordMm.toFixed(1)}</td>
        <td>${s.uSpeed.toFixed(1)}</td>
        <td>${s.phiDeg.toFixed(1)}°</td>
        <td>${s.twistDeg.toFixed(1)}°</td>
        <td>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="min-width:36px">${s.alphaDeg.toFixed(1)}°</span>
            <div style="flex:1;height:6px;background:#e2e8f0;border-radius:4px;overflow:hidden">
              <div style="width:${barW.toFixed(0)}%;height:100%;background:${barCol}"></div>
            </div>
          </div>
        </td>
        <td>${s.cl.toFixed(2)}</td>
        <td>${
          s.isStalled
            ? '<strong style="color:#dc2626">Stall</strong>'
            : s.alphaDeg < 0
            ? '<strong style="color:#d97706">Free-Deliv.</strong>'
            : '<span style="color:#059669">Stabil</span>'
        }</td>
      </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="ms">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Laporan Kejuruteraan v4.2 - ${esc(result.configCode)}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:24px;background:#f1f5f9;color:#0f172a;line-height:1.45}
  .page{max-width:960px;margin:0 auto;background:#fff;border-radius:16px;padding:28px 32px;box-shadow:0 4px 24px rgba(15,23,42,.08);border:1px solid #e2e8f0}
  .header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #e2e8f0;padding-bottom:16px;margin-bottom:18px;flex-wrap:wrap}
  .tag{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:#eff6ff;color:#1d4ed8;letter-spacing:.04em}
  .status-pill{display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;background:${statusColor}}
  .actions{display:flex;gap:8px;flex-wrap:wrap}
  .btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:7px 12px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer}
  .btn.primary{background:#2563eb;color:#fff;border-color:#2563eb}
  .kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
  .kpi{background:#0f172a;color:#f8fafc;border-radius:12px;padding:12px 14px}
  .kpi .lbl{font-size:10.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.03em}
  .kpi .val{font-size:19px;font-weight:700;margin:3px 0}
  .kpi .sub{font-size:10.5px;color:#cbd5e1}
  .delta{display:inline-block;margin-top:4px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700}
  .delta.good{background:rgba(16,185,129,.2);color:#34d399}
  .delta.bad{background:rgba(239,68,68,.25);color:#fca5a5}
  .delta.neutral{background:rgba(148,163,184,.2);color:#cbd5e1}
  .two-col{display:grid;grid-template-columns:1.15fr 1fr;gap:16px;margin-bottom:16px}
  .card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff}
  h2{font-size:14px;margin:0 0 10px;color:#0f172a;border-left:3px solid #2563eb;padding-left:8px}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}
  th{background:#f8fafc;color:#475569;font-weight:600}
  .narrative{background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#1e3a8a;margin-bottom:16px}
  .bar-wrap{display:flex;height:18px;border-radius:8px;overflow:hidden;border:1px solid #cbd5e1;margin:8px 0}
  .legend{display:flex;flex-wrap:wrap;gap:12px;font-size:11.5px;color:#334155}
  .dot{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
  details{border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;margin-top:10px;background:#f8fafc}
  summary{font-weight:700;font-size:13px;cursor:pointer;color:#1e293b}
  .mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;overflow-x:auto;white-space:pre-wrap}
  @media print{
    body{background:#fff;padding:0}
    .page{box-shadow:none;border:none;padding:10px}
    .actions{display:none}
    details{break-inside:avoid}
  }
</style>
</head>
<body>
<div class="page">
  <!-- ZON A: TERAS PERBANDINGAN -->
  <div class="header">
    <div>
      <span class="tag">LAPORAN ANALISIS TERMAL-BENDALIR · v4.2</span>
      <h1 style="margin:6px 0 4px;font-size:20px">Heatsink Profil Slim &amp; Kipas Embedded</h1>
      <div style="font-size:12px;color:#475569">
        Kod Konfigurasi: <strong>${esc(result.configCode)}</strong> · Dijana pada ${esc(nowStr)}
        ${refA ? ` · Dibandingkan dengan Rujukan A: <strong>${esc(refA.result.configCode)}</strong>` : ''}
      </div>
    </div>
    <div style="text-align:right">
      <div class="status-pill">${esc(result.globalBadgeText)}</div>
      <div class="actions" style="margin-top:8px">
        <button class="btn" onclick="document.querySelectorAll('details').forEach(d=>d.open=true)">Buka Semua Rujukan</button>
        <button class="btn primary" onclick="window.print()">Cetak / Simpan PDF</button>
      </div>
    </div>
  </div>

  <!-- 8 Kad KPI Tetap -->
  <div class="kpi-grid">
    <div class="kpi">
      <div class="lbl">Suhu Simpang (T<sub>j</sub>)</div>
      <div class="val">${result.junctionTempC.toFixed(1)} °C</div>
      <div class="sub">Margin ${result.thermalMarginC >= 0 ? '+' : ''}${result.thermalMarginC.toFixed(1)} °C (Had ${params.tMaxJunctionC}°C)</div>
      ${deltaBadge(result.junctionTempC, refR?.junctionTempC, '°C', true, 1)}
    </div>
    <div class="kpi">
      <div class="lbl">Rintangan Terma (R<sub>hs</sub>)</div>
      <div class="val">${result.thermalResistance.toFixed(3)} °C/W</div>
      <div class="sub">R<sub>tot</sub> = ${bd.rTotal.toFixed(3)} °C/W (termasuk TIM)</div>
      ${deltaBadge(result.thermalResistance, refR?.thermalResistance, '°C/W', true, 3)}
    </div>
    <div class="kpi">
      <div class="lbl">Titik Operasi P-Q</div>
      <div class="val">${result.opFlowCFM.toFixed(1)} CFM</div>
      <div class="sub">ΔP<sub>op</sub> = ${result.opStaticPressurePa.toFixed(1)} Pa · Bypass ${result.bypassFractionPct.toFixed(0)}%</div>
      ${deltaBadge(result.opFlowCFM, refR?.opFlowCFM, 'CFM', false, 1)}
    </div>
    <div class="kpi">
      <div class="lbl">Kuasa 12V &amp; Akustik RSI</div>
      <div class="val">${result.electricalPowerW.toFixed(2)} W · ~${result.noiseDbA.toFixed(0)} dBA</div>
      <div class="sub">${result.current12VA.toFixed(2)} A · BPF ${Math.round(result.bladePassingFreqHz)}Hz · GCD=${result.rsiGcd}</div>
      ${deltaBadge(result.noiseDbA, refR?.noiseDbA, 'dBA', true, 1)}
    </div>
    <div class="kpi">
      <div class="lbl">Dwi-Suhu Udara Keluar</div>
      <div class="val">${result.airChannelOutletTempC.toFixed(1)}° / ${result.airOutletTempC.toFixed(1)}°C</div>
      <div class="sub">Celah Sirip (Q<sub>ch</sub>) / Campuran Pukal (Q<sub>fan</sub>)</div>
      ${deltaBadge(result.airChannelOutletTempC, refR?.airChannelOutletTempC, '°C', true, 1)}
    </div>
    <div class="kpi">
      <div class="lbl">Aliran Celah Sirip</div>
      <div class="val">${result.opChannelVelocityMs.toFixed(1)} m/s</div>
      <div class="sub">Re = ${Math.round(result.reynoldsNumber)} (${esc(result.flowRegime)})</div>
      ${deltaBadge(result.opChannelVelocityMs, refR?.opChannelVelocityMs, 'm/s', false, 1)}
    </div>
    <div class="kpi">
      <div class="lbl">Perolakan Dua-Zon</div>
      <div class="val">${result.convectionHEff.toFixed(0)} / ${result.convectionHImpingement.toFixed(0)}</div>
      <div class="sub">h<sub>ch</sub> / h<sub>imp</sub> (W/m²K) · UA<sub>imp</sub> ${result.impingementHeatSharePct.toFixed(1)}%</div>
      ${deltaBadge(result.convectionHEff, refR?.convectionHEff, 'W/m²K', false, 0)}
    </div>
    <div class="kpi">
      <div class="lbl">Luas &amp; Jisim Logam</div>
      <div class="val">${result.massGrams.toFixed(0)} g</div>
      <div class="sub">Luas ${result.surfaceAreaCm2.toFixed(0)} cm² · ${esc(mat.shortName)}</div>
      ${deltaBadge(result.massGrams, refR?.massGrams, 'g', true, 0)}
    </div>
  </div>

  <!-- Naratif Sebab-Akibat -->
  <div class="narrative">
    <strong>Diagnostik &amp; Naratif Sebab-Akibat:</strong> ${esc(result.narrativeText)}
  </div>

  <!-- Lembaran Parameter Penuh + Skematik 2D -->
  <div class="two-col">
    <div class="card">
      <h2>Lembaran Penuh Parameter Input (Baris Tetap)</h2>
      <table>
        <tr><th>Parameter</th><th>Nilai Semasa</th>${refA ? '<th>Rujukan A</th>' : ''}</tr>
        <tr><td>Topologi &amp; Aloi Logam</td><td>${params.topology === 'radial' ? 'Sirip Jejari' : 'Segi Empat Poket'} · ${esc(mat.name)} (k=${mat.kThermal} W/mK)</td>${refA ? `<td>${refA.params.topology === 'radial' ? 'Jejari' : 'Segi Empat'} · ${esc(MATERIALS[refA.params.materialId].shortName)}</td>` : ''}</tr>
        <tr><td>Kaedah Pengilangan (DFM)</td><td><strong>${esc(result.dfmMethod)}</strong> (AR = ${result.aspectRatio.toFixed(1)})</td>${refA ? `<td>${esc(refA.result.dfmMethod)}</td>` : ''}</tr>
        <tr><td>Envelop (W × L × H)</td><td>${params.baseWidthMm} × ${params.topology === 'radial' ? params.baseWidthMm : params.baseLengthMm} × ${params.totalHeightMm} mm</td>${refA ? `<td>${refA.params.baseWidthMm} × ${refA.params.baseLengthMm} × ${refA.params.totalHeightMm} mm</td>` : ''}</tr>
        <tr><td>Tapak (t<sub>b</sub>) &amp; Sirip (N × t)</td><td>t<sub>b</sub>=${params.baseThicknessMm} mm · ${params.finCount} sirip × ${params.finThicknessMm} mm (Celah ${result.finGapMm.toFixed(2)} mm)</td>${refA ? `<td>t<sub>b</sub>=${refA.params.baseThicknessMm} · ${refA.params.finCount}×${refA.params.finThicknessMm} mm</td>` : ''}</tr>
        <tr><td>Kipas, Poket &amp; Teduhan Hab</td><td>Ø${result.fan.fanDiameterMm.toFixed(0)} mm · Poket Ø${result.fan.pocketDiameterMm.toFixed(1)} mm · Hub Shadow ${result.hubShadowPct.toFixed(1)}%</td>${refA ? `<td>Ø${refA.result.fan.fanDiameterMm.toFixed(0)} mm · Poket Ø${refA.result.fan.pocketDiameterMm.toFixed(1)} mm</td>` : ''}</tr>
        <tr><td>Bilah &amp; Interaksi RSI</td><td>${params.bladeCount} bilah · GCD(B,N)=${result.rsiGcd} · Tip Clearance ${params.tipClearanceMm} mm · BPF ${Math.round(result.bladePassingFreqHz)} Hz</td>${refA ? `<td>${refA.params.bladeCount} bilah · GCD=${refA.result.rsiGcd}</td>` : ''}</tr>
        <tr><td>Mod Twist &amp; RPM</td><td>${params.autoTwist ? `Auto-Twist (Reka ${params.designRpm} RPM, Vz=${params.targetVz}, α=${params.targetAlphaDeg}°)` : `Manual (${params.rootTwistDeg}°→${params.tipTwistDeg}°)`} · <strong>Operasi ${params.rpm} RPM</strong></td>${refA ? `<td>Operasi ${refA.params.rpm} RPM</td>` : ''}</tr>
        <tr><td>Sumber Haba &amp; TIM</td><td>TDP ${params.tdpWatts} W · Die ${params.dieSizeMm}×${params.dieSizeMm} mm · ${esc(tim.shortName)} (${params.timResistance} °C/W)</td>${refA ? `<td>${refA.params.tdpWatts} W · Die ${refA.params.dieSizeMm} mm · ${refA.params.timResistance} °C/W</td>` : ''}</tr>
      </table>
    </div>
    <div class="card">
      <h2>Skematik Geometri &amp; Domain SWFS</h2>
      ${buildSchematicSvg(params, result)}
      <div style="margin-top:10px">
        <div style="font-size:11.5px;font-weight:700;margin-bottom:4px">Pecahan Rintangan Terma (Jumlah R<sub>tot</sub> = ${bd.rTotal.toFixed(3)} °C/W)</div>
        <div class="bar-wrap">
          <div style="width:${pct(bd.rTim)}%;background:#64748b" title="R_TIM"></div>
          <div style="width:${pct(bd.rSpread)}%;background:#ef4444" title="R_spread"></div>
          <div style="width:${pct(bd.rBase1D)}%;background:#f59e0b" title="R_base"></div>
          <div style="width:${pct(bd.rConvCal)}%;background:#2563eb" title="R_conv+cal"></div>
        </div>
        <div class="legend">
          <span><i class="dot" style="background:#64748b"></i>TIM ${bd.rTim.toFixed(3)} (${pct(bd.rTim)}%)</span>
          <span><i class="dot" style="background:#ef4444"></i>Spread ${bd.rSpread.toFixed(3)} (${pct(bd.rSpread)}%)</span>
          <span><i class="dot" style="background:#f59e0b"></i>Tapak ${bd.rBase1D.toFixed(3)} (${pct(bd.rBase1D)}%)</span>
          <span><i class="dot" style="background:#2563eb"></i>Perolakan+Kalorik ${bd.rConvCal.toFixed(3)} (${pct(bd.rConvCal)}%)</span>
        </div>
      </div>
    </div>
  </div>

  <!-- Graf P-Q Lebar Penuh -->
  <div class="card" style="margin-bottom:16px">
    <h2>Lengkung Operasi P-Q Bersepadu (BEM + Pemulihan Pam Emparan vs Rintangan Sirip)</h2>
    ${buildPqSvg(result, refA)}
    <div style="font-size:11px;color:#475569;margin-top:6px">
      Garis Biru = Lengkung P-Q Kipas Semasa (Shutoff ${result.fan.shutoffPressurePa.toFixed(1)} Pa) · Garis Oren Putus = Rintangan Sistem Sirip (termasuk belokan 90° &amp; bypass) ${refA ? '· Garis Ungu Putus = Rujukan A (Kunci A)' : ''}
    </div>
  </div>

  <!-- Petikan Verifikasi Berangka -->
  <div class="card">
    <h2>Petikan Verifikasi Berangka (Internal Solver State untuk Semakan SWFS)</h2>
    <div class="mono">T_j=${result.junctionTempC.toFixed(2)}C | T_base_center=${result.baseCenterTempC.toFixed(2)}C | T_base_edge=${result.baseEdgeTempC.toFixed(2)}C
T_out_channel(Q_ch)=${result.airChannelOutletTempC.toFixed(2)}C (+${result.airChannelTempRiseC.toFixed(2)}K) | T_out_mixed(Q_fan)=${result.airOutletTempC.toFixed(2)}C (+${result.airTempRiseC.toFixed(2)}K)
h_channel=${result.convectionHEff.toFixed(1)} W/m2K | h_impingement=${result.convectionHImpingement.toFixed(1)} W/m2K (UA_imp=${result.impingementHeatSharePct.toFixed(1)}%, HubShadow=${result.hubShadowPct.toFixed(1)}%)
Q_fan=${result.opFlowCFM.toFixed(2)}CFM (${result.opFlowM3s.toFixed(5)} m3/s) | Q_channel=${result.opChannelFlowCFM.toFixed(2)}CFM | Bypass=${result.bypassFractionPct.toFixed(1)}% | dP_op=${result.opStaticPressurePa.toFixed(2)}Pa
Rotating_Region_Dia=${result.fan.rotatingRegionDiaMm.toFixed(2)}mm | U_tip=${result.fan.tipSpeedMs.toFixed(2)}m/s | Lambda_tip=${result.fan.tipSweepDeg.toFixed(1)}deg | Solidity_mid=${result.fan.midSolidity.toFixed(2)} | BPF=${result.bladePassingFreqHz.toFixed(1)}Hz | GCD(B,N)=${result.rsiGcd} (+${result.rsiPenaltyDbA.toFixed(2)}dBA)
P_shaft=${result.shaftPowerOpW.toFixed(3)}W | P_elec12V=${result.electricalPowerW.toFixed(3)}W (${result.current12VA.toFixed(3)}A) | Noise=~${result.noiseDbA.toFixed(1)}dBA</div>
  </div>

  <!-- ZON B: TAMBAHAN & RUJUKAN (AKORDION BOLEH LIPAT) -->
  <details>
    <summary>1. Jadual Stesen Aerodinamik Bilah (7-Stesen BEM pada Titik Operasi)</summary>
    <table style="margin-top:10px">
      <tr><th>Stesen</th><th>r (mm)</th><th>Kord (mm)</th><th>U (m/s)</th><th>φ</th><th>β (Twist)</th><th>Sudut Serangan (α)</th><th>C<sub>L</sub></th><th>Status</th></tr>
      ${stationRows}
    </table>
  </details>

  <details>
    <summary>2. Spesifikasi Persamaan Matematik v4.2 &amp; Pemalar Fizik</summary>
    <ul style="font-size:12px;color:#334155;margin-top:8px">
      <li><strong>Sifat Udara (25–30°C):</strong> ρ = 1.184 kg/m³, μ = 1.85×10<sup>-5</sup> Pa·s, c<sub>p</sub> = 1007 J/(kg·K), k<sub>udara</sub> = 0.0263 W/(m·K), Pr = 0.71.</li>
      <li><strong>Aerodinamik Kipas (BEM + Pemulihan Emparan Tanpa Double-Hump):</strong> dT = B·(dL·cos φ − dD·sin φ)·η<sub>tip</sub> ditambah pampasan pam emparan elemen terpegun pada zon aliran rendah serta komponen jejari Gaussian σ = 0.25 supaya tekanan shutoff kekal monotonik di atas pelana stall.</li>
      <li><strong>Perolakan Dua-Zon (h<sub>channel</sub> + h<sub>impingement</sub>):</strong> Zon 1 mengira hentaman anulus lantai poket (Martin-inspired, diskalakan oleh faktor teduhan hab 1 − 0.55·(r<sub>hub</sub>/r<sub>tip</sub>)²); Zon 2 menggunakan korelasi Teertstra + capaian aliran luar. Kedua-duanya diganding ke dalam ε-NTU: UA<sub>tot</sub> = h<sub>imp</sub>A<sub>annulus</sub> + h<sub>ch</sub>A<sub>ch,eff</sub>.</li>
      <li><strong>Dwi-Suhu Udara Keluar:</strong> T<sub>out,ch</sub> = T<sub>amb</sub> + Q<sub>TDP</sub>/(ṁ<sub>ch</sub>c<sub>p</sub>) ialah suhu udara keluar terus di celah sirip; T<sub>out,mixed</sub> = T<sub>amb</sub> + Q<sub>TDP</sub>/(ṁ<sub>fan</sub>c<sub>p</sub>) ialah suhu campuran pukal selepas bercampur dengan aliran pintas (bypass).</li>
      <li><strong>Rintangan Penyebaran (Lee-Song-Au):</strong> R<sub>spread</sub> = ψ<sub>avg</sub>(ε, τ, Bi) / (√π · k<sub>logam</sub> · r<sub>die</sub>) menggunakan Bi berwajaran keseluruhan tapak supaya tidak melebih-lebihkan penyejukan di bawah zon genangan hab motor.</li>
      <li><strong>Fizik 3D Sweep &amp; Kekisi Bilah (v4.2):</strong> Angkatan normal diskalakan dengan cos(Λ) pada sudut sapuan tempatan Λ(r)=atan(d(sweep)/dr), anjakan stall peka arah (+Fwd menunda stall, -Bwd mempercepat stall), gangguan kekisi Weinig apabila solidity σ&gt;0.85, serta pembatalan fasa hingar RSI oleh sweep.</li>
      <li><strong>Akustik RSI:</strong> Menambah penalti tonal berasaskan jarak kelegaan hujung bilah (tipClearance) dan kesegerakan fasa GCD(B, N<sub>fin</sub>) pada frekuensi BPF = (RPM/60)·B.</li>
    </ul>
  </details>

  <details>
    <summary>3. Panduan Pantas Persediaan SolidWorks Flow Simulation (SWFS) &amp; Had Model</summary>
    <ol style="font-size:12px;color:#334155;margin-top:8px">
      <li>Eksport fail <strong>.STEP CFD (4-Jasad)</strong> dari menu Eksport di bar atas — ia hanya mengeksport 4 pepejal bersih (<em>Heatsink</em>, <em>Rotor</em>, <em>Chip</em>, dan silinder <em>Rotating_Region</em> Ø${result.fan.rotatingRegionDiaMm.toFixed(1)} mm) dan <strong>mengecualikan wayar PWM hiasan</strong> secara automatik bagi mengelakkan sliver faces semasa meshing SWFS.</li>
      <li>Dalam Wizard SWFS, pilih <strong>External Analysis</strong>, aktifkan <strong>Heat Conduction in Solids</strong> dan <strong>Rotation (Local Region - Averaging)</strong>.</li>
      <li>Tetapkan jasad <em>Rotating_Region</em> pada <strong>${params.rpm} RPM</strong> (arah jam dilihat dari atas +Z), tetapkan bahan logam <strong>${esc(mat.name)}</strong> (k=${mat.kThermal} W/mK) pada <em>Heatsink</em>, dan <strong>Volume Heat Source = ${params.tdpWatts} W</strong> pada jasad <em>Chip</em>.</li>
      <li>Masukkan <strong>Contact Resistance = ${params.timResistance} °C/W</strong> di antara permukaan atas cip dan tapak heatsink. Semasa membandingkan prob suhu udara keluar dalam SWFS, bandingkan prob tepat di celah sirip dengan <strong>T<sub>out,ch</sub> (${result.airChannelOutletTempC.toFixed(1)}°C)</strong> dan purata domain keluar jauh dengan <strong>T<sub>out,mixed</sub> (${result.airOutletTempC.toFixed(1)}°C)</strong>.</li>
      <li><strong>Had Kejujuran Model:</strong> Enjin analitikal ini ialah model kuasi-3D untuk penentuan saiz awal dan perbandingan tren. Perbezaan sekitar ±5–15% berbanding SWFS 3D penuh adalah normal disebabkan pusaran sudut, aliran sekunder hujung bilah, dan sinaran terma.</li>
    </ol>
  </details>
</div>
</body>
</html>`;

  triggerDownload(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    `Laporan-${result.configCode}.html`
  );
}
