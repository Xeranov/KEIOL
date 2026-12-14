# Changelog

Semua perubahan penting pada proyek **KEIOL** akan didokumentasikan di berkas ini. Format penulisan mengikuti pedoman [Keep a Changelog](https://keepachangelog.com/id/1.0.0/) dan proyek ini mematuhi prinsip [Semantic Versioning](https://semver.org/lang/id/).

---

## [2.5.3] - 2026-12-14

### Diperbaiki (Fixed)
- **Toggle Auto-Skip Intro (Desktop & Mobile)**:
  - Menghapus listener klik ganda pada tombol pengaturan Auto-Skip Intro di pemutar Desktop sehingga fitur Auto-Skip kini dapat dinonaktifkan dan diaktifkan kembali dengan satu kali klik.
  - Menyelaraskan pembacaan fallback preferensi Auto-Skip pada halaman pengaturan Mobile.
- **Pipeline Rilis GitHub Actions**:
  - Menetapkan `artifactName` installer Windows (`KEIOL-Setup-${version}.exe`) agar cocok dengan pengambilan artefak rilis dan `latest.yml`.
  - Memperbarui `setup-android` ke `v4` dan `setup-java` ke `v5`, menambahkan `if-no-files-found: error`, serta menonaktifkan trigger tag otomatis pada workflow lama agar tidak bentrok.

---

## [2.5.2] - 2026-12-14

### Diperbaiki (Fixed)
- **Pembaruan Sumber & Resolusi DNS-over-HTTPS (Desktop & Mobile)**:
  - Memperbarui domain aktif serta daftar cermin (*mirror*) untuk **Online Anime & Video Streaming Hub**, **Film & Series Streaming**, dan **Perpustakaan Komik / Manga Reader**, serta membuat ekstraksi tautan episode bersifat agnostik terhadap perubahan domain.
  - Menambahkan dukungan *fallback* Cloudflare DNS-over-HTTPS (`1.1.1.1`) secara otomatis pada layanan streaming anime dan komik Desktop sehingga pemuatan berjalan lancar tanpa perlu mengubah pengaturan DNS sistem.
- **Persistensi Lisensi Perangkat Mobile & Sesi Cloudflare**:
  - Menyimpan kunci kriptografis perangkat ECDSA P-256 secara persisten di `AndroidKeyStore` dan sesi lisensi di penyimpanan file native Android sehingga tidak terhapus saat cache/storage WebView dibersihkan.
  - Memperpanjang masa berlaku token sesi menjadi 30 hari serta mendukung pembaruan token otomatis yang terverifikasi Proof-of-Possession pada endpoint verifikasi sehingga aplikasi tidak reset ke layar aktivasi setelah tidak dibuka beberapa hari.
- **Akurasi & Auto-Skip Anime (AniSkip Desktop & Mobile)**:
  - Menghapus filter panjang episode statis pada kueri AniSkip (dengan *fallback* `episodeLength=0`), memperluas batas validasi durasi pembuka/penutup (`20s–185s`), serta meningkatkan pencarian kandidat multi-judul di AniList.
  - Memperbaiki ekstraksi nomor episode, menyamakan default Auto-Skip aktif (`true`) pada pemutar video Mobile, serta menambahkan pencegahan loop *seek* dan *fallback* DoH.

---

## [2.4.0] - 2026-12-09

### Ditambahkan (Added)
- **Rilis Perdana KEIOL Mobile v1.0.0 (Android APK)**:
  - Aplikasi Android lengkap dengan paritas fitur Desktop untuk **Film & Series Streaming**, **Online Anime & Video Streaming Hub**, dan **Perpustakaan Komik / Manga Reader**.
  - **Navigasi & Preferensi Streaming**: Tab **Film & Serial** menjadi beranda utama pertama diikuti **Anime**, **Komik**, dan **Profile**; server bawaan Film menggunakan mode cepat dengan opsi ubah server default manual di Pengaturan, Detail, dan Pemutar.
  - **Pembaca Komik Interaktif dengan Zoom**: Dukungan *pinch-to-zoom*, *double-tap zoom*, *panning*, serta tombol kontrol zoom untuk mode Webtoon maupun Manga.
  - **Isolasi Ketat Mode & Histori 18+**: Riwayat baca pada mode khusus (18+) tersimpan terpisah dan hanya tampil di dalam tab tersebut tanpa mencemari riwayat standar atau halaman Profil.
  - **Built-in DNS-over-HTTPS (1.1.1.1) & Server Media Lokal**: Bypass pemblokiran DNS langsung di aplikasi Android bersama dukungan proxy HLS/gambar dan dialog verifikasi interaktif.
- **Rilis Terpadu Multi-Platform**:
  - Rilis resmi kini membangun dan menyertakan installer Windows Desktop (`.exe`) dan paket Android (`.apk`) secara bersamaan.

---

## [2.2.2] - 2026-12-02

### Ditambahkan (Added)
- **Autentikasi Akun Per-Pengguna (Film & Series Streaming)**:
  - Bar status akun dan dialog login/profil khusus di halaman Film & Series sehingga setiap pengguna dapat membuat dan masuk menggunakan akun pribadinya sendiri (disimpan terisolasi secara lokal per perangkat).
  - Tombol **"Buka & Tonton di Web"** pada halaman detail dan tampilan error sebagai opsi cadangan ke browser.
- **Mode Debug Log API (`npm run start:debug` / `KEIOL_DEBUG=1`)**:
  - Menampilkan log status HTTP, durasi request, dan ringkasan respons API serta proxy HLS di terminal dengan penyensoran otomatis pada token dan kata sandi.

### Diperbaiki & Ditingkatkan (Fixed & Improved)
- **Pengamanan Sesi & Proteksi Batas Rate**:
  - Memperbaiki error startup pemanggilan fungsi sesi yang hilang serta kegagalan mode tamu akibat sisa cookie autentikasi lama.
  - Menambahkan deduplikasi request in-flight, kepatuhan jeda `unlockAt`, cooldown otomatis pada respons `429 Too Many Requests`, pengiriman body JSON via `stdin` yang aman, serta penghapusan inisiasi sesi latar belakang saat hover/slide billboard.
- **Penutupan Sesi Streaming Secara Menyeluruh**:
  - Sesi streaming dan timer *Streaming Token Auto-Renewal* kini langsung dihentikan saat video selesai (`ended`), kembali ke beranda, pindah tab, refresh halaman, keluar aplikasi, maupun saat jendela disembunyikan (*Close to Tray*).

---

## [2.2.1] - 2026-11-17

### Diperbaiki (Fixed)
- **Layanan Streaming Film & Serial (Film & Series Streaming Service)**:
  - Memperbaiki kendala koneksi dan inisiasi sesi streaming (*fix known problem in film and series service provider*).
  - Meningkatkan stabilitas sesi autentikasi dan pemulihan otomatis limit sesi perangkat (*session auto-recovery*).
  - Memastikan ketersediaan kualitas pemutaran beresolusi tinggi hingga 1080p Full HD.

---

## [2.2.0] - 2026-11-15

### Ditambahkan (Added)
- **Integrasi Perpustakaan Komik & Reader Terpadu**:
  - Fitur membaca ribuan koleksi komik Manga, Manhwa, dan Manhua langsung di dalam aplikasi.
  - Reader vertikal/webtoon yang responsif dan mulus dengan navigasi bab cepat dan pintasan keyboard (Panah Kiri/Kanan, F untuk Layar Penuh, Esc untuk keluar).
  - Mode baca terproteksi usia dengan dialog verifikasi untuk konten khusus dewasa.
  - Arsitektur *memory windowing* hemat RAM (maksimal 2 bab aktif di DOM, bab sebelumnya/sesudahnya dilepas secara dinamis saat digulir) untuk menjaga performa tetap stabil dan ringan.
- **Redesign Antarmuka Menyeluruh (Complete UI Overhaul)**:
  - Sidebar navigasi kiri modern dan rapi (Beranda, Anime & Animasi, Film & Series, Perpustakaan Komik, Unduhan, Daftar Putar, Pengaturan) dengan sub-menu dropdown.
  - Bilah pencarian global (*Global Search*) di bagian tengah titlebar atas yang mengintegrasikan hasil pencarian dari video lokal, streaming anime, film, serial TV, dan komik.
  - Tampilan etalase Beranda baru yang proporsional dengan kartu horizontal berukuran konsisten dan tombol jelajahi.
  - Opsi kustomisasi tema dan aksen warna antarmuka aplikasi di tab Pengaturan.
- **Volume Booster hingga 200%**:
  - Penguat audio berbasis Web Audio API `GainNode` untuk memperbesar volume video dengan audio rekaman kecil hingga 200%.
  - Slider volume kini meluas hingga 200% dengan indikator HUD dinamis dan penanda status boosted oranye.
- **Brightness Booster (Pengatur Kecerahan Video)**:
  - Pengaturan kecerahan layar dari 0.5x hingga 2.0x via sub-menu pengaturan pemutar dan pintasan cepat `Shift + Scroll Wheel`.
- **Pintasan Tahan Spasi 2x Speed**:
  - Menahan tombol `Space` kini memicu kecepatan 2x secara mulus (*2x Speed Boost*) dan otomatis kembali ke kecepatan normal saat tombol dilepas, tanpa memicu jeda/putar (*play/pause*).

### Diperbaiki (Fixed)
- **Streaming Token Auto-Renewal Tanpa Jeda**:
  - Pemutaran video dan serial daring kini berjalan tanpa lag atau terhenti (*stuck*) setelah durasi pemutaran panjang via sistem perpanjangan token otomatis di latar belakang.
- **Autohide Kursor & Tampilan Kontrol Layar Penuh (Fullscreen)**:
  - Kursor mouse kini menghilang secara otomatis setelah 2.5 detik pada mode Fullscreen, termasuk saat kursor berada di atas area teks subtitle.
  - Menggerakkan mouse di mode Fullscreen langsung memunculkan kembali bilah kontrol pemutar seketika tanpa terhalang layer pemutar.

---

## [2.0.1] - 2026-11-15

### Ditambahkan (Added)
- **Sistem Pembaruan Gaya Discord (Silent Background Update & Restart)**:
  - Pemeriksaan dan pengunduhan pembaruan berjalan secara hening (*silent download*) di latar belakang tanpa popup dialog yang mengganggu kenyamanan menonton.
  - Tombol indikator unduhan hijau (`#btnTitlebarUpdateReady`) otomatis muncul di bar judul tepat di samping tombol minimize saat pembaruan telah 100% siap.
  - Pemasangan instan satu klik melalui tombol unduh atau tab pengaturan yang merestart aplikasi dan mengeksekusi installer NSIS secara silent (`/S`) tanpa wizard instalasi yang rumit.
  - Opsi auto-install saat aplikasi ditutup sehingga aplikasi langsung terbarui saat dibuka kembali.
- **Kustomisasi Subtitle Lengkap di Tab Pengaturan**:
  - Panel pengaturan tampilan subtitle lengkap di tab Pengaturan: jenis huruf (*font family*), ukuran huruf (*font size*), warna teks, gaya bayangan (*edge style*), warna latar, dan opasitas latar belakang.
  - Kotak pratinjau langsung (*live preview box*) yang bereaksi seketika terhadap perubahan setelan.
  - Sinkronisasi dua arah antara modal subtitle in-player dan halaman Pengaturan.
- **Kustomisasi Pintasan Keyboard (Hotkeys)**:
  - Daftar seluruh shortcut pemutar kini dapat diakses di tombol bantuan `?` maupun di tab Pengaturan.
  - Tombol **Ubah** interaktif untuk menangkap tombol keyboard baru sesuai preferensi pengguna dengan deteksi konflik tombol.
  - Penyimpanan konfigurasi hotkey kustom secara persisten di penyimpanan lokal dan tombol reset hotkey ke default.
- **Pembersihan Data Terfokus (Eraser)**:
  - Pergantian nama dari Pemeliharaan ke **Eraser** dengan 6 tombol tindakan khusus dan aman:
    1. **Hapus Histori**: Membersihkan catatan riwayat tontonan lokal dan streaming online.
    2. **Hapus Daftar Putar**: Mengosongkan bookmark judul anime, film, dan serial di daftar putar/wishlist.
    3. **Hapus Lanjutkan Menonton**: Menghapus kartu rekomendasi lanjutkan tontonan dan progres terakhir di Beranda serta tab web.
    4. **Hapus Cache**: Membersihkan cache scraper web dan memori aplikasi.
    5. **Hapus Setelan**: Mengembalikan preferensi pemutaran, lewati intro, gaya subtitle, dan pintasan hotkey ke setelan awal pabrik.
    6. **Factory Reset**: Pembersihan total seluruh file unduhan, riwayat, bookmark, dan setelan ke kondisi awal pabrik.
- **Pengaturan Durasi Lewati Intro (Skip Intro)**:
  - Opsi konfigurasi durasi detik lewati intro di preferensi pemutaran dengan input angka kustom dan tombol preset cepat (60s, 85s default, 90s, 120s).
  - Teks pada badge tombol lewati intro di player otomatis menyesuaikan secara dinamis (contoh: `85s`, `60s`, `120s`).

### Diubah (Changed)
- **Folder Unduhan Tunggal di Pengaturan**:
  - Menghilangkan kartu ganda folder penyimpanan media dan unduhan, disatukan menjadi 1 kartu terpadu untuk folder `\download`.
  - Tombol pemilihan folder otomatis menyinkronkan jalur pustaka offline dan jalur folder unduhan secara serentak.
- **Urutan Tab Navigasi Beranda**:
  - Mengatur ulang urutan tab menjadi: **Beranda**, **Anime & Donghua**, **Film & Series**, **Unduhan**, **Pengaturan**.
- **Proporsi Gambar Poster Donghua**:
  - Memperbaiki rasio aspek poster donghua menjadi vertikal 9:16 yang proporsional serta menyempurnakan resolusi URL gambar dari Ani-Chin.
- **Tampilan Bersih Detail Judul**:
  - Menghilangkan bilah filter subnavigasi dan header banner yang tidak diperlukan saat pengguna membuka tampilan detail film, anime, atau donghua.

---

## [2.0.0] - 2026-10-25

### Ditambahkan (Added)
- **Perombakan Antarmuka Film & Series (Netflix & Idlix Experience)**:
  - **Rotating Hero Billboard Carousel**: Menampilkan banner sinematik 16:9 judul tren mingguan dengan backdrop resolusi tinggi, metadata lengkap (rating bintang, tahun rilis, durasi/season), tombol "Putar Sekarang", "Info Selengkapnya", indikator slide dot, serta transisi otomatis 7 detik dengan jeda saat kursor diarahkan ke banner.
  - **Multi-Row Netflix Horizontal Sliders**: Baris kategori horizontal (Sedang Tren, Film Populer, Serial TV Teratas, Horor & Misteri, Drama Romansa) dengan tombol geser meluncur mulus (*smooth scrolling*).
  - **Expanding Pop-Out Cards**: Kartu media membesar secara elegan saat disentuh kursor (*hover/focus*), menampilkan tombol putar cepat, tombol Daftar Saya (*bookmark*), ringkasan genre, dan persentase kecocokan.
  - **Dynamic Filter Hub & Navigasi**: Tab filter (Semua, Film, Serial TV, Populer) yang responsif dan dropdown filter genre TMDB.
  - **Immersive Full-Page Detail View**: Halaman detail film dan serial TV dengan backdrop sinematik, metadata kru/cast, sinopsis lengkap, pemilihan musim (*season selector*), dan kisi episode dengan thumbnail 16:9.
- **Pemisahan Eksklusif Riwayat Lanjutkan Menonton (Continue Watching)**:
  - Tab Web (Anime & Donghua) hanya menampilkan riwayat tontonan anime/donghua dari Otakudesu dan Ani-Chin.
  - Tab Film & Series memiliki baris "Lanjutkan Menonton" tersendiri khusus judul film dan serial TV barat/Asia.
  - Masing-masing tab terisolasi dan tidak saling mencampur riwayat tontonan.
- **Pelacakan Waktu Tonton Real-Time & Resume Pemutaran**:
  - Progres streaming terekam secara live saat pemutaran berjalan (`player:timeupdate`) setiap 3 detik.
  - Menekan kartu Lanjutkan Menonton memutar video langsung dari detik terakhir yang ditonton (`startTime`).
- **Tombol Hapus Riwayat Tontonan (`&times;`)**:
  - Tombol hapus cepat pada sudut kartu tontonan untuk membersihkan riwayat tontonan anime maupun film secara mandiri tanpa reset data menyeluruh.
- **Subtitle Bahasa Indonesia Otomatis**:
  - Membaca subtitle Bahasa Indonesia secara otomatis dari manifest stream Idlix dan mengaktifkannya langsung ke player.

### Diubah (Changed)
- Peningkatan pemanggilan proxy HLS lokal untuk streaming film dan serial Idlix guna mencegah pemblokiran CORS dan proteksi CDN.
- Performa muat awal tab Film & Series kini menggunakan pemuatan bertahap (*lazy batching*) sehingga beranda terbuka secara instan.

---

## [1.2.0] - 2026-10-19

### Ditambahkan (Added)
- **Kontrol Layar Penuh YouTube**: Ketukan ganda (*double-click*) pada layar video kini beralih antara Layar Penuh (*Fullscreen*) dan Normal (*Unfullscreen*), konsisten dengan kebiasaan di YouTube.
- **Navigasi Episode Selanjutnya**:
  - Tombol fisik **Episode Selanjutnya** (`#btnNextEpisode`) disematkan langsung di bilah kontrol pemutar.
  - Pintasan keyboard **`Shift + N`** untuk melompat langsung ke episode berikutnya tanpa jeda.
  - Dukungan urutan episode dua arah (*bidirectional detection*: daftar episode menaik maupun menurun).
- **Pintasan Universal Lewati Intro (`S`)**: Menekan tombol `S` pada keyboard akan melompati 85 detik video (*durasi standar lagu pembuka anime*) kapan saja dan di mana saja.
- **Tombol Lewati Loading Startup**: Muncul otomatis setelah 10 detik jika proses loading jaringan berlangsung lambat, memungkinkan pengguna langsung masuk ke aplikasi.
- **Deteksi Mode Offline Otomatis**: Layar startup langsung ditutup seketika jika perangkat tidak memiliki koneksi internet, dan tab web menampilkan panel pemberitahuan offline yang bersih tanpa pesan error.
- **Prefetching Stream Episode**: Buffer stream episode berikutnya disiapkan di latar belakang menjelang akhir video untuk transisi pemutaran instan.

### Diubah (Changed)
- **Preloading Multi-Sumber Terpadu (Daftar Anime A-Z)**:
  - Mengambil data katalog secara paralel di latar belakang (`Promise.all`) menggabungkan 3 sumber sekaligus: Otakudesu, Kusonime, dan Ani-Chin (Donghua).
  - Tab "Daftar Anime" kini memuat semua sumber sejak awal startup dengan penanda warna sumber yang jelas (Biru, Hitam, Kuning) serta filter kategori.
- **Penyempurnaan Tombol Lewati Intro**:
  - Tombol *Lewati Intro* kini otomatis memudar (*fade out*) bersamaan dengan bilah kontrol saat mouse berhenti bergerak (*idle*).
  - Tombol lewati intro **tidak akan pernah muncul** jika video tidak memiliki data interval resmi dan valid, menjaga antarmuka tetap bersih.
  - Menekan tombol lewati intro dijamin **tidak mem-pause video** (*playback tetap berjalan mulus*).
- **Mesin AniSkip Multi-Musim**:
  - Peningkatan algoritma pencocokan MAL ID dan resolusi offset episode pada serial bersambung multi-musim (contoh: *Black Clover Season 2*, dll.).
  - Mencegah penggunaan stempel waktu intro palsu dari musim sebelumnya serta menolak interval yang tidak logis/melebihi durasi video.

### Dihapus (Removed)
- **Notifikasi Unduhan Streaming Lambat**: Menghilangkan toast dialog rekomendasi unduh saat streaming terasa lambat yang sebelumnya mengganggu kenyamanan menonton.

---

## [1.1.1] - 2026-10-16

### Ditambahkan (Added)
- **In-App Auto-Updater**: Pengunduh installer resmi (.exe) langsung di dalam aplikasi dengan indikator persentase, total ukuran megabyte, dan kecepatan unduh real-time.
- **Instalasi Otomatis & Restart Hening**: Menjalankan paket instalasi pembaruan dan merestart aplikasi secara mulus.
- **Pintasan Menu Tray**: Opsi "Periksa Pembaruan..." pada menu klik kanan icon baki sistem (*System Tray*).

---

## [1.1.0] - 2026-10-15

### Ditambahkan (Added)
- **Integrasi Batch Kusonime**: Fitur unduh batch episode lengkap dengan pemilihan mirror otomatis berdasarkan resolusi.
- **Ekstraksi Arsip Otomatis**: Otomatis mengekstrak arsip RAR/ZIP serial anime ke folder koleksi lokal.
- **Pemisahan Folder Unduhan**: Pengaturan folder unduhan khusus yang terpisah dari folder video utama.
- **Autoplay Instan**: Transisi langsung ke episode selanjutnya tanpa hitung mundur 5 detik.

---

## [1.0.1] - 2026-10-14

### Diperbaiki (Fixed)
- Pembongkaran biner FFmpeg dan FFprobe dari asar untuk mengatasi error `spawn ENOENT` pada instalasi Windows.

---

## [1.0.0] - 2026-10-14

### Rilis Perdana (Initial Release)
- Pemutar video desktop berbasis Electron dan FFmpeg dengan kontrol khas YouTube (kecepatan 4x, 2x hold-to-boost, pintasan penuh, multi-codec).

