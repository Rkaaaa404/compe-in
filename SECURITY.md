# Kebijakan Keamanan

## Melaporkan celah keamanan

**Jangan laporkan celah keamanan lewat issue publik.**

Laporkan secara privat lewat tab **Security → Report a vulnerability** di repo ini ([GitHub Private Vulnerability Reporting](https://github.com/Rkaaaa404/compe-in/security/advisories/new)).

Sertakan:
- Deskripsi celah dan dampaknya
- Langkah reproduksi (URL, payload, akun uji)
- Saran perbaikan, jika ada

Maintainer akan merespons secepatnya. Mohon beri waktu untuk perbaikan sebelum celahnya diungkap ke publik.

## Cakupan

Contoh hal yang relevan: bypass RLS/otorisasi, akses data kompetisi privat atau poster terbatas, SSRF pada Smart Import, kebocoran secret, dan penyalahgunaan webhook Telegram.

## Kebocoran credential

Kalau kamu menemukan key atau secret yang ter-commit, laporkan secara privat seperti di atas. Key tersebut akan langsung di-rotate.
