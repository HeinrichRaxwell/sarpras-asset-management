-- Perbaiki tanggal peminjaman yang rusak (2026-2026-05) dan lengkapi riwayat 12 bulan.
DELETE FROM peminjaman;

INSERT INTO peminjaman (aset_kode,peminjam,unit,keperluan,tgl_pinjam,tgl_kembali_rencana,tgl_kembali_aktual,status,denda) VALUES
('AM-2019-0092','BTP Semarang','Seksi Jalan Rel','Pemadatan ballast jalur ganda Semarang Tawang','2025-12-03','2025-12-17','2025-12-16','Dikembalikan',0),
('AM-2018-0090','BTP Surabaya','Seksi Jalan Rel','Penggerindaan permukaan rel Petak Surabaya Gubeng','2025-12-15','2026-01-10','2026-01-09','Dikembalikan',0),
('AM-2016-0091','BTP Yogyakarta','Seksi Jalan Rel','Inspeksi geometri jalur Solo-Yogyakarta','2026-01-08','2026-01-22','2026-01-21','Dikembalikan',0),
('AM-2018-0087','Balai Yasa Manggarai','Seksi Sarana','Suplai daya sementara perawatan lokomotif','2026-01-19','2026-02-02','2026-02-04','Dikembalikan',1200000),
('AM-2020-0088','BTP Bandung','Seksi Jalan Rel','Penyambungan rel terputus Cikampek','2026-02-05','2026-02-19','2026-02-18','Dikembalikan',0),
('AM-2019-0034','Depo KRL Depok','Seksi Sarana','Rangkaian pengganti perawatan berkala','2026-02-14','2026-03-14','2026-03-13','Dikembalikan',0),
('AM-2021-0085','BTP Cirebon','Seksi Sinyal','Perbaikan kabel LAA terdampak longsor','2026-03-02','2026-03-16','2026-03-16','Dikembalikan',0),
('AM-2018-0044','Depo Kereta Yogyakarta','Seksi Sarana','Penambahan rangkaian masa angkutan Lebaran','2026-03-11','2026-04-11','2026-04-12','Dikembalikan',450000),
('AM-2023-0016','BTP Medan','Seksi Jalan Rel','Pemeriksaan jalur Divisi Regional I','2026-03-21','2026-04-04','2026-04-03','Dikembalikan',0),
('AM-2021-0001','Balai Yasa Cirebon','Seksi Sarana','Uji tarik rangkaian batubara','2026-04-03','2026-04-17','2026-04-17','Dikembalikan',0),
('AM-2020-0003','Depo KRL Bukit Duri','Seksi Sarana','Rangkaian cadangan lintas Bogor','2026-04-09','2026-05-09','2026-05-08','Dikembalikan',0),
('AM-2022-0093','BTP Jakarta','Seksi Umum','Mobilisasi tim inspeksi lintas Jakarta-Cikarang','2026-04-27','2026-05-11','2026-05-11','Dikembalikan',0),
('AM-2019-0096','BTP Yogyakarta','Seksi Umum','Siaga medis pekerjaan jembatan Serayu','2026-05-06','2026-05-20','2026-05-19','Dikembalikan',0),
('AM-2022-0052','BTP Surabaya','Seksi Sarana','Angkutan material perbaikan jembatan Brantas','2026-05-18','2026-06-01','2026-06-01','Dikembalikan',0),
('AM-2023-0005','Depo KRDE Padalarang','Seksi Sarana','Layanan pengganti KRD lintas Bandung','2026-05-26','2026-06-09','2026-06-10','Dikembalikan',280000),
('AM-2021-0024','Balai Yasa Pematang Siantar','Seksi Sarana','Perawatan lokomotif penugasan Sumatera','2026-06-04','2026-06-18','2026-06-17','Dikembalikan',0),
('AM-2021-0018','Depo KRL Rangkasbitung','Seksi Sarana','Penambahan rangkaian jam sibuk','2026-06-15','2026-07-13','2026-07-12','Dikembalikan',0),
('AM-2017-0054','BTP Semarang','Seksi Sarana','Angkutan aspal pekerjaan jalur ganda','2026-06-29','2026-07-13','2026-07-15','Dikembalikan',950000),
('AM-2022-0015','BTP Jakarta','Seksi Sinyal','Penggantian isolator LAA Manggarai-Cikarang','2026-07-08','2026-07-22','2026-07-21','Dikembalikan',0),
('AM-2020-0035','Depo KRL Depok','Seksi Sarana','Rangkaian tambahan masa libur sekolah','2026-07-20','2026-08-17','2026-08-16','Dikembalikan',0),
('AM-2019-0042','Depo Kereta Malang','Seksi Sarana','Rangkaian tambahan lintas Malang','2026-08-04','2026-08-18','2026-08-18','Dikembalikan',0),
('AM-2021-0049','BTP Surabaya','Seksi Sarana','Angkutan ballast pekerjaan Mojokerto','2026-08-17','2026-08-31','2026-08-30','Dikembalikan',0),
('AM-2023-0019','BTP Medan','Seksi Sarana','Angkutan pupuk masa panen','2026-09-02','2026-09-16','2026-09-16','Dikembalikan',0),
('AM-2022-0008','BTP Kertapati','Seksi Sarana','Angkutan batubara tambahan','2026-09-15','2026-10-13','2026-10-12','Dikembalikan',0),
('AM-2019-0038','Depo KRDE Padalarang','Seksi Sarana','Layanan lintas Bandung-Cicalengka','2026-10-01','2026-10-15','2026-10-15','Dikembalikan',0),
('AM-2022-0004','Depo KRL Depok','Seksi Sarana','Rangkaian uji coba lintas Bogor','2026-10-12','2026-11-09','2026-11-08','Dikembalikan',0),
('AM-2021-0094','BTP Bandung','Seksi Umum','Mobilisasi pengawas jalur ganda Padalarang','2026-10-27','2026-11-10','2026-11-10','Dikembalikan',0),
('AM-2020-0082','BTP Rangkasbitung','Seksi Sinyal','Pengujian interlocking pasca perawatan','2026-11-02','2026-11-16','2026-11-16','Dikembalikan',0),
('AM-2023-0010','Depo LRT Jatimulya','Seksi Sarana','Rangkaian tambahan uji operasi','2026-11-05','2026-12-03',NULL,'Dipinjam',0),
('AM-2021-0036','Depo KRL Bukit Duri','Seksi Sarana','Rangkaian cadangan perawatan berkala','2026-11-09','2026-12-07',NULL,'Dipinjam',0),
('AM-2020-0017','Balai Yasa Yogyakarta','Seksi Sarana','Perbaikan sistem pendingin','2026-11-12','2026-11-26',NULL,'Dipinjam',0),
('AM-2018-0027','BTP Semarang','Seksi Sarana','Uji beban rangkaian barang','2026-11-14','2026-11-20',NULL,'Dipinjam',1450000),
('AM-2020-0028','Balai Yasa Cirebon','Seksi Sarana','Perawatan bogie di luar depo asal','2026-11-16','2026-11-21',NULL,'Dipinjam',780000);

UPDATE aset SET status = 'Aktif' WHERE status = 'Dipinjam';
UPDATE aset SET status = 'Dipinjam' WHERE kode IN (
  'AM-2023-0010','AM-2021-0036','AM-2020-0017','AM-2018-0027','AM-2020-0028'
);
