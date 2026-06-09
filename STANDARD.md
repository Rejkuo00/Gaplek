# 🂓 Standar UX & Sinkronisasi Game Gaple (Domino)

Dokumen ini mendefinisikan standar mutlak untuk aturan permainan, alur interaksi pemain mobile, aturan penskalaan papan dinamis, dan mekanisme sinkronisasi server-client untuk Game Gaple Multiplayer. Semua perubahan kode di masa mendatang harus mematuhi panduan di bawah ini.

---

## 1. Aturan Countdown & Sinkronisasi Bot (Aturan Mutlak)
*   **Penguncian Giliran Bot:** Ketika ronde dimulai atau ronde baru dipicu, bot/AI **dilarang keras** melakukan langkah sebelum animasi hitung mundur (*countdown*) selesai di sisi client.
*   **Mekanisme Sinkronisasi Berbasis Event:**
    *   Server memblokir jalannya permainan selama `room.countdownActive = true`.
    *   Client menampilkan animasi kocok kartu (*shuffle*) selama 1.5 detik, dilanjutkan dengan hitung mundur angka (3 $\rightarrow$ 2 $\rightarrow$ 1 $\rightarrow$ Mulai) selama 3 detik.
    *   Begitu hitung mundur di browser selesai (0 detik), client mengirimkan event `countdown_finished` ke server.
    *   Server menerima event tersebut, mengubah `room.countdownActive = false`, lalu memicu jalannya bot atau timer pemain manusia.
*   **Penanganan Reconnect & Reload:**
    *   Server mengirim status `countdownActive` saat event `game_started` dikirim.
    *   Jika pemain melakukan *refresh* halaman saat game sudah berjalan (`countdownActive` bernilai `false`), client **tidak boleh** memutar ulang hitung mundur melainkan langsung menampilkan papan permainan aktif.
    *   Variabel `room.countdownStarted` harus di-reset menjadi `false` setiap kali ronde baru dimulai agar proses *reconnect* di ronde baru mendapatkan penanganan hitung mundur yang tepat.

---

## 2. Kontrol & Interaksi Mobile-Friendly
*   **Single-Tap Placement (Satu Kali Klik):**
    *   Pengguna dilarang diminta mengetik arah peletakan kartu atau menekan tombol konfirmasi tambahan. Sebagian besar pemain menggunakan HP/mobile.
    *   Ketika kartu yang dipilih hanya memiliki **satu** penempatan valid (kiri saja atau kanan saja), mengklik kartu tersebut harus langsung meletakkannya di meja.
    *   Jika kartu memiliki **dua** penempatan valid (kiri dan kanan), sistem harus menampilkan overlay layar terbagi (*split-screen trigger overlay*) dengan tombol besar yang mudah ditekan dengan jempol:
        *   Sisi kiri layar untuk menaruh di ujung kiri papan.
        *   Sisi kanan layar untuk menaruh di ujung kanan papan.
    *   Menekan salah satu sisi langsung meletakkan kartu di meja secara instan.

---

## 3. Penskalaan Baris Kartu Papan Dinamis (Maksimal 2 Baris)
*   **Pembatasan Visual:** Kartu-kartu yang tersusun di meja tidak boleh bertumpuk atau melipat menjadi 3 baris atau lebih. Papan harus dibatasi **maksimal hanya 2 baris** agar terlihat lapang dan bersih di layar HP terkecil sekalipun.
*   **Formula Penskalaan Matematis Dinamis:**
    *   Penskalaan tidak menggunakan batas statik, melainkan dihitung berdasarkan rasio lebar papan:
        ```javascript
        const parentWidth = boardContainer.parentElement.clientWidth;
        const avgCardWidth = 72; // Lebar kartu rata-rata + gap (px)
        const totalUnscaledWidth = cardCount * avgCardWidth;
        
        let scale = maxScale; // Desktop: 0.95, Mobile: 0.85
        if (totalUnscaledWidth > parentWidth) {
            // Formula untuk menjamin muatan maksimal 2 baris (rasio toleransi 90% lebar kontainer)
            scale = (2 * parentWidth * 0.9) / totalUnscaledWidth;
            // Batas minimal skala (Desktop: 0.5, Mobile: 0.35)
            if (scale < minScale) scale = minScale;
        }
        boardContainer.style.transform = `scale(${scale})`;
        ```

---

## 4. Indikator Batas Waktu Giliran (Turn Timer)
*   **Turn Timer 15 Detik:** Setiap giliran bermain memiliki batas waktu maksimal 15 detik.
*   **Garis Batas Waktu (Cyan to Red Progress Bar):**
    *   Sebuah garis pengukur waktu (`.timer-fill`) diletakkan tepat di bawah nama pemain aktif.
    *   Lebar bar berkurang secara *real-time* dari 100% menjadi 0% mengikuti stempel waktu server (`turnStartTime`).
    *   Ketika sisa waktu berpikir **kurang dari 30%** (di bawah 4.5 detik), warna garis otomatis bertransisi menjadi **merah neon terang (`#ef4444`)** dengan efek bayangan menyala sebagai indikator kritis.
*   **Auto-Play / Auto-Pass Server-Side:**
    *   Jika waktu berpikir habis, server otomatis memainkan kartu terbaik milik pemain aktif.
    *   Jika pemain tidak memiliki kartu yang valid, server secara otomatis mem-`PASS` giliran pemain tersebut.

---

## 5. Animasi & Efek Grafis Premium
*   **Animasi Banting Kartu Fisik (`boardTileEnter`):**
    *   Setiap kartu baru yang masuk ke meja dilarang muncul secara instan.
    *   Kartu harus masuk dengan efek banting domino fisik: dimulai dari `scale(1.6)` melayang dengan bayangan tebal dan efek blur, lalu jatuh membentur meja hingga `scale(0.95)`, dan menetap di `scale(1.0)`.
*   **Highlight Ujung Papan (No Labels):**
    *   Ujung kiri dan kanan barisan kartu tidak boleh diberi label tulisan teks ("Kiri" / "Kanan").
    *   Sistem menandai ujung secara visual dengan memberikan **neon glowing border** yang berdenyut lambat:
        *   Ujung kiri: Cahaya **Neon Cyan** (`#06b6d4`).
        *   Ujung kanan: Cahaya **Neon Purple/Magenta** (`#a855f7`).
