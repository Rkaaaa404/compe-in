# Berkontribusi ke Compe-In

Terima kasih sudah mau ikut membangun Compe-In! Panduan ini menjelaskan cara mengusulkan ide, menyiapkan lingkungan lokal, dan mengirim perubahan.

## Punya ide fitur?

1. Cek [Issues](https://github.com/Rkaaaa404/compe-in/issues) dulu, mungkin idenya sudah ada.
2. Kalau belum ada, buka issue baru dengan template **Usulan Fitur**. Ceritakan masalahnya, siapa yang terbantu, dan gambaran solusinya. Sketsa atau screenshot sangat membantu.
3. Kita diskusikan di issue tersebut. Setelah disepakati, siapa pun boleh mengerjakannya. Tulis komentar dulu supaya tidak ada yang mengerjakan hal yang sama.

Bug dilaporkan dengan template **Laporan Bug**. **Celah keamanan jangan dilaporkan di issue publik.** Ikuti [`SECURITY.md`](SECURITY.md).

## Menyiapkan lingkungan lokal

Langkah dasarnya (Node.js, `npm ci`, `.env.local`, `npm run dev`) ada di README bagian [Panduan Menjalankan Proyek Lokal](README.md#-panduan-menjalankan-proyek-lokal).

**Kredensial production tidak pernah dibagikan.** Setiap kontributor memakai layanan miliknya sendiri. Semuanya bisa memakai tier gratis:

1. **Supabase**: buat project gratis sendiri di [supabase.com](https://supabase.com), lalu terapkan semua migrasi di `supabase/migrations/` secara berurutan:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-project-kamu>
   npx supabase db push
   ```
2. **Login Google**: aplikasi hanya mendukung login Google. Aktifkan provider Google di project Supabase-mu dengan mengikuti [`docs/deployment.md`](docs/deployment.md) langkah 1–2. Untuk lokal, cukup `http://localhost:3000` sebagai origin dan `http://localhost:3000/auth/callback` sebagai redirect.
3. **Mode invite-only**: aplikasi defaultnya hanya menerima email yang terdaftar. Sebelum login pertama, jalankan perintah berikut di SQL Editor Supabase-mu:
   ```sql
   insert into public.allowed_emails (email, note) values ('email-kamu@gmail.com', 'Dev lokal');
   ```
   Setelah login, jadikan akunmu admin dengan perintah di README bagian *Bootstrap Akun Admin*.
4. **Gemini**: buat API key gratis di [aistudio.google.com](https://aistudio.google.com/) untuk fitur Smart Import dan asisten AI.
5. Fitur Telegram dan `ig-fetch` bersifat opsional. Variabelnya boleh dikosongkan.

> Jangan pernah meng-commit `.env.local` atau key apa pun. File itu sudah di-gitignore. Kalau tidak sengaja ter-push, segera beri tahu maintainer supaya key-nya di-rotate.

## Alur kerja

1. **Collaborator** membuat branch langsung di repo ini. **Kontributor lain** fork repo ini dulu.
2. Buat branch dari `main` yang terbaru:
   ```bash
   git switch main && git pull
   git switch -c feat/nama-fitur      # atau fix/..., docs/..., refactor/...
   ```
3. Buat commit kecil dan fokus dengan format [Conventional Commits](https://www.conventionalcommits.org/), sama seperti riwayat repo ini:
   `feat(calendar): show stage deadlines`, `fix(extract): ...`, `docs: ...`.
4. Sebelum push, pastikan semua ini lolos:
   ```bash
   npx tsc --noEmit
   npm test
   npm run lint   # masih ada beberapa error lama; pastikan kamu tidak menambah error baru
   ```
5. Push, lalu buka **Pull Request ke `main`** dan isi template-nya.
6. Otomatis akan terjadi:
   - **CI** (GitHub Actions) menjalankan typecheck dan unit test (wajib lolos), plus lint.
   - **Vercel** membuat *Preview Deployment* dan memposting URL-nya di PR. Pakai URL itu untuk mencoba perubahanmu.
7. Maintainer me-review. Setelah di-merge ke `main`, Vercel **otomatis me-redeploy production**.

`main` dilindungi. Semua perubahan harus lewat PR dan CI harus hijau.

## Panduan kode

- Baca [`AGENTS.md`](AGENTS.md) dan bagian *Prinsip Rekayasa* di README, terutama: query Supabase memakai client berbasis sesi + RLS, **tidak pernah** memakai `service_role` key.
- Proyek ini memakai **Next.js 16**, yang API-nya berbeda dari versi lama. Cek dokumentasi di `node_modules/next/dist/docs/` sebelum menulis kode.
- Perubahan skema database dibuat sebagai file migrasi **baru** di `supabase/migrations/` dengan nomor berikutnya. Migrasi lama tidak boleh diubah.
- Tambahkan atau perbarui test di `tests/unit/` untuk logika baru.
- Perubahan UI: sertakan screenshot di PR.

## Lisensi

Dengan mengirim kontribusi, kamu setuju kontribusimu dilisensikan di bawah [AGPL-3.0](LICENSE), sama dengan proyek ini.
