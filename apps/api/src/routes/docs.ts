import { Router } from "express";
import { openApiSpec } from "../openapi.js";

const router = Router();

router.get("/docs", (_req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SupplySphere API Reference</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>body{margin:0;background:#f5f5f7} .topbar{background:#0b0b0f!important} .swagger-ui .info .title{font-family:ui-sans-serif,system-ui}</style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.addEventListener('load', function () {
        SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#swagger-ui', deepLinking: true, persistAuthorization: true });
      });
    </script>
  </body>
</html>`);
});

router.get("/docs/openapi.json", (_req, res) => res.json(openApiSpec));
router.get("/api/openapi.json", (_req, res) => res.json(openApiSpec));

router.get("/api/v1", (_req, res) => {
  res.json({
    data: {
      name: "SupplySphere Operations API",
      version: "1.0.0",
      documentation: "/docs",
      modules: [
        "auth", "suppliers", "purchase-orders", "goods-receipts", "inventory", "warehouses", "items",
        "boms", "work-orders", "quality-inspections", "dispatch-orders", "analytics", "dashboard",
        "audit-logs", "integrations", "webhooks", "admin"
      ]
    }
  });
});

export default router;
