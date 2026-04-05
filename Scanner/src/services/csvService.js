import fsPromises from "node:fs/promises";
import path from "node:path";

const UPLOAD_ERROR_LOG_COOLDOWN_MS = 30000;
const uploadErrorStateByFile = new Map();

function toInt(value) {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatDateId(yyyymmdd) {
  const raw = String(yyyymmdd ?? "").trim();
  if (!/^\d{8}$/.test(raw)) return "";

  const yyyy = raw.slice(0, 4);
  const mm = raw.slice(4, 6);
  const dd = raw.slice(6, 8);

  const year = Number(yyyy);
  const month = Number(mm);
  const day = Number(dd);

  if (month < 1 || month > 12) return "";
  if (day < 1 || day > 31) return "";

  const d = new Date(Date.UTC(year, month - 1, day));
  const ok =
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day;

  if (!ok) return "";

  return `${dd}-${mm}-${yyyy}`;
}

const ACTIVE_CSV_FILES = ["day.csv"];

export async function getCsvFiles(filesDir) {
  const entries = await fsPromises.readdir(filesDir);
  return entries.filter(
    (name) =>
      name.toLowerCase().endsWith(".csv") &&
      ACTIVE_CSV_FILES.includes(name.toLowerCase()),
  );
}

export async function parseCsvByPosition(filePath) {
  const fileContent = await fsPromises.readFile(filePath, "utf8");
  const lines = fileContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines.slice(1).map((line) => line.split(",").map((col) => col.trim()));
}

export function mapRowsForConsole(fileName, rows) {
  const normalizedName = fileName.toLowerCase();

  if (normalizedName === "day.csv") {
    return rows.map((cols) => ({
      Tanggal: formatDateId(cols[0] ?? ""),
      Jam: cols[1] ?? "",
      "No Kandang": toInt(cols[2]),
      "Jumlah Telur": toInt(cols[3]),
    }));
  }

  if (normalizedName === "week.csv") {
    return rows.map((cols) => ({
      Tanggal: formatDateId(cols[0] ?? ""),
      "Total Telur (Minggu)": toInt(cols[1]),
    }));
  }

  if (normalizedName === "month.csv") {
    return rows.map((cols) => ({
      Tanggal: formatDateId(cols[0] ?? ""),
      "Total Telur (Bulan)": toInt(cols[1]),
    }));
  }

  return rows.map((cols) => ({
    Kolom1: cols[0] ?? "",
    Kolom2: cols[1] ?? "",
    Kolom3: cols[2] ?? "",
    Kolom4: cols[3] ?? "",
  }));
}

export function mapRowsForDb(fileName, rows) {
  const normalizedName = fileName.toLowerCase();

  if (normalizedName === "day.csv") {
    return rows.map((cols) => ({
      tanggal: formatDateId(cols[0] ?? ""),
      jam: cols[1] ?? "",
      noKandang: toInt(cols[2]),
      jumlahTelur: toInt(cols[3]),
    }));
  }

  if (normalizedName === "week.csv" || normalizedName === "month.csv") {
    return rows.map((cols) => ({
      tanggal: formatDateId(cols[0] ?? ""),
      totalTelur: toInt(cols[1]),
    }));
  }

  return [];
}

export async function checkAndProcessCsvFiles(filesDir, options = {}) {
  const { onRows, trigger = "manual" } = options;
  let csvFiles = [];

  try {
    csvFiles = await getCsvFiles(filesDir);
  } catch (err) {
    console.error(`Gagal membaca folder CSV (${filesDir}):`, err.message);
    return;
  }

  if (csvFiles.length === 0) {
    console.log(`[ScanEgg] Tidak ada file CSV aktif di folder: ${filesDir}`);
    return;
  }

  for (const fileName of csvFiles) {
    try {
      const filePath = path.join(filesDir, fileName);
      const rows = await parseCsvByPosition(filePath);
      const mappedRows = mapRowsForConsole(fileName, rows);

      console.log(
        `[ScanEgg] ${fileName} dibaca ${rows.length} baris. Trigger: ${trigger}.`,
      );

      if (onRows) {
        try {
          await onRows(fileName, rows);
        } catch (err) {
          const now = Date.now();
          const state = uploadErrorStateByFile.get(fileName) ?? {
            lastLoggedAt: 0,
            suppressedCount: 0,
          };

          if (now - state.lastLoggedAt >= UPLOAD_ERROR_LOG_COOLDOWN_MS) {
            const suppressedInfo =
              state.suppressedCount > 0
                ? ` (tambahan ${state.suppressedCount} error serupa disembunyikan)`
                : "";
            console.error(
              `[ScanEgg] Gagal kirim ${fileName} ke server:${suppressedInfo}`,
              err.message,
            );
            state.lastLoggedAt = now;
            state.suppressedCount = 0;
          } else {
            state.suppressedCount += 1;
          }

          uploadErrorStateByFile.set(fileName, state);
        }
      }

      if (mappedRows.length === 0) {
        console.log(`[ScanEgg] ${fileName} tidak punya data yang bisa diproses.`);
      }
    } catch (err) {
      console.error(`[ScanEgg] Gagal baca/parse file ${fileName}:`, err.message);
    }
  }
}
