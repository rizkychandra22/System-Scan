import "dotenv/config";
import express from "express";
import os from "node:os";
import { closeDatabase, getDatabasePath, initializeDatabase } from "./database/database.js";
import { createScanController } from "./controllers/scanController.js";
import { createScanRouter } from "./routes/scanRoute.js";

function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const nets of Object.values(interfaces)) {
    for (const net of nets) {
      if (net.family === "IPv4" && !net.internal) {
        return net.address;
      }
    }
  }
  return "localhost";
}

const app = express();

app.use(express.json({ limit: "2mb" }));

const scanController = createScanController({
  apiKey: process.env.SERVER_SCAN_API_KEY,
});

app.use(createScanRouter(scanController));

async function shutdownAndExit(exitCode) {
  try {
    await closeDatabase();
  } catch (err) {
    console.error("[ServerScan] Gagal menutup database:", err.message);
  }

  process.exit(exitCode);
}

async function start() {
  try {
    await initializeDatabase({ dbPath: process.env.LOCAL_DB_PATH });
    console.log(`[ServerScan] DB lokal test aktif di: ${getDatabasePath()}`);

    const port = Number.parseInt(process.env.PORT ?? "4000", 10) || 4000;
    const host = process.env.HOST || "0.0.0.0";
    app.listen(port, host, () => {
      const ip = getLocalIp();
      console.log(`[ServerScan] Running on http://${ip}:${port}`);
    });
  } catch (err) {
    console.error("[ServerScan] Gagal saat startup:", err.message);
    process.exitCode = 1;
  }
}

process.on("SIGINT", () => {
  void shutdownAndExit(0);
});

process.on("SIGTERM", () => {
  void shutdownAndExit(0);
});

start();
