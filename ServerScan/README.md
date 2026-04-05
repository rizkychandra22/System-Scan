# ServerScan

Server penerima data dari ScanEgg untuk validasi dan penyimpanan ke SQLite lokal (testing).

## Alur
1. ScanEgg kirim payload ke `POST /api/scans/ingest`.
2. ServerScan validasi struktur dan nilai data.
3. Jika valid, data disimpan ke database lokal SQLite.

## Endpoint
- `GET /health`
- `POST /api/scans/ingest`

## Setup
1. Copy `.env.example` menjadi `.env`.
2. Install dependency: `npm install`.
3. Jalankan server: `npm run dev` atau `npm start`.

## Environment
- `PORT`: default `4000`
- `SERVER_SCAN_API_KEY`: opsional, jika diisi maka ScanEgg wajib kirim header `x-api-key`
- `LOCAL_DB_PATH`: path file sqlite lokal untuk testing

## Payload dari ScanEgg
```json
{
  "source": "ScanEgg",
  "fileName": "day.csv",
  "scannedAt": "2026-03-11T10:00:00.000Z",
  "rows": [
    {
      "tanggal": "11-03-2026",
      "jam": "08:00",
      "noKandang": 1,
      "jumlahTelur": 42
    }
  ]
}
```
