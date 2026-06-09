# 🂓 Cetak Biru Pengembangan Web Game Gaple (Domino) Multiplayer

Dokumen ini berisi perencanaan arsitektur, fitur, logika sistem, serta panduan antarmuka untuk membangun aplikasi game Gaple (Domino) multiplayer berbasis web yang dilengkapi dengan fitur asisten strategi otomatis dan analisis pasca-pertandingan (*Post-Match Breakdown*) tanpa menggunakan LLM.

---

## 1. Konsep & Aturan Utama Permainan (Core Gameplay)

*   **Jumlah Pemain:** 4 orang per kamar (Mode Individu atau Tim 2vs2).
*   **Total Kartu:** 28 kartu domino standar (Balak 0-0 hingga Balak 6-6). Setiap pemain mendapatkan 7 kartu secara acak pada awal ronde.
*   **Penentu Giliran Pertama:** Pemain yang memegang kartu balak tertinggi (Balak 6-6) pada ronde pertama, atau sistem acak/pemenang ronde sebelumnya untuk ronde berikutnya.
*   **Mekanisme Langkah:** Pemain membuang kartu secara bergantian ke salah satu dari dua ujung barisan kartu di papan (kiri atau kanan) yang angkanya cocok.
    *   **Aturan Unplayable Cards:** Jika pemain sedang giliran jalan dan tidak memiliki kartu yang cocok sama sekali di tangannya:
        *   Semua kartu di tangannya akan dikelilingi oleh lingkaran/border merah berkedip sebagai penanda tidak ada kartu yang bisa dikeluarkan.
        *   Bila salah satu kartu diklik, sistem akan mengarahkan pemain secara visual (efek getar/bounce) untuk menekan tombol **PASS**.
        *   Tombol **PASS** hanya akan muncul apabila pemain benar-benar tidak memiliki kartu yang bisa dikeluarkan. Jika ada minimal 1 kartu yang bisa ditaruh, tombol **PASS** akan disembunyikan untuk mencegah kecurangan/kesalahan pemain.
*   **Kondisi Kemenangan & Multi-Round:**
    *   **Pengaturan Ronde:** Pemain dapat mengatur jumlah ronde permainan (misalnya 1 ronde, 3 ronde, atau 5 ronde) dan jumlah taruhan chip sebelum memulai pencarian lawan (matchmaking).
    *   **Normal:** Pemain pertama yang berhasil menghabiskan seluruh kartu di tangannya memenangkan ronde tersebut.
    *   **Geplek / Gapped (Block):** Permainan buntu di mana tidak ada satu pun pemain yang bisa melangkah lagi. Pemenang ditentukan berdasarkan jumlah total nilai/bulatan kartu tersisa di tangan yang paling kecil.
    *   **Akumulasi Skor:** Di akhir setiap ronde, setiap pemain yang kalah mengumpulkan poin setara dengan total bulatan kartu sisa di tangan mereka (pemenang ronde mendapatkan 0 poin). Setelah semua ronde selesai, pemain dengan total akumulasi poin terkecil dinyatakan sebagai Pemenang Utama dan berhak atas chip taruhan.

---

## 2. Arsitektur Sistem & Tech Stack

Aplikasi ini menggunakan pendekatan *Event-Driven Architecture* untuk menangani komunikasi *real-time* dengan latensi rendah, serta pemisahan fungsi yang tegas antara server dan client demi mencegah kecurangan (*anti-cheat*).

```text
[ Client / Browser ] 
       │  ▲
       │  │ (Event: "play_card" / "update_state") via WebSockets
       ▼  │
[ Server (Node.js/FastAPI) ] ─── (Cek Validasi & Skor Heuristik)
       │  ▲
       │  │ (Simpan/Ambil State Kamar Sementara)
       ▼  │
  [ In-Memory DB (Redis) ]
```

**Teknologi yang Digunakan:**
*   **Frontend:** React.js / Next.js, Tailwind CSS (Styling), Framer Motion (Animasi Kartu), Zustand / Redux Toolkit (State Management Lokal).
*   **Backend:** Node.js (Express) atau Python (FastAPI).
*   **Real-time Communication:** Socket.io (WebSockets).
*   **Database Sementara (In-Memory):** Redis (Manajemen antrean matchmaking, state kamar aktif, dan log pertandingan sementara).
*   **Database Utama:** PostgreSQL / MongoDB (Penyimpanan akun user, data statistik, level, dan riwayat pertandingan permanen).

---

## 3. Siklus Pengguna End-to-End (User Journey Flow)

Sistem mengelola data pengguna melalui lima fase utama:

**Fase 1: Autentikasi (Login/Register)**
*   User masuk menggunakan Email/Password atau Google Sign-In via REST API.
*   Server memvalidasi kredensial dan menerbitkan JWT (JSON Web Token) yang disimpan dengan aman di browser (`httpOnly` cookie atau `localStorage`).

**Fase 2: Lobby & Matchmaking (Mencari Lawan)**
*   User sukses login $\rightarrow$ Koneksi Socket.io dibuka dengan mengirimkan JWT sebagai validasi identitas (handshake).
*   Saat user klik "Main Cepat", ID mereka masuk ke antrean (Queue) di Redis.
*   Matchmaker loop di server secara berkala memeriksa antrean. Begitu terkumpul 4 pemain, server membuat Room ID baru dan memasukkan keempat pemain ke kamar tersebut.

**Fase 3: Gameplay (Di Dalam Meja)**
*   Server mengacak dan membagikan 7 kartu ke setiap pemain (Hanya jumlah kartu lawan yang dikirim ke browser lain untuk mencegah eksploitasi kode).
*   Setiap langkah pemain dikirim ke server, divalidasi kecocokannya, dihitung potensi kekeliruannya (blunder), dicatat ke dalam log, lalu disiarkan (broadcast) ke pemain lain dalam kamar yang sama.

**Fase 4: Post-Match (Analisis Pasca-Game)**
*   Game berakhir $\rightarrow$ Server mengubah status kamar menjadi `GAME_OVER`.
*   Server memperbarui statistik permanen user di database utama (Menang/Kalah, XP, Level).
*   Server menyaring data log pertandingan yang berjalan dan mengirimkan objek analisis ke frontend pemain yang kalah.

**Fase 5: Keluar Sistem (Logout)**
*   User klik "Logout" $\rightarrow$ Token JWT di sisi browser dihapus dan fungsi `socket.disconnect()` dijalankan.
*   *Catatan Proteksi:* Jika user terputus/logout secara paksa di tengah permainan, sistem backend akan mendeteksi status offline dan otomatis menggantikan posisi user dengan BOT/AI agar sisa pemain dapat melanjutkan game.

---

## 4. Logika Fitur Cerdas (Tanpa LLM)

Fitur Rekomendasi Strategi dan Analisis Kekalahan berjalan menggunakan algoritma matematika murni (Rule-Based Heuristic). Solusi ini menjamin kecepatan kalkulasi ($<5\text{ms}$), bebas biaya API, dan akurat secara mekanik game.

### A. Mesin Rekomendasi Langkah (In-Game Hint)
Setiap kali giliran pemain tiba, fungsi di backend mengevaluasi semua kartu yang bisa dipasang di tangan pemain menggunakan sistem pembobotan skor:
*   **Prioritas Kartu Balak (Skor +50):** Kartu kembar diutamakan keluar lebih dulu agar tidak mati di akhir game.
*   **Prioritas Densitas Angka (Skor +10 per Kartu):** Menghitung seberapa banyak angka kembar yang dipegang di tangan untuk mempertahankan kendali papan.
*   **Prioritas Nilai Bulatan Besar (Skor +Total Nilai Kartu):** Mengurangi risiko kalah poin jika terjadi Geplek.

### B. Deteksi Blunder & Post-Match Breakdown
Jika pemain membuang kartu yang memiliki skor jauh lebih rendah daripada kartu rekomendasi kalkulasi sistem, giliran tersebut ditandai sebagai `is_blunder: true`.
Teks analisis dibentuk menggunakan String Interpolation (Template Teks Statis) di frontend berdasarkan kode pesan dari server:

*   **Kasus Menyimpan Balak Terlalu Lama:**
    *"Ronde 3 Blunder: Anda membuang kartu [4-5], padahal Anda memegang Balak [2-2]. Menahan kartu balak terlalu lama berisiko mati langkah di akhir permainan."*
*   **Kasus Menutup Jalan Sendiri:**
    *"Ronde 7 Peringatan: Anda menutup ujung angka 4. Langkah ini keliru karena Anda masih memegang 3 kartu berangka 4 lainnya, sehingga memaksa Anda melakukan 'Pass' pada ronde berikutnya."*
*   **Kasus Kalah Poin Saat Geplek (Block):**
    *"Permainan berakhir buntu (Geplek)! Anda kalah karena total sisa kartu Anda bernilai 24 poin. Evaluasi: Anda terlalu lama menyimpan kartu-kartu berbobot besar."*

---

## 5. Struktur Folder Proyek (Backend)

```text
├── config/             # Konfigurasi Database Utama & Redis
├── controllers/        # Handler REST API (authController.js untuk Login/Logout)
├── models/             # Skema Database (User.js, MatchHistory.js)
├── game/               # LOGIKA MULTIPLAYER CORE
│   ├── RoomManager.js  # Mengatur antrean dan alokasi kamar pemain
│   ├── GameLogic.js    # Aturan main Gaple (Acak kartu, validasi langkah, cek geplek)
│   └── HeuristicAI.js  # Mesin hitung rekomendasi & analisis blunder
├── sockets/            # Handler Event Socket.io (connection, play_card, disconnect)
└── server.js           # Entry point aplikasi utama
```



cd backend
npm install   # (hanya jika belum terinstal)
node server.js


cd frontend
npm run dev
