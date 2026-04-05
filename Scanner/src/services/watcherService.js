import fs from "node:fs";
import path from "node:path";
import { getCsvFiles } from "./csvService.js";

export function createRealtimeCsvWatcher({
  filesDir,
  onReload,
  reloadDebounceMs = 300,
  staleThresholdMs = 120000,
  healthCheckIntervalMs = 15000,
  periodicResyncIntervalMs = 60000,
  watcherReconnectDelayMs = 3000,
}) {
  let reloadTimer = null;
  let isReloading = false;
  let hasPendingReload = false;
  let directoryWatcher = null;
  let healthCheckTimer = null;
  let periodicResyncTimer = null;
  let reconnectTimer = null;
  let isStopped = false;
  let scannerInactiveLogged = false;
  let lastCsvActivityAt = Date.now();
  const polledFileWatchers = new Map();

  function scheduleReload(reason, options = {}) {
    const { markCsvActivity = true } = options;

    if (reloadTimer) {
      clearTimeout(reloadTimer);
    }

    if (markCsvActivity) {
      lastCsvActivityAt = Date.now();
    }

    reloadTimer = setTimeout(() => {
      void reloadCsvFiles(reason);
    }, reloadDebounceMs);
  }

  async function reloadCsvFiles(reason) {
    if (isReloading) {
      hasPendingReload = true;
      return;
    }

    isReloading = true;
    try {
      console.log(`[Watcher] Deteksi perubahan CSV: ${reason}`);
      await onReload(reason);
    } catch (err) {
      console.error("Gagal saat reload CSV:", err.message);
    } finally {
      isReloading = false;
      if (hasPendingReload) {
        hasPendingReload = false;
        scheduleReload("perubahan beruntun");
      }
    }
  }

  async function syncPolledFileWatchers() {
    let csvFiles = [];

    try {
      csvFiles = await getCsvFiles(filesDir);
    } catch (err) {
      console.error("Gagal sinkron watcher file CSV:", err.message);
      return;
    }

    const nextFiles = new Set(csvFiles.map((name) => path.join(filesDir, name)));

    for (const [filePath] of polledFileWatchers) {
      if (!nextFiles.has(filePath)) {
        fs.unwatchFile(filePath);
        polledFileWatchers.delete(filePath);
      }
    }

    for (const filePath of nextFiles) {
      if (polledFileWatchers.has(filePath)) {
        continue;
      }

      fs.watchFile(filePath, { interval: 500 }, (curr, prev) => {
        if (curr.mtimeMs !== prev.mtimeMs || curr.size !== prev.size) {
          scheduleReload(`perubahan isi ${path.basename(filePath)}`);
        }
      });

      polledFileWatchers.set(filePath, true);
    }
  }

  async function monitorCsvFreshness() {
    let csvFiles = [];

    try {
      csvFiles = await getCsvFiles(filesDir);
    } catch (err) {
      console.error("Gagal cek kondisi alat scan (folder CSV):", err.message);
      ensureDirectoryWatcher();
      return;
    }

    if (csvFiles.length === 0) {
      return;
    }

    const now = Date.now();

    if (now - lastCsvActivityAt > staleThresholdMs) {
      if (!scannerInactiveLogged) {
        scannerInactiveLogged = true;
        console.warn(
          `[HealthCheck] Tidak ada update pada semua CSV selama >= ${Math.round(
            staleThresholdMs / 1000,
          )} detik. Kemungkinan alat scan berhenti. Program tetap berjalan dengan data terakhir.`,
        );
      }
      return;
    }

    if (scannerInactiveLogged) {
      scannerInactiveLogged = false;
      console.log("[HealthCheck] Update CSV terdeteksi lagi. Sinkronisasi kembali normal.");
    }
  }

  function stopDirectoryWatcher() {
    if (directoryWatcher) {
      directoryWatcher.close();
      directoryWatcher = null;
    }
  }

  function scheduleDirectoryWatcherReconnect(reason) {
    if (isStopped || reconnectTimer) {
      return;
    }

    console.warn(
      `[Watcher] Koneksi folder scanner terputus (${reason}). Coba sambung ulang dalam ${Math.round(
        watcherReconnectDelayMs / 1000,
      )} detik...`,
    );

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      ensureDirectoryWatcher();
    }, watcherReconnectDelayMs);
  }

  function ensureDirectoryWatcher() {
    if (isStopped || directoryWatcher) {
      return;
    }

    try {
      directoryWatcher = fs.watch(filesDir, (eventType, fileName) => {
        const normalized = String(fileName ?? "").toLowerCase();
        if (normalized.endsWith(".csv")) {
          if (eventType === "rename") {
            scheduleReload(`event ${eventType} pada ${fileName}`);
          }
          void syncPolledFileWatchers();
        }
      });

      directoryWatcher.on("error", (err) => {
        console.error("Watcher folder error:", err.message);
        stopDirectoryWatcher();
        scheduleDirectoryWatcherReconnect(err.message);
      });

      console.log(`[Watcher] Monitor folder CSV aktif di ${filesDir}.`);
    } catch (err) {
      console.error("Gagal mengaktifkan watcher folder:", err.message);
      stopDirectoryWatcher();
      scheduleDirectoryWatcherReconnect(err.message);
    }
  }

  async function start() {
    isStopped = false;
    lastCsvActivityAt = Date.now();
    await syncPolledFileWatchers();

    ensureDirectoryWatcher();

    healthCheckTimer = setInterval(() => {
      void monitorCsvFreshness();
    }, healthCheckIntervalMs);

    if (periodicResyncIntervalMs > 0) {
      periodicResyncTimer = setInterval(() => {
        scheduleReload("sinkronisasi berkala", { markCsvActivity: false });
      }, periodicResyncIntervalMs);
    }

    void monitorCsvFreshness();

    console.log("[Watcher] Mode realtime aktif. Perubahan day.csv akan otomatis dikirim ulang.");
  }

  function stop() {
    isStopped = true;

    if (reloadTimer) {
      clearTimeout(reloadTimer);
      reloadTimer = null;
    }

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    stopDirectoryWatcher();

    if (healthCheckTimer) {
      clearInterval(healthCheckTimer);
      healthCheckTimer = null;
    }

    if (periodicResyncTimer) {
      clearInterval(periodicResyncTimer);
      periodicResyncTimer = null;
    }

    for (const [filePath] of polledFileWatchers) {
      fs.unwatchFile(filePath);
    }

    polledFileWatchers.clear();
  }

  return { start, stop };
}
