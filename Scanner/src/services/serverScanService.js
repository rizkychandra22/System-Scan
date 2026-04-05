import { mapRowsForDb } from "./csvService.js";

const DEFAULT_INGEST_PATH = "/api/scans/ingest";
const DEFAULT_TIMEOUT_MS = 8000;

function normalizeBaseUrl(baseUrl) {
  const normalized = String(baseUrl ?? "").trim();

  if (!normalized) {
    throw new Error("SERVER_SCAN_URL belum diatur.");
  }

  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
}

function normalizeIngestPath(ingestPath) {
  const raw = String(ingestPath ?? DEFAULT_INGEST_PATH).trim();

  if (!raw) {
    return DEFAULT_INGEST_PATH;
  }

  return raw.startsWith("/") ? raw : `/${raw}`;
}

function toPositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

export function createServerScanClient({ baseUrl, ingestPath, apiKey, timeoutMs } = {}) {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const normalizedPath = normalizeIngestPath(ingestPath);
  const requestTimeoutMs = toPositiveInt(timeoutMs, DEFAULT_TIMEOUT_MS);
  const targetUrl = `${normalizedBaseUrl}${normalizedPath}`;

  async function sendFileRows(fileName, rows) {
    const mappedRows = mapRowsForDb(fileName, rows);

    if (mappedRows.length === 0) {
      console.warn(`[ServerScan] Lewati ${fileName}: format tidak dikenali atau data kosong.`);
      return;
    }

    const payload = {
      source: "ScanEgg",
      fileName,
      scannedAt: new Date().toISOString(),
      rows: mappedRows,
    };

    const headers = {
      "Content-Type": "application/json",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const abortController = new AbortController();
    const timeout = setTimeout(() => {
      abortController.abort();
    }, requestTimeoutMs);

    try {
      const response = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const responseText = await response.text();
        throw new Error(
          `HTTP ${response.status} ${response.statusText} - ${responseText.slice(0, 300)}`,
        );
      }

      console.log(`[ServerScan] ${fileName} terkirim (${mappedRows.length} baris).`);
    } catch (err) {
      if (err.name === "AbortError") {
        throw new Error(`[ServerScan] Timeout setelah ${requestTimeoutMs} ms saat kirim ${fileName}.`);
      }

      const causeCode = err?.cause?.code ? ` (${err.cause.code})` : "";
      const causeMessage = err?.cause?.message ? ` - ${err.cause.message}` : "";
      throw new Error(
        `[ServerScan] Gagal kirim ${fileName}: ${err.message}${causeCode}${causeMessage}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    getTargetUrl() {
      return targetUrl;
    },
    sendFileRows,
  };
}
