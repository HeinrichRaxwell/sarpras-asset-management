-- Isi asset_log dari riwayat mutasi, servis, dan peminjaman yang sudah ada
-- (jejak aktivitas nyata, bukan data fiktif).
INSERT INTO asset_log (aset_kode, aksi, aktor, detail, waktu)
SELECT m.aset_kode, 'MUTASI', 'admin', 'Mutasi aset: ' || m.alasan || ' (BAST ' || m.no_bast || ')', m.tanggal || ' 09:00:00'
FROM mutasi m
WHERE NOT EXISTS (SELECT 1 FROM asset_log l WHERE l.aset_kode = m.aset_kode AND l.aksi = 'MUTASI' AND substr(l.waktu,1,10) = m.tanggal);

INSERT INTO asset_log (aset_kode, aksi, aktor, detail, waktu)
SELECT s.aset_kode, 'SERVIS', 'teknisi', 'Servis ' || s.jenis || ': ' || s.masalah, s.tanggal || ' 10:30:00'
FROM servis s
WHERE NOT EXISTS (SELECT 1 FROM asset_log l WHERE l.aset_kode = s.aset_kode AND l.aksi = 'SERVIS' AND substr(l.waktu,1,10) = s.tanggal);

INSERT INTO asset_log (aset_kode, aksi, aktor, detail, waktu)
SELECT p.aset_kode, 'PEMINJAMAN', 'admin', 'Peminjaman oleh ' || p.peminjam || ' (' || p.unit || ')', p.tgl_pinjam || ' 08:15:00'
FROM peminjaman p
WHERE NOT EXISTS (SELECT 1 FROM asset_log l WHERE l.aset_kode = p.aset_kode AND l.aksi = 'PEMINJAMAN' AND substr(l.waktu,1,10) = p.tgl_pinjam);

INSERT INTO asset_log (aset_kode, aksi, aktor, detail, waktu)
SELECT a.kode, 'REGISTRASI', 'admin', 'Aset terdaftar: ' || a.nama, a.tanggal_perolehan || ' 11:00:00'
FROM aset a
WHERE NOT EXISTS (SELECT 1 FROM asset_log l WHERE l.aset_kode = a.kode AND l.aksi = 'REGISTRASI');