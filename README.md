# Studio CAD Heatsink Slim & Kipas Embedded (v4)

Aplikasi web Studio CAD 3D dan makmal analisis termal-bendalir bersepadu untuk mereka bentuk **heatsink profil slim dengan kipas paksi terbenam (*embedded fan*)** — dibangunkan khusus untuk pengajaran & pembelajaran (P&P) serta pengesahan simulasi **SolidWorks Flow Simulation (SWFS)**.

## Pembaharuan Utama v4
- **Aliran UX 4-Tab Teratur (Sifar Melimpah):** `1. Heatsink` → `2. Kipas` → `3. Haba & Operasi` → `4. Uji & Banding` (`Kunci (A)` + 4 Senario Paradoks SWFS + Cabaran Mini P&P).
- **4 Bahan Logam Industri Sebenar:** `Al-6063-T5 (Extruded)`, `Al-1050 (Skived/Forged)`, `Al-ADC12 (Die-Cast)`, dan `Kuprum C11000`.
- **Enjin Fizik Tertentukur Setara SWFS:**
  - Lengkung P-Q Hibrid (**BEM 7-stesen + Pemulihan Tekanan Emparan *Shutoff***) yang mematuhi Hukum Afiniti ($Q \propto N, \Delta P \propto N^2, P \propto N^3$).
  - Pengasingan **RPM Reka Bentuk Bilah** vs **RPM Operasi** supaya bentuk bilah fizikal kekal semasa menguji kelajuan kipas.
  - **Model Aliran Pintas Atas (*Open-Top Bypass*)** & pembezaan laluan keluar *Square Pocket* vs *Radial*.
  - **Rintangan Penyebaran Analitikal Lee-Song-Au** (peka saiz die cip & ketebalan tapak) + **Korelasi Teertstra** + kaedah tepat **ε-NTU**.
- **Visualisasi 3D Kontekstual:** Togol **Peta Haba 3D** (taburan suhu pusat cip ke hujung sirip), **Zon Rotating Region** (pratinjau domain CFD), **Keratan Rentas**, **Mod Meletup**, dan **Aliran Udara**.
- **Mod `⤢ Besarkan` (Layar Lebar):** Paparan graf telemetri layar lebar sambil mengekalkan panel kawalan 4-tab kiri hidup.
- **Eksport CAD Web Worker & Laporan Luar Talian:** `.STEP Multi-Body`, `.STEP CFD (4-Jasad termasuk Rotating_Region)`, `.STL` Heatsink/Rotor, `.CSV` Jadual P-Q, dan **Laporan Perbandingan `.HTML` 1-Klik Luar Talian (Dua Zon)** sedia cetak PDF A4.
- **Sedia Google Sites:** Dilengkapi `vercel.json` dengan pengepala `frame-ancestors *`.

## Cara Menjalankan
```bash
npm install
npm run dev
```

## Bina Versi Produksi
```bash
npm run build
```
