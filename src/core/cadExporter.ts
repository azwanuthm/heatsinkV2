import * as THREE from 'three';
import { MATERIALS } from '../config/slimPresets';
import { CadExportMode, CoupledThermalResult, SlimCoolerParams } from './types';

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Eksport mana-mana THREE.Group kepada fail ASCII .STL dalam unit MILIMETER (mm)
 */
export function exportGroupToSTL(
  group: THREE.Object3D,
  solidName: string,
  filename: string
): void {
  let stl = `solid ${solidName}\n`;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geom = obj.geometry;
      const pos = geom.attributes.position;
      const idx = geom.index;
      const mat = obj.matrixWorld;

      const writeTri = (i1: number, i2: number, i3: number) => {
        vA.fromBufferAttribute(pos, i1).applyMatrix4(mat);
        vB.fromBufferAttribute(pos, i2).applyMatrix4(mat);
        vC.fromBufferAttribute(pos, i3).applyMatrix4(mat);
        cb.subVectors(vC, vB);
        ab.subVectors(vA, vB);
        cb.cross(ab).normalize();
        stl += `facet normal ${cb.x.toFixed(6)} ${cb.y.toFixed(6)} ${cb.z.toFixed(6)}\n`;
        stl += `  outer loop\n`;
        stl += `    vertex ${(vA.x * 1000).toFixed(4)} ${(vA.y * 1000).toFixed(4)} ${(vA.z * 1000).toFixed(4)}\n`;
        stl += `    vertex ${(vB.x * 1000).toFixed(4)} ${(vB.y * 1000).toFixed(4)} ${(vB.z * 1000).toFixed(4)}\n`;
        stl += `    vertex ${(vC.x * 1000).toFixed(4)} ${(vC.y * 1000).toFixed(4)} ${(vC.z * 1000).toFixed(4)}\n`;
        stl += `  endloop\nendfacet\n`;
      };

      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          writeTri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        }
      } else if (pos) {
        for (let i = 0; i < pos.count; i += 3) {
          writeTri(i, i + 1, i + 2);
        }
      }
    }
  });

  stl += `endsolid ${solidName}\n`;
  triggerDownload(new Blob([stl], { type: 'application/sla' }), filename);
}

/**
 * Eksport Jadual Lengkung P-Q & Ringkasan Parameter v4.2 dalam format .CSV
 */
export function exportAnalysisCSV(
  params: SlimCoolerParams,
  result: CoupledThermalResult
): void {
  const mat = MATERIALS[params.materialId];
  const lines: string[] = [
    '# Studio CAD Heatsink Slim & Kipas Embedded (v4.2) - Data Perbandingan SWFS',
    `# Kod Konfigurasi,${result.configCode}`,
    `# Bahan,${mat.name},DFM=${result.dfmMethod},k=${mat.kThermal} W/mK,rho=${mat.density} kg/m3`,
    `# Dimensi (mm),W=${params.baseWidthMm},L=${params.baseLengthMm},H=${params.totalHeightMm},tb=${params.baseThicknessMm},N=${params.finCount},t=${params.finThicknessMm}`,
    `# Kipas,RPM_Op=${params.rpm},RPM_Reka=${params.designRpm},Bilah=${params.bladeCount},D_Fan=${result.fan.fanDiameterMm.toFixed(1)}mm,D_Poket=${result.fan.pocketDiameterMm.toFixed(1)}mm,D_RotReg=${result.fan.rotatingRegionDiaMm.toFixed(1)}mm`,
    `# Perolakan_Dua_Zon,h_channel=${result.convectionHEff.toFixed(1)} W/m2K,h_impingement=${result.convectionHImpingement.toFixed(1)} W/m2K,UA_imp_share=${result.impingementHeatSharePct.toFixed(1)}%,Hub_Shadow=${result.hubShadowPct.toFixed(1)}%`,
    `# Termal_dan_Akustik,TDP=${params.tdpWatts}W,Die=${params.dieSizeMm}x${params.dieSizeMm}mm,R_TIM=${params.timResistance} C/W,Tj=${result.junctionTempC.toFixed(2)} C,Tout_Mixed=${result.airOutletTempC.toFixed(2)} C,Tout_Channel=${result.airChannelOutletTempC.toFixed(2)} C,dBA=${result.noiseDbA.toFixed(1)},BPF=${result.bladePassingFreqHz.toFixed(0)}Hz,GCD=${result.rsiGcd}`,
    '',
    'Aliran_CFM,Aliran_m3s,Tekanan_Kipas_Pa,Rintangan_Sirip_Pa,Aliran_Pintas_Pct',
  ];

  for (const pt of result.pqCurve) {
    lines.push(
      `${pt.cfm.toFixed(3)},${pt.flowM3s.toFixed(6)},${pt.fanPressurePa.toFixed(3)},${pt.sysPressurePa.toFixed(3)},${pt.bypassPct.toFixed(2)}`
    );
  }

  lines.push('');
  lines.push('Stesen_Bilah,Jejari_mm,Kord_mm,U_ms,Vz_ms,W_ms,Phi_deg,Twist_deg,Alpha_deg,Sweep_deg,StallLimit_deg,Solidity,CL,CD,Stall');
  for (const st of result.fan.stations) {
    lines.push(
      `"${st.label}",${st.rMm.toFixed(2)},${st.chordMm.toFixed(2)},${st.uSpeed.toFixed(2)},${st.vzSpeed.toFixed(2)},${st.wSpeed.toFixed(2)},${st.phiDeg.toFixed(2)},${st.twistDeg.toFixed(2)},${st.alphaDeg.toFixed(2)},${st.sweepDeg.toFixed(2)},${st.stallAngleDeg.toFixed(2)},${st.solidity.toFixed(3)},${st.cl.toFixed(3)},${st.cd.toFixed(4)},${st.isStalled ? 'YA' : 'TIDAK'}`
    );
  }

  triggerDownload(
    new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }),
    `${result.configCode}-SWFS-data.csv`
  );
}

let sharedWorker: Worker | null = null;

/**
 * Menjalankan eksport .STEP di dalam Web Worker (tidak membekukan antara muka)
 */
export function exportSTEPViaWorker(
  mode: CadExportMode,
  params: SlimCoolerParams,
  onProgress?: (msg: string) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      if (!sharedWorker) {
        sharedWorker = new Worker(new URL('./cad.worker.ts', import.meta.url), {
          type: 'module',
        });
      }

      const worker = sharedWorker;

      const handleMessage = (e: MessageEvent) => {
        const data = e.data;
        if (data.type === 'progress') {
          onProgress?.(data.message);
        } else if (data.type === 'done') {
          worker.removeEventListener('message', handleMessage);
          worker.removeEventListener('error', handleError);
          const blob = new Blob([data.buffer], { type: 'application/step' });
          triggerDownload(blob, data.filename);
          resolve();
        } else if (data.type === 'error') {
          worker.removeEventListener('message', handleMessage);
          worker.removeEventListener('error', handleError);
          reject(new Error(data.message));
        }
      };

      const handleError = (err: ErrorEvent) => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        sharedWorker?.terminate();
        sharedWorker = null;
        reject(new Error(err.message || 'Ralat Web Worker CAD'));
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);
      worker.postMessage({ mode, params });
    } catch (err) {
      reject(err);
    }
  });
}
