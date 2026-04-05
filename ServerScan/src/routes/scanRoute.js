import { Router } from "express";

export function createScanRouter(scanController) {
  const router = Router();

  router.get("/health", scanController.health);
  router.post("/api/scans/ingest", scanController.ingestScan);

  return router;
}
