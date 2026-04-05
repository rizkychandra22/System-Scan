import "dotenv/config";
import express from "express";
import path from "node:path";
import { createScanController } from "./controllers/scanController.js";

// Initialize Express app and set up 
const app = express();
const filesDir = process.env.SCANEGG_CSV_DIR
  ? path.resolve(process.env.SCANEGG_CSV_DIR)
  : path.resolve(process.cwd(), "..", "AppCamScan", "excel");
const RELOAD_DEBOUNCE_MS = 300;
const PERIODIC_RESYNC_INTERVAL_MS = Number.parseInt(
  String(process.env.SCANEGG_PERIODIC_RESYNC_MS ?? "60000"),
  10,
);
const scanController = createScanController({
  filesDir,
  reloadDebounceMs: RELOAD_DEBOUNCE_MS,
  periodicResyncIntervalMs: Number.isNaN(PERIODIC_RESYNC_INTERVAL_MS)
    ? 60000
    : PERIODIC_RESYNC_INTERVAL_MS,
  serverScanBaseUrl: process.env.SERVER_SCAN_URL,
  serverScanIngestPath: process.env.SERVER_SCAN_INGEST_PATH,
  serverScanApiKey: process.env.SERVER_SCAN_API_KEY,
  serverScanTimeoutMs: process.env.SERVER_SCAN_TIMEOUT_MS,
});

// Function to gracefully shutdown the server and stop the scan controller
async function shutdownAndExit(exitCode) {
  await scanController.stopSync();
  process.exit(exitCode);
}

// Start the server and handle any startup errors
async function start() {
  try {
    await scanController.startSync();

    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`[ScanEgg] Service aktif di port ${port}. Folder CSV: ${filesDir}`);
    });
  } catch (err) {
    console.error("Gagal saat startup:", err.message);
    process.exitCode = 1;
  }
}

// Handle graceful shutdown on SIGINT and SIGTERM signals
process.on("SIGINT", () => {
  void shutdownAndExit(0);
});

process.on("SIGTERM", () => {
  void shutdownAndExit(0);
});

start();
