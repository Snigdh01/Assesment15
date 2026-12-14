#!/usr/bin/env node
/**
 * SupplySphere production smoke test.
 * Usage: node scripts/smoke.mjs [apiBase]
 */
const base = (process.argv[2] ?? process.env.SUPPLYSPHERE_API ?? "http://localhost:4000").replace(/\/$/, "");
const results = [];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail ?? "");
    return detail;
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
  }
}

async function json(path, options = {}) {
  const response = await fetch(`${base}${path}`, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) throw new Error(`${path} → ${response.status} ${body?.error?.message ?? text}`);
  return body;
}

await check("health", async () => (await json("/health")).status);
await check("readiness", async () => (await json("/ready")).database);

const token = await check("login", async () => {
  const body = await json("/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "admin@supplysphere.test", password: "Admin@12345" })
  });
  return body.data.tokens.accessToken;
});

if (!token) {
  console.error("\nAborting: could not authenticate.");
  process.exit(1);
}

const auth = { authorization: `Bearer ${token}` };

for (const [name, path, verify] of [
  ["dashboard", "/api/v1/dashboard", (body) => body.data.kpis.activeSuppliers],
  ["suppliers", "/api/v1/suppliers", (body) => `${body.data.length} suppliers`],
  ["purchase orders", "/api/v1/purchase-orders", (body) => `${body.data.length} orders`],
  ["inventory balances", "/api/v1/inventory/balances", (body) => `${body.data.length} balances`],
  ["released batches", "/api/v1/inventory/batches?status=released", (body) => `${body.data.length} batches`],
  ["work orders", "/api/v1/work-orders", (body) => `${body.data.length} work orders`],
  ["quality", "/api/v1/quality-inspections", (body) => `${body.data.length} inspections`],
  ["dispatch", "/api/v1/dispatch-orders", (body) => `${body.data.length} dispatches`],
  ["operations analytics", "/api/v1/analytics/operations", (body) => body.meta?.source ?? "fallback"],
  ["MRP plan", "/api/v1/analytics/mrp", (body) => `${body.data.plan.length} lines`],
  ["audit trail", "/api/v1/audit-logs?pageSize=5", (body) => `${body.meta?.total ?? 0} events`],
  ["integration events", "/api/v1/integrations/events", (body) => `${body.data.events.length} events`],
  ["OpenAPI", "/api/openapi.json", (body) => body.info.version]
]) {
  await check(name, async () => {
    const body = await json(path, { headers: auth });
    return String(verify(body));
  });
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
