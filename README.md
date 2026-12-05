# Compe-In 🏆

[![CI](https://github.com/Rkaaaa404/compe-in/actions/workflows/ci.yml/badge.svg)](https://github.com/Rkaaaa404/compe-in/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)

> **Platform Terpadu Pencarian, Pelacakan Linimasa, Pengingat Deadline, Link Hub Tim, dan Asisten AI untuk Kompetisi Teknologi di Indonesia.**

Compe-In adalah platform web modern yang dirancang untuk membantu mahasiswa, pengembang perangkat lunak, desainer, dan penggiat teknologi di Indonesia dalam menemukan, melacak, dan menjuarai berbagai kompetisi teknologi (Hackathon, Capture The Flag / CTF, Business Case, UI/UX Design, Data Science, dan kompetisi inovasi lainnya).

---

## 📌 Daftar Isi
1. [Latar Belakang & Masalah](#-latar-belakang--masalah)
2. [Target Pengguna (User Personas)](#-target-pengguna-user-personas)
3. [Fitur Unggulan](#-fitur-unggulan)
4. [Arsitektur Sistem & Spesifikasi Teknis](#-arsitektur-sistem--spesifikasi-teknis)
5. [Model Data & Skema Database](#-model-data--skema-database)
6. [Panduan Menjalankan Proyek Lokal](#-panduan-menjalankan-proyek-lokal)
7. [Konfigurasi Variabel Lingkungan (`.env.local`)](#-konfigurasi-variabel-lingkungan-envlocal)
8. [Pengujian & Verifikasi Mutu (QA)](#-pengujian--verifikasi-mutu-qa)
9. [Prinsip Rekayasa Penting untuk Pengembang & AI Assistant](#-prinsip-rekayasa-penting-untuk-pengembang--ai-assistant)
10. [Struktur Direktori Repositori](#-struktur-direktori-repositori)
11. [Dokumentasi Terkait](#-dokumentasi-terkait)
12. [Kontribusi](#-kontribusi)
13. [Lisensi](#-lisensi)

---

## 💡 Latar Belakang & Masalah

Di ekosistem teknologi Indonesia saat ini, informasi seputar kompetisi mahasiswa dan profesional tersebar secara terfragmentasi di berbagai kanal (Instagram feeds, poster brosur PDF, channel Discord, LinkedIn, dan website institusi yang berbeda-beda). Hal ini menimbulkan kendala nyata:

1. **Jadwal Bertingkat yang Membingungkan**: Kompetisi modern memiliki gelombang pendaftaran (Early Bird, Regular, Late), babak penyisihan (Preliminary, Semifinal), hingga babak final tatap muka (*onsite*) yang sulit dipantau secara manual.
2. **Bentrok Waktu Kehadiran (*Attendance Conflicts*)**: Sering kali peserta mendaftar beberapa lomba sekaligus tanpa menyadari bahwa jadwal final atau evaluasi wajib kedua lomba bertabrakan pada hari dan jam yang sama.
3. **Progres & Tautan Tim yang Tercecer**: Setelah mendaftar, peserta sulit mengingat posisi mereka (sudah submit? menunggu pengumuman?), deadline submisi terlewat, dan tautan tim (Drive, repository, Figma, form submisi, grup chat) tersebar di banyak chat.
4. **Ekstraksi Informasi yang Lambat**: Menginput rincian lomba dari poster/caption berformat panjang memakan waktu dan rentan salah ketik tanggal.

**Compe-In** menyelesaikan masalah ini dengan menyediakan satu portal terpusat: katalog terkurasi, zona waktu terstandardisasi WIB, deteksi bentrok otomatis, asisten AI interaktif dengan akses data langsung, status keikutsertaan per kompetisi, pengingat H-3 via Telegram, serta link hub per kompetisi untuk setiap tim.

---

## 👥 Target Pengguna (User Personas)

1. **Mahasiswa & Tech Hunters**: Mahasiswa aktif yang ingin membangun portofolio prestasi, mencari rekan setim, dan memastikan tidak ada deadline pendaftaran beasiswa/lomba yang terlewat.
2. **Tim Pengembang & Desainer Hackathon**: Kelompok kolaborator yang membutuhkan satu tempat untuk seluruh tautan kerja tim per kompetisi dan berbagi poster/panduan privat.
3. **Komunitas Kampus & Pembina Prestasi**: Organisasi mahasiswa (BEM/Himpunan) atau dosen pembina yang ingin mengkurasi serta membagikan kompetisi khusus bagi anggota internal tim mereka.
4. **Administrator & Kurator Katalog**: Pengelola sistem yang bertugas memverifikasi keabsahan informasi lomba, memperbarui tautan buku panduan, dan memastikan kebaruan data (*freshness audit*).

---

## 🚀 Fitur Unggulan

### 1. 🔍 Katalog Cerdas & Multi-Filter Real-time
- **Kategori Spesifik**: Hackathon, CTF, Business Case, UI/UX Design, Data Science, dan Other.
- **Jenjang & Biaya**: Filter Nasional vs Internasional, Gratis vs Berbayar (dengan deteksi biaya terendah dari *registration stages*).
- **Status Otomatis**: Transisi status dinamis (`upcoming`, `open`, `closing_soon`, `ongoing`, `unscheduled`, `ended`) dihitung langsung dari tanggal tahapan terkini.
- **Informasi Hadiah**: Menampilkan total hadiah tunai (IDR) atau label semantik penghargaan non-tunai (tiket akomodasi, piala resmi, voucher ujian sertifikasi internasional).

### 2. 📅 Kalender Interaktif Terpadu (WIB / UTC+7)
- **Tampilan Fleksibel**: Pilihan mode Bulanan (*Month*), Mingguan (*Week*), dan Agenda.
- **Bulan dengan Bar Lintas Tanggal**: Sel bertinggi tetap menyediakan dua jalur tahapan. Bar multi-hari tersambung sepanjang minggu tanpa pindah jalur; tahapan di jalur berikutnya dihitung oleh tombol `+N lainnya`, mulai dari tahapan ketiga yang bertumpuk. Jalur kosong pada tanggal yang lebih sepi tidak mempromosikan bar tersembunyi.
- **Kartu Tanggal Mengambang**: Tombol overflow membuka semua tahapan tanggal tersebut, termasuk dua bar yang terlihat, dalam kartu non-modal yang dibatasi viewport dan dapat di-scroll. Pita menunjukkan arah kelanjutan relatif terhadap tanggal terpilih; jadwal satu hari memakai titik warna. Mendukung keyboard, penutupan di luar kartu, dan pemulihan fokus setelah detail ditutup.
- **Hitungan per Tahapan**: Tanggal dan kelanjutan mengikuti WIB; tahapan berbeda dari kompetisi sama tetap dihitung terpisah. Filter diterapkan sebelum penempatan dan hitungan. Minggu tetap memakai bar lintas tanggal, Agenda tetap daftar lengkap dan menjadi tampilan awal mobile.
- **8 Kategori Tahapan**: Kode warna visual yang jelas untuk `registration`, `submission`, `evaluation`, `event`, `announcement`, `workshop`, `mentoring`, dan `networking`.
- **Detail Event Modal**: Inspeksi cepat nama kompetisi, batas waktu, status wajib hadir, dan tautan langsung ke halaman detail.

### 3. ⚠️ Deteksi Bentrok Jadwal Otomatis (*Attendance Conflict Scanner*)
- Sistem secara otomatis memindai seluruh kompetisi yang diikuti peserta (`/my`).
- Mengidentifikasi tumpang tindih waktu pada tahapan yang mensyaratkan kehadiran fisik/online wajib (`is_attendance_required = true`).
- Menghitung rentang waktu bentrok (*overlap interval*) dan memberikan peringatan visual sebelum peserta mendaftar ke lomba lain.

### 4. 🪄 Smart Import (AI Extractor Berbasis Gemini AI)
- Ekstraksi instan dari URL website resmi lomba atau dokumen/caption teks media sosial.
- Menghasilkan struktur data valid: nama, penyelenggara, kategori, jenjang, rincian hadiah, ukuran tim, serta tahapan lengkap beserta tanggal mulai & selesai.
- **Proteksi SSRF Berlapis**: Menggunakan validasi IP publik (`ipaddr.js`), pemblokiran jaringan privat/lokal (RFC 1918, link-local, loopback, cloud metadata), *DNS pinning*, dan limitasi byte stream 1 MiB.

### 5. 🤖 Asisten AI Terintegrasi (Grounding Database Langsung)
- Chatbot cerdas bertenaga Google Gemini yang dapat diajak berdiskusi di pojok kanan bawah aplikasi.
- Dilengkapi alat bantu (*tool-calling*) langsung ke database dengan otorisasi berbasis sesi pengguna:
  - `searchCompetitions`: Pencarian lomba berdasarkan minat, kategori, atau jenjang.
  - `getCompetitionDetail`: Membaca detail lengkap dan timeline kompetisi tertentu.
  - `getUserJoinedCompetitions`: Mengecek status lomba yang telah diikuti pengguna.
  - `getUpcomingDeadlines`: Mengingatkan batas waktu terdekat yang perlu diselesaikan.
- **Kemampuan agen** (semua aksi tulis lewat kartu konfirmasi; AI tidak pernah mengubah data sendiri):
  - **Aksi**: ikuti / berhenti ikuti lomba, ubah status progres, ubah babak aktif, nyalakan/matikan pengingat Telegram. Tombol "Konfirmasi" memanggil API yang sama dengan UI biasa memakai sesi pengguna. Kartu diberi *nonce* per respons sehingga teks dari model atau data sumber tidak bisa memalsukan kartu.
  - **Smart import**: tempel link atau lampirkan poster lomba → draf kompetisi → "Buka di form" untuk ditinjau sebelum disimpan.
  - **Perencana mingguan** (`getWeeklyPlan`): agenda 7 hari WIB yang dihitung deterministik, lalu model menyusun prioritasnya.
  - **Rekomendasi personal** (`recommendCompetitions`): skor dari riwayat minat, jendela pendaftaran, biaya, hadiah, dan bentrok jadwal, lengkap dengan alasan.
  - **Tanya guidebook** (`askGuidebook`): membaca guidebook resmi (PDF hingga 10 MB atau halaman web, termasuk tautan Google Drive) dan menjawab dengan kutipan.
  - **Asisten tim** (`getTeamOverview`, `proposeAddHubLink`): ringkasan anggota, link hub, dan deadline tim, serta menambah link ke hub.

### 6. 🏷️ Status Keikutsertaan, Babak Aktif & Pengingat Telegram
- **Status & Babak Aktif per kompetisi** di `/my`: 7 status ringkas (`Tertarik` → `Sudah Mendaftar` → `Sudah Submit` → `Lolos ke Tahap Berikutnya` → `Juara / Menang` / `Belum Lolos` / `Mengundurkan Diri`) dilengkapi pemilih **Babak Aktif** (`current_stage_id`) untuk lomba multi-tahap (mis. Top 60 → Top 30 → Final), aksi cepat `✓ Lolos` / `✗ Belum Lolos`, serta filter Aktif / Menunggu / Selesai. Lomba berstatus selesai otomatis dikecualikan dari deteksi bentrok jadwal (yang juga hanya menampilkan bentrok saat ini hingga mendatang).
- **Bot Telegram Harian (H-3 s.d. H-0)**: Pengguna menghubungkan akun melalui tautan *deep link* sekali pakai (token 15 menit, disimpan sebagai hash SHA-256) dan dapat mengecek status tautan langsung dari `/my`. Setiap hari pukul 00:00 WIB, `pg_cron` memanggil Edge Function `telegram-reminders` yang mengirim:
  - hitung mundur harian **H-3 hingga H-0 deadline submisi** hingga status berubah dari `Tertarik` / `Sudah Mendaftar` / `Lolos ke Tahap Berikutnya`;
  - hitung mundur harian **H-3 hingga H-0 penutupan pendaftaran** selama status masih `Tertarik`;
  - pengingat **Hari Ini Pengumuman (H-0)** untuk kompetisi yang belum selesai; tahap sebelum `current_stage_id` otomatis dilewati.
- Setiap pengingat dicatat per `(pengguna, tahap, jenis, tanggal WIB)` di `telegram_daily_reminder_log` agar tidak terkirim ganda pada hari yang sama; perintah bot `/status`, `/stop`, `/resume` tersedia. Seluruh akses lintas pengguna berjalan di Supabase (Edge Function + `service_role`), bukan di Vercel.
- **Digest Mingguan**: setiap Senin pukul 00:00 WIB bot mengirim agenda 7 hari (deadline dan tahap yang dimulai, ditandai bila wajib hadir), dicatat di `telegram_weekly_digest_log` agar hanya terkirim sekali per minggu.
- **Impor Lomba via Bot (khusus admin)**: admin mengirim link Instagram, link website lomba, atau foto/screenshot poster (album carousel didukung, lalu tekan **Proses**). Gemini mengekstrak **semua** lomba di sumber itu, lalu menelusuri lebih dalam: link di caption, URL yang tercetak di poster, **QR code**, link bio akun IG (termasuk linktree dkk.), subhalaman situs penyelenggara yang mirip nama lomba, dan bila belum ketemu **Google Search** (Gemini grounding). Halaman/guidebook PDF yang terbukti membahas lomba & edisi yang sama dipakai untuk melengkapi data. Setelah itu satu putaran *crosscheck* hemat token membandingkan draf dengan sumber yang sama dan hanya mengembalikan daftar koreksi (resolusi gambar rendah; putaran kedua hanya jika ragu). Bot mengirim kartu per lomba (tahap & tanggal WIB, peringatan duplikat) dengan tombol **Simpan / Lewati / Simpan semua**; tidak ada yang tersimpan tanpa konfirmasi. Ekstraksi berjalan di route server-to-server `/api/internal/telegram-extract` (menjawab 202 lalu memproses di `after()` dan mengirim hasil balik ke `telegram-webhook`, sehingga tidak terkena batas waktu Edge Function); penyimpanan memakai RPC `create_competition_as` (service role, verifikasi admin). Post Instagram dibaca oleh worker `ig-fetch` di VM (`deploy/ig-fetch`); bila Instagram menolak, bot meminta screenshot.

### 7. 🔗 Tim & Link Hub per Kompetisi
- **Workspace Personal & Tim** (`/workspaces`): undangan berbasis token hash berwaktu kedaluwarsa (`/invite`), peran Pemilik / Editor / Pengamat, transfer kepemilikan, dan audiens kompetisi khusus tim.
- **Link Hub** (`/workspaces/[id]/competitions/[competitionId]`): halaman ala linktree berisi seluruh tautan tim untuk satu kompetisi — Drive, repository, desain, dokumen, form submisi, dan grup komunikasi — lengkap dengan kategori, salin cepat, dan pengurutan. Tautan resmi kompetisi (website, guidebook, Instagram) ditampilkan di bagian atas.
- **Hak akses**: anggota workspace dapat membaca; pemilik dan editor dapat mengelola. Semua akses juga mensyaratkan pengguna masih dapat melihat kompetisi (aturan audiens & katalog terbatas), sehingga pencabutan keanggotaan langsung menutup akses.

### 8. 👥 Kompetisi Khusus Tim & Poster Privat Aman
- Opsi visibilitas: `public` (dapat diakses seluruh pengguna terdaftar) atau `teams` (hanya dapat dilihat oleh anggota workspace tim yang dipilih).
- Hak edit kolaboratif: Semua anggota tim audiens dapat memperbarui konten deskripsi dan tahapan, sedangkan hak ganti audiens atau hapus tetap eksklusif milik pembuat (*creator*) atau admin.
- **Penyimpanan Poster Privat**: Berkas poster diunggah ke *private bucket* Supabase Storage (`competition-posters`). Aliran berkas dilayani melalui endpoint `/api/posters/[...path]` dengan verifikasi RLS database dan *header* `Cache-Control: private, no-store`. Pencabutan keanggotaan tim secara otomatis memutus akses terhadap poster dan link hub privat.

### 9. 🛡️ Panel Admin & Kurasi Data
- Dashboard moderasi khusus bagi akun dengan role `admin` di database.
- Indikator kesegaran data (*staleness check*): Lomba yang belum diverifikasi selama >30 hari diberi tanda peringatan agar ditinjau ulang.
- Verifikasi kurasi satu klik untuk memperbarui cap waktu `last_verified_at`.
- **Manajemen Pengguna** (tab *Pengguna*): cari pengguna, jadikan/cabut admin (admin tidak bisa mencabut dirinya sendiri), dan tambahkan pengguna langsung ke tim sebagai editor/viewer tanpa kode undangan.
- **Manajemen Tim** (tab *Tim*): lihat semua tim dan buat tim baru untuk pengguna mana pun sebagai owner.
- Saat membuat/mengedit kompetisi *Khusus tim*, admin dapat memilih tim mana pun sebagai audiens (pengguna biasa hanya tim yang diikutinya).

---

## 🏗️ Arsitektur Sistem & Spesifikasi Teknis

Compe-In dibangun menggunakan arsitektur modern berkinerja tinggi yang mengutamakan keamanan dan integritas transaksi:

```mermaid
graph TB
    subgraph Client ["Client Browser"]
        UI["React 19 Interactive UI\n(Dashboard, Forms, Calendar, Link Hub, Chatbot)"]
    end

    subgraph Edge ["Next.js 16 App Router (Node.js Serverless)"]
        RSC["Server Components (RSC)\nData Fetching Terisolasi"]
        API["Route Handlers (/api/*)\nInput Validation (Zod v4)"]
        SSRF["Safe Source Fetcher\n(DNS Pinning & ipaddr.js)"]
        AI_SVC["AI Engine (Vercel AI SDK)\nStreaming & Tool-Calling"]
    end

    subgraph Cloud ["Supabase Platform (Singapore ap-southeast-1)"]
        AUTH["Supabase Auth (Google OAuth)"]
        PG[("PostgreSQL 17 Database\nRow Level Security (RLS)\nAtomic Security Definer RPCs")]
        STORAGE["Supabase Storage\n(Private competition-posters Bucket)"]
    end

    subgraph LLM ["Google AI Studio"]
        GEMINI["Gemini 2.5 Flash / 1.5 Pro"]
    end

    UI -- "Google OAuth Login" --> AUTH
    UI -- "Akses Halaman & Data" --> RSC
    UI -- "Mutasi & Ekstraksi" --> API
    RSC -- "Cookie-Scoped Auth Query" --> PG
    API -- "Atomic RPCs" --> PG
    API -- "Otorisasi Berkas Poster" --> STORAGE
    API -- "Ekstraksi URL Aman" --> SSRF
    API -- "Chat & Ekstraksi AI" --> AI_SVC
    AI_SVC -- "Model Inference" --> GEMINI
    AI_SVC -- "Database Tools" --> PG
```

### Ringkasan Lapisan Teknologi (Tech Stack)

| Lapisan | Teknologi | Versi | Justifikasi & Peran |
|---|---|---|---|
| **Frontend Core** | Next.js App Router | 16.3.7 | Server Components untuk kecepatan katalog, layout caching, asynchronous cookies & params. |
| **UI Library** | React | 19.2.8 | Primitif reaktif modern, transisi halus, `<dialog>` native untuk aksesibilitas modal. |
| **Styling** | Tailwind CSS | 4.x | Utilitas CSS modern performan tinggi, dukungan CSS variables native (`--gantt-label-w`). |
| **Database** | PostgreSQL (Supabase) | 17.x | Transaksi atomik PL/pgSQL, Row Level Security (RLS), constraint integritas composite FK. |
| **Autentikasi** | Supabase SSR Auth | 0.12.7 | Google OAuth 2.0 terpadu, validasi return URL aman (`safeReturnPath`) tanpa open-redirect. |
| **Penyimpanan Berkas**| Supabase Storage | 2.x | Bucket privat dengan Storage RLS terikat tabel kepemilikan poster dan audiens tim. |
| **Kecerdasan Buatan** | Vercel AI SDK + Google Gemini | 7.x | Provider terpadu di `src/lib/ai/provider.ts` untuk streaming multi-turn dan ekstraksi JSON. |
| **Validasi Skema** | Zod | 4.x (`zod/v4`) | Validasi data input ketat di API dan form klien dengan error reporting multibahasa. |
| **Pengujian** | Vitest | 3.2.7 | Unit testing cepat dan isolasi skenario integrasi end-to-end. |

---

## 🗄️ Model Data & Skema Database

Database PostgreSQL Compe-In menggunakan 11 tabel relasional dengan penegakan integritas referensial dan RLS:

```mermaid
erDiagram
    users {
        uuid id PK "references auth.users"
        text email "hanya terbaca oleh pemilik/admin"
        text full_name
        text avatar_url
        text role "user | admin (diubah via Panel Admin atau DB)"
        timestamptz created_at
    }

    competitions {
        uuid id PK
        uuid created_by FK "→ users.id"
        text name "Nama resmi kompetisi"
        text slug UK "URL slug unik"
        text description "Deskripsi lengkap & panduan"
        text category "hackathon | ctf | business_case | ui_ux | data_science | other"
        text level "national | international"
        text organizer "Penyelenggara acara"
        text website_url
        text guidebook_url
        text source_url
        text contact_url
        text image_path "Kunci objek storage privat atau URL publik"
        numeric prize_pool_idr "Total hadiah nominal IDR"
        text prize_details "Rincian reward tunai & fasilitas non-tunai"
        integer team_size_min "Batas minimal anggota tim"
        integer team_size_max "Batas maksimal anggota tim"
        text visibility "public | teams"
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_verified_at "Waktu verifikasi kurator"
    }

    stages {
        uuid id PK
        uuid competition_id FK "→ competitions.id"
        text name "Nama babak / gelombang"
        text type "registration | submission | evaluation | event | announcement | workshop | mentoring | networking"
        boolean is_attendance_required "Wajib hadir (memicu deteksi bentrok)"
        timestamptz start_date "Waktu mulai (UTC)"
        timestamptz end_date "Waktu selesai (UTC)"
        boolean is_free "Bebas biaya pendaftaran"
        integer price_idr "Biaya pendaftaran (0 jika free)"
        text price_note "Catatan harga (e.g. per orang/tim)"
        integer sort_order "Urutan tampilan tahapan"
    }

    user_competitions {
        uuid id PK
        uuid user_id FK "→ users.id"
        uuid competition_id FK "→ competitions.id"
        uuid registered_stage_id FK "→ stages(id, competition_id)"
        uuid current_stage_id FK "→ stages.id"
        integer fee_paid_idr "Biaya aktual yang telah dibayar"
        text notes "Catatan pribadi peserta"
        text progress_status "interested | registered | submitted | advanced | won | not_selected | withdrawn"
        timestamptz status_updated_at
        timestamptz joined_at
    }

    workspaces {
        uuid id PK
        text name "Nama workspace"
        text kind "personal | team"
        uuid owner_id FK "→ users.id"
        bigint revision "Optimistic concurrency counter"
        timestamptz created_at
    }

    workspace_members {
        uuid workspace_id PK,FK "→ workspaces.id"
        uuid user_id PK,FK "→ users.id"
        text role "editor | viewer"
        timestamptz joined_at
    }

    competition_audiences {
        uuid competition_id PK,FK "→ competitions.id"
        uuid workspace_id PK,FK "→ workspaces.id"
    }

    link_hubs {
        uuid id PK
        uuid workspace_id FK "→ workspaces.id"
        uuid competition_id FK "→ competitions.id"
        uuid created_by FK "→ users.id"
    }

    link_hub_items {
        uuid id PK
        uuid hub_id FK "→ link_hubs.id"
        text label "Judul tautan"
        text url "http(s) saja"
        text category "drive | repo | design | doc | submission | communication | other"
        integer sort_order
    }

    telegram_links {
        uuid user_id PK,FK "→ users.id"
        bigint chat_id "Unik"
        boolean reminders_enabled
    }

    telegram_daily_reminder_log {
        uuid user_id PK,FK "→ users.id"
        uuid stage_id PK,FK "→ stages.id"
        text kind PK "submission | registration | announcement"
        date sent_on PK "Tanggal WIB pengiriman"
    }

    competition_poster_bindings {
        text object_path PK "Path objek storage"
        uuid competition_id PK,FK "→ competitions.id"
    }

    users ||--o{ competitions : "membuat"
    users ||--o{ user_competitions : "mengikuti"
    competitions ||--o{ stages : "memiliki"
    competitions ||--o{ user_competitions : "diikuti"
    stages ||--o| user_competitions : "tahap_terdaftar"
    workspaces ||--|{ workspace_members : "anggota"
    workspaces ||--o{ competition_audiences : "audiens_tim"
    competitions ||--o{ competition_audiences : "ditargetkan_ke"
    workspaces ||--o{ link_hubs : "memiliki_link_hub"
    competitions ||--o{ link_hubs : "dikumpulkan_di"
    link_hubs ||--o{ link_hub_items : "berisi"
    users ||--o| telegram_links : "terhubung_telegram"
    stages ||--o{ telegram_daily_reminder_log : "pengingat_terkirim"
    competitions ||--o{ competition_poster_bindings : "mengunci_poster"
```

---

## 💻 Panduan Menjalankan Proyek Lokal

### Prasyarat
- **Node.js**: Versi `20.x` atau `22.x` (sangat disarankan `v22.x LTS`).
- **NPM**: Versi `10+`.
- **Akun Supabase**: Proyek Supabase aktif (Free Tier cukup).
- **Akun Google AI Studio**: Kunci API Gemini untuk fitur ekstraksi dan chatbot.

### Langkah-langkah Instalasi

```bash
# 1. Kloning repositori
git clone https://github.com/Rkaaaa404/compe-in.git
cd compe-in

# 2. Pasang dependensi secara bersih
npm ci

# 3. Buat file konfigurasi lingkungan lokal
cp .env.example .env.local

# 4. Buka .env.local dan isi kredensial Supabase serta Google Gemini Anda
# (Lihat tabel variabel lingkungan di bawah)

# 5. Jalankan server pengembangan lokal
npm run dev

# 6. Buka peramban di http://localhost:3000
```

---

## 🔐 Konfigurasi Variabel Lingkungan (`.env.local`)

Salin dari `.env.example` ke `.env.local`:

| Nama Variabel | Wajib | Keterangan & Lokasi Mendapatkan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Ya** | URL endpoint proyek Supabase (`https://<project-ref>.supabase.co`). Didapatkan di Supabase Dashboard → Settings → API. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Ya** | Kunci anon/publik Supabase. Didapatkan di Supabase Dashboard → Settings → API. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | **Ya** | Kunci API Google AI Studio untuk Gemini. Dapatkan di [aistudio.google.com](https://aistudio.google.com/). |
| `GEMINI_API_KEY` | Opsional | Kunci cadangan jika nama variabel standar tidak tersedia. |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Opsional | Username bot Telegram (tanpa `@`) untuk tombol "Hubungkan Telegram". Secret bot disimpan sebagai secret Edge Function Supabase, bukan di `.env.local` — lihat `docs/deployment.md`. |
| `TELEGRAM_IMPORT_SECRET` | Opsional | Secret bersama (min. 16 karakter) antara Edge Function `telegram-webhook` dan route `/api/internal/telegram-extract`. Tanpa ini impor via bot nonaktif (401). |
| `IG_FETCH_URL` / `IG_FETCH_SECRET` | Opsional | Endpoint dan bearer worker `ig-fetch` (lihat `deploy/ig-fetch/README.md`) untuk membaca post Instagram. |
| `AI_VERIFY_MODEL` | Opsional | Model Gemini untuk putaran crosscheck impor (default `gemini-2.5-flash`). |

> ⚠️ **PENTING — Keamanan Variabel**:
> - **Jangan gunakan `ADMIN_EMAIL`**: Hak administrator tidak ditentukan oleh env var, melainkan kolom role di database (`public.users.role = 'admin'`).
> - **Jangan pernah membocorkan `service_role` key**: Kunci service role Supabase **dilarang** dimasukkan ke dalam `.env.local` atau Vercel Environment Variables. Aplikasi bekerja secara ketat menggunakan session-scoped client dengan RLS database.

### Bootstrap Akun Admin Pertama Kali
Setelah Anda berhasil login pertama kali menggunakan Google OAuth:
1. Masuk ke **Supabase Dashboard** → **SQL Editor**.
2. Jalankan perintah SQL berikut:
   ```sql
   UPDATE public.users SET role = 'admin' WHERE email = 'email-google-anda@gmail.com';
   ```
3. Akun Anda kini memiliki akses ke halaman kurasi `/admin`. Admin berikutnya cukup dipromosikan dari tab **Pengguna**.

---

## 🧪 Pengujian & Verifikasi Mutu (QA)

Repositori ini memelihara pengujian ketat untuk menjamin stabilitas fungsional:

```bash
# Menjalankan seluruh Unit Tests (Vitest)
npm test

# Menjalankan pemeriksaan tipe TypeScript tanpa kompilasi berkas
npx tsc --noEmit

# Menjalankan build produksi Next.js (mengecek bundling & rendering)
npm run build

# Menjalankan linter kode
npm run lint

# Menjalankan Integration Tests terisolasi (memerlukan stack lokal Supabase Docker)
npm run test:integration
```

> **Catatan Pengujian Integrasi**: Helper pengujian integrasi menolak koneksi ke URL non-loopback dan tidak menggunakan fallback kredensial aplikasi. Jalankan `npx supabase start` terlebih dahulu untuk menjalankan `npm run test:integration`.

---

## ⚙️ Prinsip Rekayasa Penting untuk Pengembang & AI Assistant

Bagi model AI (Gemini, Claude, GPT) maupun pengembang perangkat lunak yang mengedit kode di proyek ini, **wajib mematuhi konvensi arsitektur berikut**:

1. **Aturan Waktu & Tanggal (UTC vs WIB)**:
   - Di database PostgreSQL, semua tanggal disimpan dalam format **UTC ISO 8601** (`timestamptz`).
   - Di antarmuka (Kalender, Gantt, Form, Notifikasi, Kartu), semua tanggal **wajib dikonversi dan ditampilkan dalam Waktu Indonesia Barat (WIB / `Asia/Jakarta`, UTC+7)** menggunakan helper di `src/lib/utils/dates.ts` (`formatDate`, `formatDateTime`, `toDateTimeInput`, `fromDateTimeInput`).
   - Jangan pernah menampilkan jam mentah UTC kepada pengguna.
2. **Keamanan Autentikasi Supabase**:
   - Gunakan selalu helper `requireUser()` untuk endpoint API dan `requirePageUser()` untuk Server Components.
   - Jangan pernah membuat singleton Supabase client atau menggunakan service-role client untuk operasi pengguna. Semua query harus terikat pada token sesi peramban pemanggil agar RLS berfungsi.
3. **Integritas Mutasi Transaksional**:
   - Penambahan dan pembaruan kompetisi beserta seluruh tahapannya dilakukan secara atomik melalui PostgreSQL Stored Procedure (`write_competition_stages` / RPC).
   - Jangan pernah menyisipkan data tahap secara terpisah dari kompetisinya untuk menghindari data *orphaned*.
4. **Validasi Input Ketat**:
   - Semua data mutasi wajib divalidasi oleh skema Zod di `src/lib/validators/`.
   - Angka nominal hadiah `prize_pool_idr` adalah bilangan bulat positif IDR. Untuk hadiah mata uang asing atau non-tunai, simpan `prize_pool_idr = null` dan masukkan rincian lengkapnya ke `prize_details`.
5. **Pertahanan Ekstraksi SSRF**:
   - Layanan ekstraksi AI (`/api/extract`) dilarang membuka alamat IP privat, intranet, atau cloud metadata (`169.254.169.254`). Validasi dilakukan sebelum koneksi soket menggunakan `ipaddr.js` dan *pinned DNS lookup*.
6. **Next.js 16 Asynchronous APIs**:
   - `params` dan `searchParams` pada Server Components serta akses cookie adalah asynchronous (`await params`, `await cookies()`).

---

## 📂 Struktur Direktori Repositori

```text
compe-in/
├── docs/
│   ├── architecture.md           # Spesifikasi teknis arsitektur, RLS, status state-machine, dan RPC
│   └── deployment.md             # Runbook deployment cloud (Vercel & Supabase) serta recovery
├── src/
│   ├── app/                      # Next.js 16 App Router
│   │   ├── admin/                # Halaman kurasi & audit kebaruan data kompetisi (Admin role)
│   │   ├── api/                  # Route Handlers REST API
│   │   │   ├── competitions/     # CRUD kompetisi, pencarian, dan verifikasi admin
│   │   │   ├── extract/          # Smart import AI dari URL/teks dengan SSRF defense
│   │   │   ├── chat/             # Chatbot streaming AI dengan database tools
│   │   │   ├── my/               # Pelacakan kompetisi saya & deteksi bentrok jadwal
│   │   │   ├── posters/          # Pengiriman berkas poster privat dengan Storage RLS
│   │   │   ├── link-hubs/        # Item link hub: tambah, ubah, hapus, urutkan
│   │   │   ├── telegram/         # Tautan deep link, toggle & putus Telegram
│   │   │   └── workspaces/       # API workspace, anggota, undangan, dan pembuatan link hub
│   │   ├── calendar/             # Halaman kalender interaktif (Month, Week, Agenda)
│   │   ├── competitions/         # Detail lomba (/competitions/[slug]), buat baru, dan edit
│   │   ├── dashboard/            # Halaman utama pencarian dan daftar kartu kompetisi
│   │   ├── invite/               # Halaman klaim undangan workspace tim
│   │   ├── login/                # Halaman autentikasi Google OAuth
│   │   ├── my/                   # Kompetisi saya: status, timeline, bentrok, pengingat Telegram
│   │   ├── workspaces/           # Daftar tim, halaman tim, dan link hub per kompetisi
│   │   ├── layout.tsx            # Root layout aplikasi (Navbar, Footer, Providers)
│   │   └── proxy.ts              # Next.js 16 proxy network session refresh
│   ├── components/               # Komponen antarmuka modular
│   │   ├── admin/                # Client table kurasi dan audit kebaruan
│   │   ├── calendar/             # Kalender bulanan/mingguan & modal event
│   │   ├── chat/                 # Widget floating chatbot AI
│   │   ├── competitions/         # Form kompetisi, SmartImportTab, StagesForm, JoinModal
│   │   ├── dashboard/            # Filter bar, status pills, grid kartu kompetisi
│   │   ├── layout/               # Navbar responsif, UserNav, ThemeToggle
│   │   ├── link-hubs/            # Halaman link hub, daftar hub tim, kartu hub di detail lomba
│   │   ├── my/                   # Daftar kompetisi saya & kartu pengingat Telegram
│   │   ├── timeline/             # Visual timeline pelacakan tahapan lomba
│   │   └── workspaces/           # Dialog pengaturan workspace, daftar anggota, token invite
│   ├── lib/
│   │   ├── ai/                   # Inisialisasi provider Google Gemini, SSRF fetcher, dan tools
│   │   ├── services/             # Logika bisnis domain (competitions, workspaces, link-hubs, telegram, conflicts)
│   │   ├── supabase/             # Client browser, server RSC, middleware proxy, requireUser
│   │   ├── utils/                # dates (WIB converter), competitions, posters, status
│   │   └── validators/           # Skema validasi Zod (competition, stages, workspaces, link-hubs, AI)
│   └── types/                    # Definisi antarmuka TypeScript terpusat
├── supabase/
│   ├── functions/                # Edge Functions telegram-webhook & telegram-reminders (Deno)
│   └── migrations/               # Forward SQL Migrations 001–028 (skema, RLS, RPCs, audiences, link hub, Telegram, impor bot)
└── tests/
    ├── unit/                     # Unit testing algoritma status, tanggal, dan validator
    └── integration/              # Skenario pengujian akses database lokal terisolasi
```

---

## 📚 Dokumentasi Terkait

Untuk pemahaman teknis lebih mendalam, baca dokumen spesifikasi berikut:
- 📐 **[Spesifikasi Arsitektur Lengkap (`docs/architecture.md`)](docs/architecture.md)**: Detail teknis skema tabel, State Machine Status Kompetisi, Kamus Stored Procedure / RPC, alur pengingat Telegram, dan Protokol Pertahanan SSRF.
- 🚀 **[Runbook Deployment & Operasional (`docs/deployment.md`)](docs/deployment.md)**: Panduan rilis produksi bertahap ke Vercel dan Supabase, checklist smoke test sebelum rilis, dan mitigasi *disaster recovery* / *rollback*.
- 🤖 **[Aturan Agen & Disiplin Rekayasa (`AGENTS.md`)](AGENTS.md)**: Panduan perilaku agen otomatis, pemeliharaan kode bersih, dan larangan halusinasi dependensi.

---

## 🤝 Kontribusi

Ide fitur, laporan bug, dan pull request sangat diterima! Baca **[`CONTRIBUTING.md`](CONTRIBUTING.md)** untuk cara menyiapkan lingkungan lokal, alur branch & PR, dan cara mengusulkan fitur. Celah keamanan dilaporkan secara privat sesuai **[`SECURITY.md`](SECURITY.md)**.

---

## 📄 Lisensi

Copyright (C) 2026 Rkaaaa404 dan kontributor Compe-In.

Proyek ini dilisensikan di bawah **[GNU Affero General Public License v3.0](LICENSE)** (AGPL-3.0-only). Anda bebas memakai, mempelajari, memodifikasi, dan mendistribusikan ulang kode ini, termasuk untuk keperluan komersial, **dengan syarat** setiap versi modifikasi yang didistribusikan *atau dijalankan sebagai layanan jaringan* (misalnya situs web) wajib membuka kode sumbernya di bawah lisensi yang sama.
