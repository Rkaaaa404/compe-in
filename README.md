# Compe-In 🏆

> **Platform Terpadu Pencarian, Pelacakan Linimasa, dan Asisten AI Kompetisi Teknologi di Indonesia.**

Compe-In membantu mahasiswa dan penggiat teknologi menemukan hackathon, CTF, kompetisi business case, UI/UX, dan data science, mengelola batch pendaftaran, mendeteksi bentrok jadwal secara otomatis, dan mengekstrak info panduan lomba menggunakan kecerdasan buatan.

---

## Fitur Utama

- 🔍 **Katalog & Pencarian Cepat**: Filter lomba berdasarkan kategori, jenjang (nasional/internasional), status ketersediaan, dan biaya.
- 📅 **Kalender Interaktif (WIB)**: Tampilan visual Bulanan, Mingguan, dan Agenda dengan zona waktu terpadu Asia/Jakarta (WIB / UTC+7).
- 📊 **Pelacak Linimasa & Gantt Chart Pribadi**: Pantau tahapan persiapan kompetisi yang Anda ikuti dan deteksi bentrok jadwal waktu nyata (*real-time attendance conflict detection*).
- ✨ **Smart Import (AI Extractor)**: Ekstraksi otomatis jadwal tahapan dan biaya lomba langsung dari URL atau teks panduan/caption medsos menggunakan Gemini AI dengan proteksi SSRF berlapis.
- 💬 **Asisten AI Terintegrasi**: Chatbot cerdas dengan akses ke database langsung untuk menjawab pertanyaan jadwal, rekomendasi lomba, dan status keikutsertaan.
- 🛡️ **Keamanan Tingkat Database (RLS)**: Otorisasi berbasis peran database (`public.is_admin()`), transaksi atomik untuk tahapan lomba, dan isolasi data pribadi.
- 🏆 **Hadiah & Ukuran Tim**: Catat total hadiah IDR, rincian penghargaan, dan batas anggota peserta; nilai yang belum diketahui tetap kosong, bukan nol.
- 👥 **Berbagi ke Beberapa Tim**: Gunakan tim di `/my` sebagai audiens kompetisi. Semua pengguna yang dapat melihat kompetisi boleh mengedit isinya; hanya pembuat/admin yang boleh mengubah audiens atau menghapusnya. Tautan saja tidak memberikan akses.
- 🔒 **Poster Privat**: Unggahan dilayani melalui sesi pengguna tanpa cache bersama. Hilangnya keanggotaan juga mencabut akses poster dan salinan proyek kompetisi khusus tim.

---

## Prasyarat & Menjalankan Proyek Lokal

### Prasyarat
- **Node.js**: v20.x atau v22.x (disarankan v22 LTS)
- **NPM**: v10+
- **Supabase CLI** (opsional untuk pengembangan database lokal dengan Docker)

### Instalasi & Menjalankan

```bash
# 1. Clone repositori & masuk ke direktori
cd compe-in

# 2. Pasang dependensi
npm ci

# 3. Buat file konfigurasi lingkungan (.env.local)
cp .env.example .env.local

# 4. Jalankan server pengembangan
npm run dev

# 5. Jalankan unit test
npm test
```

Aplikasi berjalan di [http://localhost:3000](http://localhost:3000).

---

## Konfigurasi Variabel Lingkungan (`.env.local`)

Salin dari `.env.example`:

| Variabel | Deskripsi | Wajib |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL endpoint proyek Supabase | Ya |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Kunci anon/publik Supabase | Ya |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Kunci API Google AI Studio (Gemini) | Ya (untuk fitur AI) |
| `GEMINI_API_KEY` | Fallback opsional untuk kunci Gemini | Opsional |

> **Catatan Keamanan**: Platform ini **tidak menggunakan** variabel `ADMIN_EMAIL`. Hak akses administrator dikelola langsung melalui role basis data (`public.users.role = 'admin'`).

### Pemeriksaan database lokal yang terisolasi

Jalankan Docker, lalu `npx supabase start` dan `npx supabase migration up --local`.
Untuk `npm run test:integration`, tetapkan **semua** `TEST_SUPABASE_URL`,
`TEST_SUPABASE_ANON_KEY`, dan `TEST_SUPABASE_SERVICE_ROLE_KEY` dari stack lokal
(`npx supabase status`). Helper pengujian menolak endpoint non-loopback dan tidak
menggunakan fallback kredensial aplikasi. Jangan cetak kunci atau gunakan proyek
produksi untuk fixture. Server pengembangan harus menggunakan URL/kunci publik
stack lokal yang sama. `npm test` menjalankan unit test; `npm run build` memeriksa
integrasi produksi setelah alur aplikasi dijalankan.

---

## Peta Direktori Workspace

```text
compe-in/
├── docs/
│   ├── architecture.md          # Spesifikasi teknis arsitektur, skema DB, RLS, dan alur data
│   └── deployment.md            # Panduan operasional deployment ke Vercel & Supabase
├── src/
│   ├── app/                     # Next.js 16 App Router (RSC, layouts, error boundary, loading)
│   │   ├── admin/               # Panel kurasi & audit kebaruan data kompetisi
│   │   ├── api/                 # Endpoint REST (competitions, my, chat, extract, refine)
│   │   ├── calendar/            # Halaman kalender interaktif
│   │   ├── competitions/        # Detail, penambahan (new), dan pengeditan kompetisi
│   │   ├── dashboard/           # Halaman utama pencarian dan kartu kompetisi
│   │   ├── my/                  # Halaman kompetisi saya & deteksi bentrok
│   │   ├── error.tsx            # Global application error boundary
│   │   └── proxy.ts             # Next.js 16 proxy network session boundary
│   ├── components/              # Komponen antarmuka modular
│   │   ├── admin/               # Admin dashboard client
│   │   ├── calendar/            # Calendar view & dialogs (native <dialog>)
│   │   ├── chat/                # Widget asisten AI mengambang
│   │   ├── competitions/        # Form kompetisi, SmartImportTab, StagesForm, JoinModal
│   │   ├── dashboard/           # Filter bar, grid kartu, upcoming deadline
│   │   ├── layout/              # Navbar, footer
│   │   ├── my/                  # MyCompetitions client & login prompt
│   │   └── timeline/            # Gantt timeline & deteksi bentrok visual
│   ├── lib/
│   │   ├── ai/                  # Provider Gemini, safe fetcher (SSRF defense), tools chatbot
│   │   ├── services/            # Logika bisnis (competitions, user-competitions, conflicts, errors)
│   │   ├── supabase/            # Client, server, proxy session handler, requireUser auth gate
│   │   ├── utils/               # dates (WIB converter), navigation (safeReturnPath), status, links
│   │   └── validators/          # Skema validasi Zod (competition, stage, drafts, AI payloads)
│   └── types/                   # Definisi tipe TypeScript
├── supabase/
│   └── migrations/              # Forward migrations 001–011 (audiences, project privacy, private posters)
└── tests/
    ├── unit/                    # Vitest behavior/boundary checks
    └── integration/             # Isolated local Supabase access and project lifecycle scenarios
```

---

## Dokumentasi Lanjutan

- 📐 **[Spesifikasi Arsitektur](docs/architecture.md)**: Rincian skema database, aturan transisi status kompetisi, proteksi SSRF, dan hierarki komponen.
- 🚀 **[Panduan Deployment](docs/deployment.md)**: Runbook peluncuran cloud Vercel (Hobby) + Supabase (Free Tier) dan penanganan pemulihan (*rollback*).
