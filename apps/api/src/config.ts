import path from "node:path";

const nodeEnv = process.env.NODE_ENV ?? "development";

export const config = {
  nodeEnv,
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? "supplysphere-development-secret-change-me-please",
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL ?? "15m",
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
  databasePath:
    process.env.DATABASE_PATH ??
    (nodeEnv === "test" ? ":memory:" : path.join(process.cwd(), "supplysphere.db")),
  corsOrigin: process.env.CORS_ORIGIN,
  planningServiceUrl: process.env.PLANNING_SERVICE_URL ?? "http://localhost:8001",
  internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN ?? "dev-internal-token",
  supplierWebhookSecret: process.env.SUPPLIER_WEBHOOK_SECRET ?? "dev-webhook-secret",
  approvalThresholdCents: Number(process.env.APPROVAL_THRESHOLD_CENTS ?? 250_000)
};
