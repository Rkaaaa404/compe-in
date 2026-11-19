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
| `--background` | `#faf7fc` | Latar utama bernuansa pearl-lavender hangat |
| `--surface` | `#ffffff` | Kartu, navbar, modal |
| `--surface-hover` | `#f1eaf8` | Hover state & area sekunder |
| `--popover` | `#ffffff` | Tooltip & dropdown mengambang (100% solid) |
| `--border-color` | `#dcd0ec` | Garis pemisah & border kartu |
| `--foreground` | `#231d30` | Teks utama (plum-charcoal kontras tinggi) |
| `--muted` | `#514963` | Teks sekunder & label (WCAG AA) |
| `--primary` | `#5b478e` | Aksen merek utama (Deep Dusty Iris) |
| `--accent` | `#2b756c` | Aksen interaktif & CTA (Deep Sage-Eucalyptus) |

### Dark Mode — *Midnight Velvet & Aurora Wash*
| Token | Hex | Kegunaan |
|---|---|---|
| `--background` | `#14121d` | Latar gelap plum-slate |
| `--surface` | `#1d1a29` | Kartu & panel terangkat |
| `--surface-hover` | `#272336` | Hover state |
| `--popover` | `#231f31` | Tooltip & dropdown mengambang (100% solid) |
| `--border-color` | `#352f49` | Garis pemisah gelap |
| `--foreground` | `#ece8f5` | Teks utama |
| `--muted` | `#a39ab8` | Teks sekunder |
| `--primary` | `#b6a8e6` | Aksen merek utama (Soft Pastel Lavender) |
| `--accent` | `#84bdb5` | Aksen interaktif & CTA (Dusty Sage-Mint) |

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
