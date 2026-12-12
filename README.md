# Studio CAD Heatsink Slim & Kipas Embedded (v4.1)

Aplikasi web Studio CAD 3D dan makmal analisis termal-bendalir bersepadu untuk mereka bentuk **heatsink profil slim dengan kipas paksi terbenam (*embedded fan*)** — dibangunkan khusus untuk pengajaran & pembelajaran (P&P) serta pengesahan simulasi **SolidWorks Flow Simulation (SWFS)**.

## Pembaharuan Utama v4.1
- **Lengkung P-Q Monotonik Tanpa *Double-Hump*:** Pemulihan pam emparan elemen terpegun + lebar Gaussian $\sigma = 0.25$ menghapuskan puncak *surge* palsu melebihi tekanan *shutoff*.
- **Model Perolakan Dua-Zon ($h_{channel}$ + $h_{impingement}$):** Memisahkan perolakan saluran sirip (Teertstra + capaian aliran) daripada hentaman jet anulus lantai poket (Martin + faktor teduhan hab motor), diganding ke dalam $\varepsilon$-NTU sambil mengekalkan $Bi$ berwajaran tapak pada Lee-Song-Au.
- **Dwi-Suhu Udara Keluar:** Memaparkan kedua-dua $T_{out,ch}$ (celah sirip, $Q_{ch}$) dan $T_{out,mixed}$ (campuran pukal, $Q_{fan}$) supaya sepadan dengan lokasi prob *Surface Goal* SWFS.
- **Akustik Interaksi Rotor-Stator (RSI):** Mengira frekuensi laluan bilah (BPF), kesegerakan fasa $\text{GCD}(B, N_{fin})$, dan penalti kelegaan hujung (`tipClearanceMm`).
- **Pengasingan Bersih *Auto-Twist* & Amaran *Free-Delivery*:** Menjaga geometri bilah fizikal tetap semasa ujian rintangan, dengan pratetap Radial Slim ($N=58$, $\text{GCD}=1$) ditentukur pada $\alpha > 0^\circ$.
- **Penyeragaman Label Bahan & DFM:** Nama aloi neutral (`Aluminium 6063-T5`, `Aluminium 1050`, `Aluminium ADC12`, `Kuprum Elektrolitik C11000`) berasingan sepenuhnya daripada kaedah pengilangan DFM dinamik.

## Cara Menjalankan
```bash
npm install
npm run dev
npm run build
```
