# Compe-In — Branding & Design Guidelines

## 1. Visual Philosophy: **Pastel Watercolor**
Compe-In memadukan produktivitas yang tenang dengan sentuhan **Pastel Watercolor**: permukaan kartu yang bersih dan kontras tinggi di atas latar bergradasi cat air lembut (*lavender*, *seafoam mint*, dan *peach blush*).

- **Calm & Readable**: Efek *watercolor wash* hanya digunakan pada latar belakang (`body` radial-gradient dengan opasitas rendah) dan aksen emblem logo, sementara kartu konten, tabel, dan pop-up menggunakan permukaan solid agar keterbacaan tetap memenuhi kontras WCAG AA.
- **Dual Mode**: Mendukung **Light Mode (*Soft Pearl*)** dan **Dark Mode (*Midnight Velvet*)** secara otomatis mengikuti preferensi sistem maupun toggle manual (`data-theme="light" | "dark"`).

---

## 2. Color Palette

### Light Mode — *Soft Pearl & Watercolor Wash*
| Token | Hex | Kegunaan |
|---|---|---|
| `--background` | `#fbf9fd` | Latar utama bernuansa pearl-lavender hangat |
| `--surface` | `#ffffff` | Kartu, navbar, modal |
| `--surface-hover` | `#f3eef8` | Hover state & area sekunder |
| `--popover` | `#ffffff` | Tooltip & dropdown mengambang (100% solid) |
| `--border-color` | `#e6def2` | Garis pemisah & border kartu |
| `--foreground` | `#241f31` | Teks utama (plum-ink kontras tinggi) |
| `--muted` | `#6c6480` | Teks sekunder & label |
| `--primary` | `#6d59a8` | Aksen merek utama (Royal Iris Pastel) |
| `--accent` | `#3aa79d` | Aksen interaktif & CTA (Seafoam Mint) |

### Dark Mode — *Midnight Velvet & Aurora Wash*
| Token | Hex | Kegunaan |
|---|---|---|
| `--background` | `#12101b` | Latar gelap plum-slate |
| `--surface` | `#1b1828` | Kartu & panel terangkat |
| `--surface-hover` | `#252136` | Hover state |
| `--popover` | `#211d30` | Tooltip & dropdown mengambang (100% solid) |
| `--border-color` | `#332d4a` | Garis pemisah gelap |
| `--foreground` | `#f2effa` | Teks utama |
| `--muted` | `#a89ec0` | Teks sekunder |
| `--primary` | `#b4a5f8` | Aksen merek utama (Pastel Lavender) |
| `--accent` | `#6ee7d8` | Aksen interaktif & CTA (Pastel Mint) |

### Semantic Status Colors
- **Open**: `#10b981` (Light) / `#6ee7b7` (Dark)
- **Closing Soon**: `#f59e0b` (Light) / `#fcd34d` (Dark)
- **Ongoing**: `#6366f1` (Light) / `#a5b4fc` (Dark)
- **Ended**: `#94a3b8` (Light) / `#64748b` (Dark)

---

## 3. Logo & Iconography
- **Komponen**: `src/components/layout/BrandLogo.tsx` & `src/app/icon.svg`
- **Bentuk**: Rounded squircle dengan gradien pastel tiga warna (`#9b8af0` → `#5cc9be` → `#f4a8a0`) yang membingkai siluet piala minimalis putih serta kilau bintang di kanan atas.
- **Wordmark**: `Compe` (gradien `primary` ↔ `accent`) + `-In` (`foreground`), menggunakan bobot `font-bold tracking-tight`.
- **Clearspace**: Beri jarak minimal `8px` di sekeliling emblem agar tidak bertabrakan dengan elemen navigasi.

---

## 4. Typography
- **Sans**: `Geist Sans`, fallback `"Inter", system-ui, sans-serif`
- **Mono**: `Geist Mono`, fallback `ui-monospace, monospace` (untuk badge tanggal/angka atau kode undangan).
