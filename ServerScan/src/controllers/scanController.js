import { persistValidatedPayload } from "../database/database.js";
import { validateScanPayload } from "../services/validationService.js";

const listKandang = ["1", "2", "3", "4", "5", "6"];

export function createScanController({ apiKey }) {
  function assertApiKey(req, res) {
    if (!apiKey) {
      return true;
    }

    const incomingKey = String(req.headers["x-api-key"] ?? "").trim();
    if (incomingKey !== apiKey) {
      res.status(401).json({ ok: false, message: "API key tidak valid." });
      return false;
    }

    return true;
  }

  async function ingestScan(req, res) {
    if (!assertApiKey(req, res)) {
      return;
    }

    const validation = validateScanPayload(req.body);
    if (!validation.isValid) {
      res.status(400).json({
        ok: false,
        message: "Validasi gagal.",
        errors: validation.errors,
      });
      return;
    }

    try {
      const persisted = await persistValidatedPayload(validation.normalizedPayload);

      res.status(200).json({
        ok: true,
        message: persisted.newInserted > 0
          ? `${persisted.newInserted} baris baru ditambahkan, ${persisted.skipped} baris sudah ada (dilewati).`
          : "Tidak ada data baru. Semua baris sudah ada di database.",
        fileName: validation.normalizedPayload.fileName,
        savedToTable: persisted.table,
        received: persisted.received,
        newInserted: persisted.newInserted,
        skipped: persisted.skipped,
        totalInDb: persisted.totalInDb,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: "Gagal menyimpan data valid ke database lokal test.",
        error: err.message,
      });
    }
  }

  function health(req, res) {
    res.status(200).json({
      ok: true,
      service: "ServerScan",
      now: new Date().toISOString(),
    });
  }

  return {
    ingestScan,
    health,
  };
}
