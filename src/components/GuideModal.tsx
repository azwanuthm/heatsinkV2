import { X, CheckCircle2 } from 'lucide-react';
import { MATERIALS } from '../config/slimPresets';
import { CoupledThermalResult, SlimCoolerParams } from '../core/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  params: SlimCoolerParams;
  result: CoupledThermalResult;
}

export default function GuideModal({ isOpen, onClose, params, result }: Props) {
  if (!isOpen) return null;
  const mat = MATERIALS[params.materialId];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
              Panduan Pengesahan CFD · v4.1
            </p>
            <h2 className="text-base font-bold text-slate-900">
              Persediaan SolidWorks Flow Simulation (SWFS)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="cad-scroll space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-700">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-blue-900">
            <strong>Geometri Bersih Sedia Meshing:</strong> Fail{' '}
            <code>-SWFS-CFD-4Body.step</code> mengeksport tepat 4 pepejal bebas <em>sliver faces</em>:{' '}
            <strong>Heatsink</strong>, <strong>Rotor</strong>, <strong>Chip ({params.dieSizeMm}×{params.dieSizeMm} mm)</strong>, dan{' '}
            <strong>Rotating_Region (Ø{result.fan.rotatingRegionDiaMm.toFixed(1)} mm)</strong>. Wayar PWM hiasan{' '}
            <strong>dikecualikan secara automatik</strong> daripada fail STEP CFD.
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900">
              Langkah Persediaan Pantas dalam SWFS
            </h3>
            <ol className="list-decimal space-y-2 pl-4">
              <li>
                <strong>Import Fail:</strong> Buka <code>.STEP CFD</code> dalam SolidWorks dan simpan sebagai{' '}
                <em>Assembly / Multi-Body Part</em>. Sahkan terdapat 4 pepejal berasingan pada koordinat milimeter yang tepat.
              </li>
              <li>
                <strong>Wizard Analisis:</strong> Pilih <strong>External Analysis</strong>, tandakan{' '}
                <strong>Heat Conduction in Solids</strong> dan{' '}
                <strong>Rotation → Local Region (Averaging)</strong>. Tetapkan suhu udara ambien pada{' '}
                <strong>{params.ambientTempC} °C</strong>.
              </li>
              <li>
                <strong>Tetapan Rotating Region:</strong> Pilih silinder ke-4 (<em>Rotating_Region</em>) dan masukkan halaju sudut{' '}
                <strong>{params.rpm} RPM</strong> (arah jam dilihat dari atas paksi +Z). Nyahaktif jasad ini daripada pengaliran pepejal melalui <em>Component Control</em>.
              </li>
              <li>
                <strong>Bahan &amp; Sumber Haba:</strong> Tetapkan bahan{' '}
                <strong>{mat.name} (k = {mat.kThermal} W/mK)</strong> pada jasad Heatsink. Pada jasad Chip, tetapkan{' '}
                <strong>Volume Heat Source = {params.tdpWatts} W</strong>.
              </li>
              <li>
                <strong>Rintangan TIM:</strong> Tambahkan <em>Contact Resistance</em>{' '}
                <strong>{params.timResistance.toFixed(3)} °C/W</strong> antara permukaan atas Chip dan tapak Heatsink.
              </li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Sasaran Perbandingan (SWFS Goals vs Enjin Dua-Zon v4.1)
            </h3>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg bg-white p-2 border border-slate-100">
                <div className="text-slate-500">Volume Goal: Max Temp (Chip)</div>
                <div className="font-bold text-slate-900">
                  Tj ≈ {result.junctionTempC.toFixed(1)} °C (R_hs {result.thermalResistance.toFixed(3)})
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-100">
                <div className="text-slate-500">Prob Udara Keluar (Celah vs Pukal)</div>
                <div className="font-bold text-slate-900">
                  Celah {result.airChannelOutletTempC.toFixed(1)}°C · Pukal {result.airOutletTempC.toFixed(1)}°C
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-100">
                <div className="text-slate-500">Surface Goal: Aliran &amp; Tekanan</div>
                <div className="font-bold text-slate-900">
                  Q ≈ {result.opFlowCFM.toFixed(1)} CFM @ {result.opStaticPressurePa.toFixed(1)} Pa (Byp {result.bypassFractionPct.toFixed(0)}%)
                </div>
              </div>
              <div className="rounded-lg bg-white p-2 border border-slate-100">
                <div className="text-slate-500">Perolakan Dua-Zon (h_ch / h_imp)</div>
                <div className="font-bold text-slate-900">
                  {result.convectionHEff.toFixed(0)} / {result.convectionHImpingement.toFixed(0)} W/m²K ({result.impingementHeatSharePct.toFixed(1)}% UA)
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
