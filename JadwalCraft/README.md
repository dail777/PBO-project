# Backend ARAHIN — Your Personal Manager

Backend REST API untuk project ARAHIN/Jadwal Craft. Backend dibuat menggunakan **Node.js, Express, dan PostgreSQL**, dengan struktur **MVC**, class/model OOP, serta koneksi database berpola **Singleton**.

## Fitur yang tersedia

- Registrasi, login, logout, dan endpoint profil pengguna.
- Role `user` dan `admin`.
- CRUD kategori kegiatan dengan warna dan prioritas unik 1–20.
- CRUD jadwal, pencarian, filter kategori, agenda kalender, status, dan detail kegiatan.
- Penyesuaian bentrok otomatis berdasarkan prioritas; jadwal yang dipindah mendapat jeda 60 menit.
- Rutinitas harian, mingguan, atau bulanan.
- Rekap jumlah kegiatan, total durasi, dan rangkuman per tipe kegiatan.
- Pengingat Browser Notification dan Web Push dengan service worker.
- Aplikasi PWA yang dapat ditambahkan ke Home Screen Android/iPhone.
- Backup/ekspor JSON dan impor JSON.
- Ganti username/password, reset data jadwal, dan hapus akun.
- Unduh rekap jadwal ke CSV, Excel (.xlsx), PDF, atau Word (.docx).
- Pembatasan akses berdasarkan pemilik data dan role.

## 1. Persiapan

Pastikan sudah terpasang:

1. Node.js versi 18 atau lebih baru.
2. PostgreSQL (misalnya melalui PostgreSQL installer atau pgAdmin).
3. VS Code atau editor kode lainnya.

Buat database PostgreSQL bernama `arahin_db` melalui pgAdmin atau SQL:

```sql
CREATE DATABASE arahin_db;
```

## 2. Instalasi backend

Buka terminal pada root repository (folder yang berisi `JadwalCraft`), lalu masuk ke folder backend:

```powershell
Set-Location .\JadwalCraft
npm install
```

Jika `.env` belum ada, salin `.env.example` menjadi `.env`.

Windows CMD:

```cmd
if not exist .env copy .env.example .env
```

PowerShell:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Buka `.env`, lalu sesuaikan konfigurasi PostgreSQL. Contoh:

```env
PORT=3000
NODE_ENV=development
FRONTEND_ORIGIN=http://127.0.0.1:5500,http://localhost:5500,http://127.0.0.1:5510,http://localhost:5510

DB_HOST=localhost
DB_PORT=5432
DB_NAME=arahin_db
DB_USER=postgres
DB_PASSWORD=password_postgres_kamu
DB_SSL=false

JWT_SECRET=ganti_dengan_string_acak_panjang_minimal_32_karakter
JWT_EXPIRES_IN=7d
BCRYPT_ROUNDS=12
```

`JWT_SECRET` harus diganti dengan string acak milikmu dan minimal 32 karakter. Jangan membagikan file `.env` atau mengunggahnya ke GitHub. Saat `NODE_ENV=development`, frontend lokal pada `localhost` atau `127.0.0.1` di port mana pun diizinkan. Untuk production, daftarkan origin frontend yang tepat di `FRONTEND_ORIGIN`.

## 3. Membuat tabel database

Setelah database `arahin_db` dibuat dan `.env` benar, jalankan:

```bash
npm run db:init
```

Perintah tersebut menjalankan `database/schema.sql` dan membuat tabel beserta relasinya. Tidak perlu membuat tabel satu per satu secara manual.

## 4. Menjalankan backend

```bash
npm run dev
```

Atau untuk menjalankan biasa:

```bash
npm start
```

API berjalan pada:

```text
http://localhost:3000
```

Tes endpoint kesehatan melalui browser:

```text
http://localhost:3000/api/health
```

Jika berhasil, server mengembalikan pesan `ARAHIN API aktif.`

## 5. Deploy ke Vercel dengan Supabase

Vercel menjalankan API sebagai serverless function. File `api/[...path].js`
meneruskan route `/api/*` ke Express app, sedangkan folder `public/` menjadi
frontend statis.
Rewrite di `vercel.json` meneruskan route API bertingkat ke fungsi catch-all;
tanpanya, Vercel dapat mengembalikan 404 sebelum request mencapai Express.

1. Push repository ke GitHub, lalu import ke Vercel.
2. Atur **Root Directory** ke `JadwalCraft` dan deploy. Vercel memasang
   dependency dari `package-lock.json`; jangan jalankan `npm start` sebagai
   proses server di Vercel.
3. Buat tabel sekali melalui Supabase **SQL Editor**, dengan menjalankan isi
   `database/schema.sql`.
4. Di Vercel **Settings → Environment Variables**, atur:

   ```text
   NODE_ENV=production
   FRONTEND_ORIGIN=https://nama-project.vercel.app
   DB_HOST=host-transaction-pooler-supabase
   DB_PORT=6543
   DB_NAME=postgres
   DB_USER=username-transaction-pooler
   DB_PASSWORD=password-database
   DB_SSL=true
   JWT_SECRET=secret-acak-minimal-32-karakter
   JWT_EXPIRES_IN=7d
   BCRYPT_ROUNDS=12
   VAPID_PUBLIC_KEY=public-key
   VAPID_PRIVATE_KEY=private-key
   VAPID_SUBJECT=mailto:email-kontak@example.com
   CRON_SECRET=secret-acak-minimal-32-karakter
   ```

   Gunakan host, port, dan username persis seperti yang diberikan Supabase
   untuk **Transaction Pooler**. Jangan masukkan `.env` ke GitHub; simpan
   semua nilai rahasia di Environment Variables Vercel.
5. Redeploy setelah mengubah Environment Variables, lalu cek
   `https://nama-project.vercel.app/api/health`.

Vercel tidak menjaga proses Node tetap hidup. Karena itu timer Web Push yang
dijalankan `src/server.js` tidak berjalan di Vercel. Untuk mengirim pengingat
saat aplikasi tertutup:

1. Pastikan VAPID key valid sudah diisi di Environment Variables Vercel, lalu
   redeploy.
2. Buat nilai acak minimal 32 karakter untuk `CRON_SECRET`, isi di Vercel, dan
   redeploy lagi. Simpan nilai yang sama di Supabase Vault sebagai secret
   `jadwalcraft_cron_secret`. Simpan URL
   `https://nama-project.vercel.app/api/internal/dispatch-reminders` di Vault
   dengan nama `jadwalcraft_push_url`.
3. Aktifkan extension `pg_cron` dan `pg_net` di Supabase **Database →
   Extensions**, lalu jalankan SQL berikut di SQL Editor:

   ```sql
   select cron.schedule(
     'jadwal-craft-push-reminders',
     '* * * * *',
     $$
       select net.http_post(
         url := (
           select decrypted_secret
           from vault.decrypted_secrets
           where name = 'jadwalcraft_push_url'
         ),
         headers := jsonb_build_object(
           'Authorization', 'Bearer ' || (
             select decrypted_secret
             from vault.decrypted_secrets
             where name = 'jadwalcraft_cron_secret'
           ),
           'Content-Type', 'application/json'
         ),
         body := '{}'::jsonb
       );
     $$
   );
   ```

Job tersebut memanggil backend setiap menit. Jangan menaruh nilai `CRON_SECRET`
atau VAPID private key di repository.

## 6. Membuat akun admin

Pendaftaran publik selalu menghasilkan role `user`. Setelah membuat akun yang akan dijadikan admin, jalankan SQL berikut melalui pgAdmin/Query Tool:

```sql
UPDATE users
SET role = 'admin'
WHERE email = 'email-admin-kamu@example.com';
```

Admin tersebut harus login kembali agar token dan role terbarui. Endpoint pengelolaan daftar pengguna hanya dapat diakses role `admin`.

## 7. Struktur folder

```text
ARAHIN-backend/
├── database/
│   └── schema.sql
├── examples/
│   └── api-client.js
├── scripts/
│   └── init-db.js
├── src/
│   ├── config/
│   │   └── database.js
│   ├── models/
│   │   ├── User.js
│   │   ├── Session.js
│   │   ├── ActivityType.js
│   │   ├── Schedule.js
│   │   └── Notification.js
│   ├── services/
│   │   ├── AuthService.js
│   │   ├── ConflictService.js
│   │   ├── ScheduleService.js
│   │   └── RecapService.js
│   ├── controllers/
│   ├── routes/
│   ├── middlewares/
│   ├── utils/
│   ├── app.js
│   └── server.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## 8. Endpoint API

Semua endpoint di bawah menggunakan prefix `http://localhost:3000/api`.
Endpoint yang memerlukan login harus menyertakan header:

```http
Authorization: Bearer TOKEN_HASIL_LOGIN
```

### Autentikasi

| Method | Endpoint | Keterangan |
|---|---|---|
| POST | `/auth/register` | Registrasi user |
| POST | `/auth/login` | Login dengan username/email |
| POST | `/auth/logout` | Logout dan menonaktifkan sesi |
| GET | `/auth/me` | Melihat akun yang sedang login |

Contoh registrasi:

```json
{
  "username": "ghiyas",
  "email": "ghiyas@example.com",
  "password": "password123"
}
```

Contoh login:

```json
{
  "identity": "ghiyas",
  "password": "password123"
}
```

Response login/registrasi berisi `data.user` dan `data.token`. Simpan token di frontend (contoh helper memakai `sessionStorage`), lalu kirim sebagai Bearer token untuk request berikutnya.

### Pengguna dan admin

| Method | Endpoint | Keterangan |
|---|---|---|
| PATCH | `/users/me/username` | Ganti username |
| PATCH | `/users/me/password` | Ganti password |
| DELETE | `/users/me/data` | Reset jadwal, kategori, dan riwayat notifikasi (akun tetap ada) |
| DELETE | `/users/me` | Hapus akun (memerlukan password) |
| GET | `/users/admin/users` | Daftar user dan ringkasan total user/pengingat aktif (admin) |
| PATCH | `/users/admin/users/:id/role` | Ubah role (admin) |
| PATCH | `/users/admin/users/:id/password` | Ganti password user lain (admin; sesi user dicabut) |
| DELETE | `/users/admin/users/:id` | Hapus user lain beserta datanya (admin) |

Pengaturan akun pada frontend menyediakan ganti username/password, hapus data jadwal, dan hapus akun. Panel admin tersedia untuk akun ber-role `admin`; angka push perangkat aktif menghitung user unik yang memiliki setidaknya satu baris pada `push_subscriptions`. Admin tidak dapat mengubah password atau menghapus akunnya sendiri melalui aksi pengelolaan user; gunakan pengaturan akun.

Contoh ubah password:

```json
{
  "currentPassword": "password123",
  "newPassword": "passwordBaru123"
}
```

### Tipe kegiatan

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/activity-types` | Daftar tipe kegiatan milik user |
| POST | `/activity-types` | Tambah tipe kegiatan |
| PUT | `/activity-types/:id` | Ubah tipe kegiatan |
| DELETE | `/activity-types/:id` | Hapus tipe kegiatan jika belum dipakai jadwal |

Contoh body:

```json
{
  "name": "Kuliah",
  "color": "#2563EB",
  "priority": 1
}
```

Prioritas berupa bilangan bulat `1` sampai `20`; angka lebih kecil berarti lebih penting. Setiap kategori milik pengguna harus memakai prioritas berbeda. Saat prioritas kategori diubah ke nomor yang sudah terpakai, kedua kategori bertukar prioritas. Maksimal ada 20 kategori per pengguna.

### Jadwal

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/schedules?from=2026-11-01&to=2026-11-30` | Jadwal dalam rentang tanggal |
| GET | `/schedules/search?from=...&to=...&q=kuliah` | Cari judul, catatan, atau nama kategori |
| GET | `/schedules/:id` | Detail satu jadwal |
| POST | `/schedules` | Tambah jadwal |
| PUT | `/schedules/:id` | Ubah seluruh data jadwal |
| DELETE | `/schedules/:id` | Hapus jadwal atau seluruh seri rutinitas |
| POST | `/schedules/check-conflicts` | Periksa bentrok tanpa menyimpan |

Body tambah jadwal:

```json
{
  "activity_type_id": "UUID_TIPE_KEGIATAN",
  "title": "Pemrograman Berorientasi Objek",
  "description": "Pertemuan di kelas",
  "schedule_date": "2026-11-24",
  "start_time": "07:30",
  "end_time": "10:00",
  "is_routine": false
}
```

Contoh jadwal rutin:

```json
{
  "activity_type_id": "UUID_TIPE_KEGIATAN",
  "title": "Olahraga pagi",
  "description": "Lari pagi",
  "schedule_date": "2026-11-24",
  "start_time": "06:00",
  "end_time": "07:00",
  "is_routine": true,
  "repeat_type": "weekly",
  "repeat_days": [2, 4, 6],
  "repeat_until": "2027-02-24"
}
```

`repeat_days` menggunakan angka ISO: 1 Senin, 2 Selasa, ..., 7 Minggu. Jika `is_routine` bernilai `true` tetapi `repeat_type` tidak dikirim, backend menggunakan default `weekly` pada hari yang sama dengan tanggal awal. Jika `repeat_until` tidak dikirim, default-nya satu tahun setelah tanggal awal. Form frontend tidak meminta tanggal akhir; rutinitas berakhir otomatis setelah satu tahun. Batas rentang rutinitas API adalah dua tahun.

Pada response daftar jadwal, jadwal rutin dikembangkan menjadi kemunculan per tanggal dan memiliki `occurrence_date` serta `occurrence_id`. `id` tetap menunjuk jadwal induk. Jika konflik terjadi, jadwal dengan prioritas lebih rendah digeser setelah jadwal yang lebih penting selesai ditambah jeda 60 menit. Hanya kejadian rutinitas yang bentrok yang digeser. Jika jadwal tidak muat pada hari yang sama, frontend meminta konfirmasi sebelum memindahkannya ke hari berikutnya. Perubahan satu kejadian rutinitas disimpan terpisah dari jadwal induk.

API dapat mengembalikan HTTP `409` dengan `details.requires_confirmation` dan `details.move` jika pemindahan ke hari berikutnya perlu dikonfirmasi.

### Rekap

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/recap?from=2026-11-01&to=2026-11-30` | Rekap periode |
| GET | `/recap/export?from=2026-11-01&to=2026-11-30&format=xlsx` | Unduh rekap (csv, xlsx, pdf, docx) |

Response mencakup jumlah kegiatan, total durasi, ringkasan prioritas, jumlah/durasi per tipe kegiatan, dan daftar jadwal pada periode tersebut. Untuk export, ubah `format` menjadi `csv`, `xlsx`, `pdf`, atau `docx`. Format `.xls` lama belum didukung; gunakan `.xlsx` yang bisa dibuka di Microsoft Excel.

### Notifikasi

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/notifications/settings` | Melihat pengaturan |
| PUT | `/notifications/settings` | Mengubah pengaturan |
| GET | `/notifications/push-config` | Memeriksa konfigurasi Web Push |
| POST | `/notifications/push-subscriptions` | Mendaftarkan perangkat |
| DELETE | `/notifications/push-subscriptions` | Menghapus pendaftaran perangkat |
| GET | `/notifications/upcoming?days=7` | Jadwal mendatang |
| GET | `/notifications/logs` | Riwayat notifikasi |
| POST | `/notifications/logs` | Mencatat hasil notifikasi di frontend |

Contoh pengaturan:

```json
{
  "enabled": true,
  "reminder_minutes": 15
}
```

Untuk menjalankan pengingat ketika browser tertutup, buat pasangan VAPID key. Jalankan perintah berikut di terminal pada folder `JadwalCraft` (perintah ini hanya perlu dilakukan sekali):

```powershell
npx web-push generate-vapid-keys
```

Perintah tersebut menampilkan **Public Key** dan **Private Key**. Buka file `.env` (bukan `.env.example`) dan salin nilainya, tanpa tanda kutip:

```env
VAPID_PUBLIC_KEY=isi_dengan_Public_Key_dari_output
VAPID_PRIVATE_KEY=isi_dengan_Private_Key_dari_output
VAPID_SUBJECT=mailto:alamat-email-kontak-kamu@example.com
```

`VAPID_SUBJECT` adalah alamat kontak aplikasi. Simpan private key hanya di `.env`; jangan kirimkan ke orang lain atau unggah ke GitHub. File `.env` sudah dikecualikan dari Git. Pertahankan pasangan key yang sama setelah perangkat berlangganan; menggantinya akan membuat subscription lama tidak cocok. Setelah mengisi `.env`, mulai ulang backend (`Ctrl+C`, lalu `npm run dev`). Pengguna kemudian perlu membuka Pengaturan, mengaktifkan notifikasi, dan mengizinkan notifikasi dari browser. Pengiriman Web Push diperiksa oleh server setiap 30 detik.

Jika pasangan VAPID diganti di Vercel, redeploy lalu tekan **Perbarui Notifikasi Perangkat** di setiap perangkat agar subscription lama diganti dengan yang memakai public key terbaru.

PWA dan service worker memerlukan secure context. `http://localhost` didukung untuk development; deployment harus memakai HTTPS. Di Android, gunakan menu browser untuk memasang aplikasi ke Home Screen. Di iPhone, buka situs di Safari lalu pilih Bagikan → Add to Home Screen; Web Push iPhone membutuhkan iOS 16.4 atau lebih baru dan aplikasi sudah terpasang.

### Backup dan impor

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/backup/export` | Unduh backup JSON |
| POST | `/backup/import` | Impor backup JSON |

Export mengirim file JSON. Untuk import, kirim isi JSON backup sebagai request body dengan `Content-Type: application/json`. Import menggabungkan tipe kegiatan berdasarkan nama dan menambahkan jadwal ke akun yang sedang login. Lakukan ekspor cadangan sebelum mencoba import. Fitur reset data tersedia di `DELETE /users/me/data`; fitur ini menghapus jadwal, tipe kegiatan, dan log notifikasi milik akun, lalu membuat ulang tipe kegiatan awal.

## 8. Menjalankan frontend dan backend

Frontend Jadwal Craft tersedia pada folder `public/` dan disajikan langsung oleh Express. Langkah lengkap untuk menjalankan aplikasi:

```powershell
cd .\JadwalCraft
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run db:init
npm run dev
```

Buat database `arahin_db` dan sesuaikan kredensial PostgreSQL serta `JWT_SECRET` di `.env` sebelum menjalankan `npm run db:init`. Inisialisasi database cukup dilakukan sekali (atau setelah schema berubah); skrip ini juga menambahkan kolom warna jadwal pada database yang sudah ada tanpa menghapus datanya. `npm run dev` menjalankan backend dan menyajikan frontend pada origin yang sama. Buka `http://localhost:3000` untuk mendaftar atau masuk; cek `http://localhost:3000/api/health` untuk memastikan API aktif.

Jika frontend dijalankan terpisah dengan VS Code Live Server pada `localhost` atau `127.0.0.1`, aplikasi otomatis mengirim request ke `http://<host>:3000/api`, termasuk jika Live Server memakai port selain 5500. Backend harus tetap berjalan. Pada production atau jika memakai host frontend lain, daftarkan origin persis di `FRONTEND_ORIGIN`. Setelah mengubah `.env`, hentikan lalu jalankan ulang `npm run dev`. Untuk backend di port atau host berbeda, atur `window.JADWAL_CRAFT_API_BASE` sebelum `/app.js` dimuat.

Frontend memanggil API untuk autentikasi, kalender, jadwal dan kategori, rekap, ekspor, serta pengaturan pengingat. Mengubah jadwal dari formulir tetap mengubah data induk rutinitas, sementara penyesuaian konflik dapat memindahkan kejadian tunggal.

Kalender menampilkan agenda di samping kalender bulanan. Agenda dapat diurutkan berdasarkan prioritas kategori atau waktu mulai; warna kategori dipakai sebagai penanda jadwal.

Jika frontend dijalankan pada origin terpisah di production, atur `FRONTEND_ORIGIN` di `.env` ke origin frontend tersebut. Ubah `window.JADWAL_CRAFT_API_BASE` sebelum script `/app.js` dimuat bila API tidak berada di `http://<host>:3000/api` (frontend lokal) atau `/api` (origin yang sama).

### Contoh helper API untuk frontend lain

File contoh tersedia di `examples/api-client.js`. Salin ke folder JavaScript frontend, lalu tambahkan sebelum script utama di HTML:

```html
<script src="js/api-client.js"></script>
<script src="js/main.js"></script>
```

Contoh login dari file JavaScript frontend:

```javascript
async function handleLogin(event) {
  event.preventDefault();

  const identity = document.querySelector('#username').value;
  const password = document.querySelector('#password').value;

  try {
    const user = await ArahInAPI.login({ identity, password });
    console.log('Login berhasil:', user);
    window.location.href = 'dashboard.html';
  } catch (error) {
    alert(error.message);
  }
}
```

Contoh mengambil jadwal bulan tertentu:

```javascript
async function loadSchedules() {
  try {
    const result = await ArahInAPI.getSchedules('2026-11-01', '2026-11-30');
    console.log(result.data.schedules);
  } catch (error) {
    alert(error.message);
  }
}
```

Contoh menambahkan jadwal:

```javascript
async function addSchedule() {
  try {
    const result = await ArahInAPI.createSchedule({
      activity_type_id: 'UUID_TIPE_KEGIATAN',
      title: 'Kuliah PBO',
      schedule_date: '2026-11-24',
      start_time: '07:30',
      end_time: '10:00',
      is_routine: false
    });
    console.log(result.data.schedule);
  } catch (error) {
    if (error.status === 409) {
      console.log('Konfirmasi pemindahan jadwal:', error.details?.move);
      alert(error.message);
      return;
    }
    alert(error.message);
  }
}
```

Sesuaikan `API_BASE_URL` dalam `examples/api-client.js` jika backend nantinya di-deploy ke server lain.

## 9. Pengamanan penting

- Jangan pernah menaruh `JWT_SECRET`, password database, atau kredensial server di frontend.
- Password user disimpan dalam bentuk hash bcrypt, bukan teks biasa.
- Query database menggunakan parameter SQL, bukan menggabungkan input user secara langsung.
- Setiap jadwal dan tipe kegiatan dibatasi berdasarkan `user_id` pemiliknya.
- Batasi `FRONTEND_ORIGIN` hanya untuk alamat frontend yang digunakan.
- Gunakan HTTPS saat deployment.
- Untuk deployment, gunakan secret dan password database yang kuat serta aktifkan SSL PostgreSQL bila penyedia database mewajibkannya.

## 10. Catatan cakupan

- Role admin dibuat melalui perubahan role pada database. Pendaftaran publik tidak dapat memilih role admin.
- Web Push hanya dikirim jika VAPID keys tersedia, perangkat sudah berlangganan, dan server sedang berjalan.
- Push pada iPhone memerlukan iOS 16.4+, aplikasi Home Screen, izin notifikasi, dan HTTPS.
- Rutinitas diimplementasikan sebagai jadwal induk dengan kemunculan virtual; override untuk jadwal bentrok hanya berlaku pada kejadian yang dipindahkan.
- Rangkuman dihitung langsung dari data jadwal dan tidak disimpan sebagai tabel tersendiri.

Frontend bawaan memakai API backend secara langsung; helper `examples/api-client.js` tetap tersedia untuk implementasi frontend alternatif.
