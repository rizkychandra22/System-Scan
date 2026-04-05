import { checkAndProcessCsvFiles } from "../services/csvService.js";
import { createServerScanClient } from "../services/serverScanService.js";
import { createRealtimeCsvWatcher } from "../services/watcherService.js";

export function createScanController({
  filesDir,
  reloadDebounceMs = 300,
  periodicResyncIntervalMs,
  serverScanBaseUrl,
  serverScanIngestPath,
  serverScanApiKey,
  serverScanTimeoutMs,
}) {
  const serverScanClient = createServerScanClient({
    baseUrl: serverScanBaseUrl,
    ingestPath: serverScanIngestPath,
    apiKey: serverScanApiKey,
    timeoutMs: serverScanTimeoutMs,
  });

  const csvWatcher = createRealtimeCsvWatcher({
    filesDir,
    onReload: syncCsvAndPrint,
    reloadDebounceMs,
    periodicResyncIntervalMs,
  });

  async function syncCsvAndPrint(trigger = "startup") {
    await checkAndProcessCsvFiles(filesDir, {
      onRows: serverScanClient.sendFileRows,
      trigger,
    });
  }

  async function startSync() {
    console.log(`[ScanEgg] Target kirim ke: ${serverScanClient.getTargetUrl()}`);

    await syncCsvAndPrint();
    await csvWatcher.start();
  }

  async function stopSync() {
    csvWatcher.stop();
  }

  return {
    startSync,
    stopSync,
  };
}
