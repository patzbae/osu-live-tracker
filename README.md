# osu! Live Tracker

Dashboard pribadi untuk memantau statistik akun osu! secara real-time dengan polling otomatis.

---

## ✨ Fitur

- **Dashboard Profil** — avatar, rank global/country, PP, accuracy, play count, dll.
- **Recent Plays** — 10–50 riwayat play terbaru dengan cover beatmap, grade, PP, accuracy, combo, miss
- **Live Tracker** — polling otomatis (default 30 detik) untuk mendeteksi score baru
- **Highlight Animasi** — score baru diberi highlight saat pertama muncul
- **Panel Pengaturan** — interval refresh, toggle animasi, include failed plays, jumlah limit
- **Dark Mode** dengan desain gaming modern bernuansa osu! (pink accent)
- **Responsif** di desktop dan mobile

---

## 🚀 Cara Menjalankan

### 1. Daftar OAuth Application di osu!

1. Buka: https://osu.ppy.sh/home/account/edit#oauth
2. Scroll ke bagian **OAuth** → klik **New OAuth Application**
3. Isi:
   - **Application Name**: `osu Live Tracker` (bebas)
   - **Application Callback URL**: `http://localhost:3000`
4. Klik **Register Application**
5. Catat **Client ID** dan **Client Secret** (klik tombol reveal untuk secret)

### 2. Konfigurasi Credentials

```bash
# Salin file contoh
copy .env.example .env
```

Buka file `.env` dengan text editor dan isi:

```
OSU_CLIENT_ID=12345
OSU_CLIENT_SECRET=abcdefghijklmnop...
PORT=3000
```

### 3. Install Dependencies & Jalankan

```bash
# Install dependencies Node.js
npm install

# Jalankan server
npm start
```

### 4. Buka di Browser

Buka: **http://localhost:3000**

Masukkan username osu! Anda dan klik **Mulai Tracking**.

---

## 📁 Struktur Proyek

```
Live Osu Tracker/
├── index.html      ← Frontend utama (HTML)
├── style.css       ← Stylesheet (dark mode, osu! theme)
├── script.js       ← Frontend JavaScript (polling, render)
├── server.js       ← Backend proxy Node.js + Express
├── package.json    ← Dependensi Node.js
├── .env.example    ← Template konfigurasi (salin ke .env)
├── .env            ← Credentials Anda (JANGAN di-commit!)
└── README.md       ← Dokumentasi ini
```

---

## ⚙️ Pengaturan

| Pengaturan        | Default | Keterangan                                      |
|-------------------|---------|-------------------------------------------------|
| Interval Refresh  | 30 detik| Seberapa sering polling ke API                  |
| Auto-Refresh      | Aktif   | Polling otomatis berjalan di latar belakang     |
| Animasi           | Aktif   | Highlight animasi saat score baru terdeteksi    |
| Include Failed    | Aktif   | Tampilkan play yang gagal (rank F)              |
| Jumlah Plays      | 20      | Berapa riwayat play yang ditampilkan            |

Semua pengaturan disimpan di **LocalStorage** browser.

---

## 🔌 API Endpoints (Backend)

| Method | Endpoint                          | Keterangan            |
|--------|-----------------------------------|-----------------------|
| GET    | `/api/health`                     | Cek status server     |
| GET    | `/api/user/:username`             | Profil pengguna       |
| GET    | `/api/user/:username/scores/recent` | Recent scores       |

---

## 🛠️ Troubleshooting

**Server tidak bisa dijalankan?**
- Pastikan Node.js sudah terinstall: `node --version`
- Jalankan `npm install` terlebih dahulu

**Data tidak muncul?**
- Pastikan file `.env` sudah diisi dengan Client ID dan Secret yang benar
- Cek apakah akun osu! bersifat publik

**Rate limit?**
- Tambah interval refresh ke 60 detik atau lebih di panel Pengaturan

---

## 📋 Requirement

- Node.js 16+ (download: https://nodejs.org)
- Koneksi internet
- Akun osu! dengan OAuth Application

---

## ⚠️ Catatan Keamanan

- **Jangan** commit file `.env` ke repository
- File `.env` sudah ada di `.gitignore` jika Anda menggunakan Git
- Client Secret hanya disimpan di backend, **tidak** dikirim ke browser

