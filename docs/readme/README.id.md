<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · Bahasa Indonesia · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Ini ringkasan dalam bahasa Indonesia. Versi lengkap dan terbaru ada di [README bahasa Inggris](../../README.md).

_Tidak mampu membayar kursus bahasa Inggris, jadi saya membuatnya sendiri. Gratis, sumber terbuka, dan tidak pernah menghela napas soal “th” Anda. Peringatan: penilaiannya ketat._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Berkas lain dan checksum](https://github.com/pikann/engclaw/releases/latest)

![Tur Engclaw: latihan, shadowing, gim, IPA, kamus, percakapan, terjemahan, dan terjemahan cepat.](../media/tour.gif)

[Unduh video (MP4, 1080p, 74 detik)](../media/tour.mp4)

Engclaw adalah aplikasi desktop sumber terbuka (macOS, Windows, Linux) untuk berlatih pelafalan bahasa Inggris. Aplikasi menilai cara Anda mengucapkan kalimat dibanding acuan, bunyi demi bunyi, dan memungkinkan shadowing dengan video YouTube. Anda bisa belajar bahasa Inggris atau Mandarin (Tiongkok).

- **Latihan**: baca nyaring atau bicara bebas, lalu lihat bunyi, kata, dan intonasi yang perlu diperbaiki.
- **Shadowing**: ulangi kalimat dari video YouTube bertranskrip, atau uji diri dengan dikte.
- **Gim pelafalan**: selesaikan bab kata demi kata dan kumpulkan bintang.
- **Belajar IPA**: pelajari bunyi bahasa Inggris satu per satu, lewat telinga dan suara.
- **Kamus**: cari kata dengan IPA, akar, dan keluarga kata, lalu pelajari dengan kartu.
- **Terjemahan** (opsional): terjemahkan dengan beberapa pilihan, atau perbaiki kalimat, lewat penyedia AI Anda.
- **Percakapan** (opsional): bicara dengan agen AI lewat penyedia yang Anda atur.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Latihan" width="760"><br><sub><b>Latihan</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Belajar IPA" width="420"><br><sub><b>Belajar IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Masukan saat percakapan" width="420"><br><sub><b>Masukan saat percakapan</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Terjemahan" width="420"><br><sub><b>Terjemahan</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Kamus yang bisa diunduh" width="420"><br><sub><b>Kamus yang bisa diunduh</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Terjemahan cepat" width="760"><br><sub><b>Terjemahan cepat</b></sub></td>
  </tr>
</table>

## Cara kerja penilaian

Semuanya berjalan di komputer Anda: sebuah model mengenali bunyi rekaman, espeak-ng membuat bunyi yang diharapkan, keduanya dibandingkan dan setiap perbedaan ditandai. Skor dari 100 hanyalah bantuan, bukan ujian.

## Privasi

- Tanpa server, tanpa akun, tanpa telemetri.
- Rekaman, riwayat, dan pengaturan tersimpan di komputer Anda.
- Jaringan hanya dipakai bila perlu: model dari Hugging Face, video YouTube pilihan Anda, pemeriksaan pembaruan di GitHub (bisa dimatikan), gambar Wikimedia (bisa dimatikan), dan penyedia AI jika Anda atur.

## Persyaratan

|                     |                                                     |
| ------------------- | --------------------------------------------------- |
| **macOS**           | Hanya Apple Silicon (arm64)                         |
| **Windows / Linux** | x64                                                 |
| **Ruang disk**      | Sekitar 1,5 GB untuk model suara, ditambah aplikasi |
| **Memori**          | Disarankan RAM 8 GB atau lebih                      |

## Pemasangan

Unduh berkas untuk sistem Anda lewat tautan di atas. Saat pertama kali menilai, Engclaw menampilkan nama, ukuran, dan lisensi model serta bertanya sebelum mengunduh.

## YouTube

Mengambil teks dan audio di luar pemutar resmi dapat melanggar Ketentuan Layanan YouTube. Fitur ini hanya untuk penggunaan pribadi dan pendidikan, dan Anda bertanggung jawab atas pemakaiannya. Engclaw tidak berafiliasi dengan YouTube atau Google.

## Dokumentasi

- [Panduan pengguna](../user-guide.md) (English)
- [Berkontribusi](../../CONTRIBUTING.md) (English)

## Lisensi

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 atau lebih baru. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
