import path from "node:path";
import fsPromises from "node:fs/promises";
import sqlite3Package from "sqlite3";

const sqlite3 = sqlite3Package.verbose();

let db = null;
let currentDbPath = "";

function resolveDbPath(customDbPath) {
  const raw = String(customDbPath ?? "./serverscan_local.db").trim();
  return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
}

function openDatabase(filePath) {
  return new Promise((resolve, reject) => {
    const instance = new sqlite3.Database(filePath, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(instance);
    });
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) {
        reject(err);
        return;
      }
      resolve(this);
    });
  });
}

function dbExec(sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(row);
    });
  });
}

async function appendNewRows(insertIgnoreSql, valueRows) {
  await dbRun("BEGIN IMMEDIATE TRANSACTION");

  let inserted = 0;
  try {
    for (const params of valueRows) {
      const result = await dbRun(insertIgnoreSql, params);
      if (result.changes > 0) {
        inserted++;
      }
    }
    await dbRun("COMMIT");
  } catch (err) {
    try {
      await dbRun("ROLLBACK");
    } catch {
      // noop
    }
    throw err;
  }

  return inserted;
}

export function getDatabasePath() {
  return currentDbPath;
}

async function cleanupWalArtifacts() {
  if (!currentDbPath) {
    return;
  }

  const walPath = `${currentDbPath}-wal`;
  const shmPath = `${currentDbPath}-shm`;

  for (const filePath of [walPath, shmPath]) {
    try {
      await fsPromises.unlink(filePath);
    } catch (err) {
      if (err.code !== "ENOENT") {
        console.warn(`[ServerScan] Gagal hapus file ${path.basename(filePath)}: ${err.message}`);
      }
    }
  }
}

export async function initializeDatabase({ dbPath } = {}) {
  currentDbPath = resolveDbPath(dbPath);
  db = await openDatabase(currentDbPath);

  await dbExec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;

    CREATE TABLE IF NOT EXISTS day_scans (
      tanggal TEXT NOT NULL,
      jam TEXT NOT NULL,
      no_kandang INTEGER,
      jumlah_telur INTEGER,
      received_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_day_scans_unique
      ON day_scans (tanggal, jam, no_kandang);

    CREATE TABLE IF NOT EXISTS week_summary (
      tanggal TEXT NOT NULL,
      total_telur INTEGER,
      received_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_week_summary_unique
      ON week_summary (tanggal);

    CREATE TABLE IF NOT EXISTS month_summary (
      tanggal TEXT NOT NULL,
      total_telur INTEGER,
      received_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_month_summary_unique
      ON month_summary (tanggal);
  `);
}

export async function persistValidatedPayload({ fileName, rows }) {
  const normalizedName = String(fileName ?? "").toLowerCase();

  if (normalizedName === "day.csv") {
    const validRows = rows
      .filter((row) => row.tanggal && row.jam)
      .map((row) => [row.tanggal, row.jam, row.noKandang ?? null, row.jumlahTelur ?? null]);

    const inserted = await appendNewRows(
      "INSERT OR IGNORE INTO day_scans (tanggal, jam, no_kandang, jumlah_telur) VALUES (?, ?, ?, ?)",
      validRows,
    );

    const existing = await dbGet("SELECT COUNT(*) AS total FROM day_scans");

    return {
      table: "day_scans",
      received: validRows.length,
      newInserted: inserted,
      skipped: validRows.length - inserted,
      totalInDb: existing.total,
    };
  }

  if (normalizedName === "week.csv") {
    const validRows = rows
      .filter((row) => row.tanggal)
      .map((row) => [row.tanggal, row.totalTelur ?? null]);

    const inserted = await appendNewRows(
      "INSERT OR IGNORE INTO week_summary (tanggal, total_telur) VALUES (?, ?)",
      validRows,
    );

    const existing = await dbGet("SELECT COUNT(*) AS total FROM week_summary");

    return {
      table: "week_summary",
      received: validRows.length,
      newInserted: inserted,
      skipped: validRows.length - inserted,
      totalInDb: existing.total,
    };
  }

  if (normalizedName === "month.csv") {
    const validRows = rows
      .filter((row) => row.tanggal)
      .map((row) => [row.tanggal, row.totalTelur ?? null]);

    const inserted = await appendNewRows(
      "INSERT OR IGNORE INTO month_summary (tanggal, total_telur) VALUES (?, ?)",
      validRows,
    );

    const existing = await dbGet("SELECT COUNT(*) AS total FROM month_summary");

    return {
      table: "month_summary",
      received: validRows.length,
      newInserted: inserted,
      skipped: validRows.length - inserted,
      totalInDb: existing.total,
    };
  }

  throw new Error(`fileName tidak didukung: ${fileName}`);
}

export async function closeDatabase() {
  if (!db) {
    await cleanupWalArtifacts();
    return;
  }

  try {
    await dbExec("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch (err) {
    console.warn(`[ServerScan] Gagal checkpoint WAL sebelum shutdown: ${err.message}`);
  }

  await new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });

  db = null;
  await cleanupWalArtifacts();
}
