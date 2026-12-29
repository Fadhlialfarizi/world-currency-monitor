# World Currency Monitor: control chart harian untuk 150 nilai tukar

[English](README.md) | **Bahasa Indonesia**

Setiap hari situs ini memeriksa 150 mata uang terhadap dolar AS dan menjawab tiga pertanyaan: apakah sebuah mata uang bergerak di luar rentang normalnya, apakah penyebabnya dolar atau negaranya sendiri, dan seberapa lebar rentang yang mungkin untuk 30 hari bursa ke depan.

**Halaman langsung:** [fadhlialfarizi.github.io/world-currency-monitor](https://fadhlialfarizi.github.io/world-currency-monitor/). Desain sebelumnya masih ada di [`/classic/`](https://fadhlialfarizi.github.io/world-currency-monitor/classic/).

## Temuan utama

Angka dari data sampai 25 Desember 2026.

- **Kurs terakhir sulit dikalahkan.** Dari 60 titik awal di masa lalu per mata uang, model jelas mengalahkan kurs terakhir dan drift sederhana hanya pada 43 dari 136 mata uang mengambang (31,6%). Untuk 93 mata uang, ramalan yang disarankan adalah kurs terakhir itu sendiri.
- **Lebar rentang lebih berguna daripada arahnya.** Rentang 95% di masa lalu memuat kurs sebenarnya 94,0% dari waktu.
- **Menggabungkan model volatilitas sedikit membantu.** Pada hari yang belum pernah dilihatnya, bobot dari galat masa lalu mendapat nilai 0,6322 (QLIKE, makin kecil makin baik), GARCH-t sendirian 0,6354, bobot XGBoost 0,6364, dan bobot sama rata 0,6390. XGBoost dilatih ulang tiap minggu dan dipakai hanya kalau menang, jadi sekarang belum dipakai.
- **Alarm datang bergerombol.** Selama 250 hari bursa terakhir, pada sembilan dari sepuluh hari ada 1 sampai 23 mata uang di luar batasnya, dengan median 5. Satu alarm adalah alasan untuk memeriksa, bukan kesimpulan.
- **Pada IDR/USD, arah alarm awal 2026 berubah.** Lima sinyal pada Januari sampai Maret adalah penguatan rupiah yang mendadak, empat sinyal pada April dan Mei adalah pelemahan mendadak.

## Cara membaca halaman

Situs ini dibuka dengan landing page. **Buka dashboard** membawa ke empat halaman: **Ringkasan**, **Jelajah**, **Bandingkan**, dan **Metodologi**. Di komputer, tiap halaman pas satu layar. Mata uang di **Jelajah** punya empat tab: **Hari ini**, **Control chart**, **Ramalan**, dan **Rincian**.

Label di bawah ini adalah label bahasa Indonesia. Tekan **EN** untuk bahasa Inggris.

| Di halaman | Artinya |
| :--- | :--- |
| **Denyut Mata Uang Dunia** dan bola dunia | Negara merah muda melemah terhadap dolar, negara ungu muda menguat. Warna yang kuat berarti mata uangnya di luar batas. |
| **Gerakan total** / **Bagian negara** | Mengganti isi bola dunia antara gerakan penuh dan bagian yang tidak dialami mata uang lain. |
| **Gerakan paling tidak biasa** | Mata uang diurutkan menurut besar kejutannya dalam SB, yaitu simpangan bakunya sendiri. |
| **Apakah hari ini tidak biasa?** | Garis tebal adalah hari ini, bidang berwarna adalah rentang normal, titik-titik adalah 20 hari bursa sebelumnya. |
| **Karena dolar, atau karena negaranya?** | Membagi gerakan hari ini menjadi bagian yang sama dengan mata uang lain dan sisanya. |
| **Control chart** | Satu titik per hari. Titik di luar garis putus-putus adalah sinyal. **CUSUM** dan **EWMA** menemukan pergeseran pelan. |
| **Ramalan** | Rentang yang mungkin menurut model yang dipilih. Semua model tetap ada di menu **Model**. |
| **Rincian**, lalu **Volatilitas** | Bobot tiap model volatilitas dan nilai tiap cara pembobotan. |

## Metode

**Data.** Kurs harian sekitar dua tahun dari [fawazahmed0/currency-api](https://github.com/fawazahmed0/exchange-api). Ini satu sumber gratis, bukan kurs acuan resmi. Kesalahan data satu hari diperbaiki dan dicatat di `data/data_anomalies.json`.

**Model ramalan.** ARIMA, ARIMA dengan GARCH-t atau GJR-GARCH-t, ETS, Theta, model local level (KFAS), ensemble bobot sama dari semuanya, dan kurs terakhir sebagai pembanding. Pengujian mingguan dengan 60 titik awal dan uji Diebold-Mariano menentukan apakah sebuah model boleh disarankan menggantikan kurs terakhir.

**Rentang.** Enam model volatilitas (konstan, EWMA, HAR, GARCH-t, GJR-GARCH-t, FIGARCH-t) digabung. Setiap minggu bobot XGBoost dan bobot galat masa lalu dinilai pada hari-hari yang disisihkan menurut waktu, lalu yang lebih baik dipakai.

**Pemantauan.** Model dipasang pada Phase I, lalu dikunci. Setiap hari sesudahnya dibandingkan dengan ramalan yang dibuat sehari sebelumnya (Phase II). Model dipasang ulang paling lama setelah 90 hari bursa atau saat ada structural break. Batasnya memperhitungkan ekor tebal. CUSUM, EWMA, EWMA adaptif, dan aturan Nelson memakai residual yang sama, dan kontrol false discovery menangani pengujian banyak mata uang sekaligus.

**Dolar atau negara.** Bagian dolar berasal dari komponen utama pertama semua mata uang mengambang lain. Sebuah mata uang tidak pernah dipakai untuk menjelaskan dirinya sendiri.

**Dicoba dan tidak dipakai.** Ridge dan gradient boosting di atas model AR(1) punya galat median sedikit lebih besar daripada AR(1) saja (0,5% dan 0,8%, 73 mata uang). Batas dari extreme value theory memberi tingkat alarm 0,43%, batas Student-t 0,37%, jadi batas yang lebih sederhana tetap dipakai.

## Keterbatasan

- Nilai tukar hampir seperti random walk, jadi jangan membaca garis ramalan sebagai tebakan arah.
- Kurs tetap tidak punya kejutan harian untuk dipantau, jadi tidak ada batasnya.
- Kurs yang jarang berubah bisa menunjukkan nilai SB yang sangat besar saat akhirnya bergerak.
- Ini alat statistik, bukan saran investasi.

## Penelitian yang mendasari

> Alfarizi, M. F., & Fadani, R. I. (2026). *Deteksi Sinyal Out-of-Control pada Peramalan Nilai Tukar Melalui Pendekatan ARIMA-Control Chart*. Seminar Nasional Statistika XIV, Departemen Statistika FMIPA Universitas Padjadjaran.

Makalah ini memasang ARIMA(0,1,3) dengan drift pada 148 kurs harian IDR/USD (1 Januari sampai 28 Mei 2026) dan menaruh residualnya di individuals chart. Hasilnya 9 sinyal pada dua simpangan baku dan tidak ada pada tiga. Semua tabel dan uji ada di [outputs/README.md](outputs/README.md) (bahasa Inggris).

![Control chart residual IDR/USD dengan batas dua dan tiga simpangan baku](outputs/figures/03_residual_ichart_dual_limits.png)

## Menjalankan di komputer sendiri

Kamu butuh R 4.4 atau lebih baru dan Python 3.10 atau lebih baru. Node 20 atau lebih baru hanya untuk tes halaman.

```bash
Rscript -e "install.packages(c('forecast','tseries','lmtest','rugarch','fracdiff','KFAS','changepoint','strucchange','xgboost','future','future.apply','testthat','ggplot2','scales','qcc','jsonlite'))"
python scripts/fetch_global_fx.py          # perbarui kurs
Rscript R/03_weekly_cv_benchmark.R         # mingguan: uji model ramalan
Rscript R/05_train_vol_weights.R           # mingguan: latih bobot volatilitas
Rscript R/02_global_fx_pipeline.R          # harian: model, pemantauan, JSON untuk halaman
python -m http.server 8000 --directory docs
```

Lalu buka <http://localhost:8000>. Kalau hanya ingin melihat halamannya, perintah terakhir sudah cukup.

Tes:

```bash
Rscript -e "testthat::test_dir('tests/testthat', stop_on_failure = TRUE)"
node --test tests/js/*.test.mjs
```

GitHub Actions menjalankan pembaruan harian pukul 02.00 UTC dan langkah mingguan setiap Minggu pukul 03.00 UTC. Data baru di-commit hanya kalau semua langkah dan tes lolos.

## Isi folder

```text
R/01_arima_control_chart.R     penelitian IDR/USD
R/02_global_fx_pipeline.R      proses harian untuk semua mata uang
R/03_weekly_cv_benchmark.R     uji mingguan model ramalan
R/05_train_vol_weights.R       pelatihan mingguan bobot volatilitas
R/lib/                         satu file per metode
data/                          kurs dan catatan dari tiap proses
docs/                          halaman, datanya, dan desain lama di docs/classic/
outputs/                       gambar dan tabel penelitian
tests/                         tes R dan JavaScript
```

## Penulis dan lisensi

Muhamad Fadhli Alfarizi ([portofolio](https://fadhlialfarizi.github.io), [LinkedIn](https://www.linkedin.com/in/fadhlialfarizi)). Kontributor: [Febrianggi](https://github.com/Febrianggi). Kode memakai [lisensi MIT](LICENSE); font, peta, dan library memakai lisensinya masing-masing yang disimpan di sampingnya.
