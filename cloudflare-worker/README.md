# KEIOL Cloudflare License & Private Update Backend

Backend gratis (100% Cloudflare Free Tier: Workers + D1 SQLite) untuk:
1. Login & aktivasi aplikasi dengan **Username + License Key** (maksimal **1 perangkat per key** dengan hardware fingerprint & tanda tangan ECDSA P-256).
2. **Panel Admin (`/admin`)**: generate key manual per username, lacak perangkat terdaftar, cabut/hapus key lama jika user meminta key baru, dan atur versi rilis.
3. **Portal Unduhan Privat (`/`) & Pengecekan Update (`/api/update/check`)**: APK & EXE disimpan privat (di **GitHub Releases** repo ini yang dijadikan **Private**, atau Cloudflare R2) dan hanya bisa diunduh lewat web resmi atau in-app updater terautentikasi.

## Langkah Deploy Lengkap (Windows PowerShell)

### 1. Login Cloudflare
```powershell
cd cloudflare-worker
npm install
npx wrangler login
```
Browser akan terbuka; klik **Allow** untuk menghubungkan Wrangler ke akun Cloudflare gratis kamu.

### 2. Buat Database D1 Gratis
```powershell
npx wrangler d1 create keiol-licenses-db
```
Di output terminal akan muncul baris `database_id = "..."`. Salin ID tersebut lalu ganti tulisan `REPLACE_WITH_YOUR_D1_DATABASE_ID` di [wrangler.toml](wrangler.toml), kemudian buat tabelnya:
```powershell
npm run db:init:remote
```

### 3. Generate & Upload Secrets Otomatis (Tanpa Copy-Paste Manual)
1. Upload 3 kunci mesin (`LICENSE_PEPPER`, `JWT_SECRET`, `SERVER_SIGNING_PRIVATE_JWK`) sekaligus sinkronkan public key ke `.env` dan `src/main/licensePublicConfig.json`:
   ```powershell
   npm run setup:secrets
   ```
2. Atur Password Admin Panel (`/admin`) — cukup ketik password yang Anda inginkan (skrip otomatis melakukan hash SHA-256 dan mengunggah `ADMIN_PASSWORD_HASH` ke Cloudflare):
   ```powershell
   npm run admin:password
   ```
   *(Opsional jika ingin generate manual tanpa auto-upload, masih tersedia `npm run gen:keys`.)*

### 4. Simpan `GITHUB_TOKEN` ke Cloudflare (Untuk Repo GitHub Private)
Wajib diisi jika repo `Xeranov/KEIOL` dijadikan **Private** agar Cloudflare bisa mengambil installer `.apk` dan `.exe` dari GitHub Releases:
- Buka GitHub -> klik foto profil kanan atas -> **Settings** -> **Developer settings** (paling bawah kiri) -> **Personal access tokens** -> **Fine-grained tokens** -> **Generate new token**.
- **Repository access**: pilih **Only select repositories** -> pilih repo `KEIOL`.
- **Permissions -> Repository permissions**: ubah **Contents** menjadi **Read-only**.
- Klik **Generate token** dan salin token `github_pat_...` tersebut.
- Jalankan di PowerShell (tulis **NAMA** variabelnya saja, lalu tekan Enter):
  ```powershell
  npx wrangler secret put GITHUB_TOKEN
  ```
  *(Baru tempel token `github_pat_...` saat muncul prompt `Enter a secret value:`, lalu Enter)*

### 5. Deploy Worker & Sambungkan ke Aplikasi
1. Pastikan `GITHUB_REPO = "Xeranov/KEIOL"` di [wrangler.toml](wrangler.toml) sudah sesuai dengan nama repo kamu.
2. Deploy ke Cloudflare:
   ```powershell
   npm run deploy
   ```
   Cloudflare akan menampilkan URL Worker kamu, misalnya `https://keiol-license-worker.nama-kamu.workers.dev`.
3. Update `ALLOWED_WEB_ORIGINS` dan `WEB_DOWNLOAD_URL` di [wrangler.toml](wrangler.toml) dengan URL tersebut, lalu jalankan `npm run deploy` sekali lagi.
4. Tempel URL Worker tersebut dan `KEIOL_SERVER_PUBLIC_JWK` / `VITE_KEIOL_SERVER_PUBLIC_JWK` (dari Langkah 3) ke file `.env` di root project sebelum build Desktop (`.exe`) dan Mobile (`.apk`).
5. Buka `https://<url-worker-kamu>/admin`, login dengan `ADMIN PASSWORD`, lalu cek tab **Versi & Rilis Privat** dan pastikan **GitHub Release Tag** (misal `v2.4.0`) serta **Nama File** cocok dengan file `.apk` dan `.exe` yang ada di GitHub Releases.
