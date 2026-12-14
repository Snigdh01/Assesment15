import cors from "cors";
import express, { type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { getDb } from "./db/database.js";
import {
  adminRoutes,
  analyticsRoutes,
  auditRoutes,
  authRoutes,
  bomRoutes,
  catalogRoutes,
  dashboardRoutes,
  dispatchRoutes,
  docsRoutes,
  integrationRoutes,
  inventoryRoutes,
  purchaseOrderRoutes,
  qualityRoutes,
  receiptRoutes,
  supplierRoutes,
  webhookRoutes,
  workOrderRoutes
} from "./routes/index.js";
import { errorHandler, metrics, notFoundHandler, requestContextMiddleware } from "./middleware/requestContext.js";
import type { RequestWithContext } from "./middleware/requestContext.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(",") ?? true,
      credentials: false,
      exposedHeaders: ["x-request-id"]
    })
  );
  app.use(
    express.json({
      limit: "4mb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    })
  );
  app.use(requestContextMiddleware);

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "supplysphere-api",
      version: "1.0.0",
      uptimeSeconds: Math.round(process.uptime())
    });
  });

  app.get("/ready", (_req, res) => {
    try {
      getDb().prepare("SELECT 1").get();
      res.json({ status: "ready", service: "supplysphere-api", database: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable", service: "supplysphere-api" });
    }
  });

  app.get("/metrics", (_req, res) => {
    const db = getDb();
    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM purchase_orders) AS purchase_orders,
          (SELECT COUNT(*) FROM work_orders) AS work_orders,
          (SELECT COUNT(*) FROM stock_ledger) AS ledger_rows`
      )
      .get();
    res.json({
      ...metrics,
      ...counts,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
    });
  });

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/suppliers", supplierRoutes);
  app.use("/api/v1/purchase-orders", purchaseOrderRoutes);
  app.use("/api/v1/goods-receipts", receiptRoutes);
  app.use("/api/v1/inventory", inventoryRoutes);
  app.use("/api/v1/boms", bomRoutes);
  app.use("/api/v1/work-orders", workOrderRoutes);
  app.use("/api/v1/quality-inspections", qualityRoutes);
  app.use("/api/v1/dispatch-orders", dispatchRoutes);
  app.use("/api/v1/analytics", analyticsRoutes);
  app.use("/api/v1/dashboard", dashboardRoutes);
  app.use("/api/v1/audit-logs", auditRoutes);
  app.use("/api/v1/integrations", integrationRoutes);
  app.use("/api/v1/admin", adminRoutes);
  app.use("/api/v1/webhooks", webhookRoutes);
  // Catalog owns the /api/v1 root namespace and applies authentication to all
  // routes it receives, so it must be mounted after every specific router.
  app.use("/api/v1", catalogRoutes);
  app.use(docsRoutes);

  app.use(notFoundHandler);
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) =>
    errorHandler(err, req as RequestWithContext, res, next)
  );

  return app;
}

export { config };
