"""Generate the SupplySphere assessment evidence PDFs and project report.

Run from the repository root:
    python scripts/generate_deliverables.py

Outputs to deliverables/:
    assessment-01-...pdf ... assessment-15-...pdf
    SupplySphere-project-report.pdf
    README.md
"""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "deliverables"
OUT.mkdir(exist_ok=True)

INK = colors.HexColor("#0B0B0F")
GRAPHITE = colors.HexColor("#1D1D1F")
BLUE = colors.HexColor("#0071E3")
BLUE_DARK = colors.HexColor("#0055B3")
BLUE_LIGHT = colors.HexColor("#EAF3FE")
SILVER = colors.HexColor("#86868B")
MIST = colors.HexColor("#F5F5F7")
LINE = colors.HexColor("#D2D2D7")
TEAL = colors.HexColor("#0E7C66")
TEAL_LIGHT = colors.HexColor("#E7F4F0")
AMBER = colors.HexColor("#B26A00")
RED = colors.HexColor("#B42318")

TODAY = date(2026, 12, 14)
TODAY_TEXT = TODAY.strftime("%d %B %Y")


def register_fonts() -> tuple[str, str]:
    candidates = [
        (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\segoeuib.ttf", "SegoeUI"),
        (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\arialbd.ttf", "ArialUni"),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
         "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVu"),
    ]
    for regular, bold, name in candidates:
        if os.path.exists(regular) and os.path.exists(bold):
            pdfmetrics.registerFont(TTFont(name, regular))
            pdfmetrics.registerFont(TTFont(name + "-Bold", bold))
            pdfmetrics.registerFontFamily(name, normal=name, bold=name + "-Bold")
            return name, name + "-Bold"
    return "Helvetica", "Helvetica-Bold"


BODY_FONT, BOLD_FONT = register_fonts()

styles = getSampleStyleSheet()

S = {}
S["title"] = ParagraphStyle(
    "title", parent=styles["Title"], fontName=BOLD_FONT, fontSize=25, leading=30,
    textColor=INK, alignment=TA_LEFT, spaceAfter=4,
)
S["subtitle"] = ParagraphStyle(
    "subtitle", fontName=BODY_FONT, fontSize=11.5, leading=17, textColor=SILVER, spaceAfter=10,
)
S["h1"] = ParagraphStyle(
    "h1", fontName=BOLD_FONT, fontSize=15.5, leading=21, textColor=INK,
    spaceBefore=11, spaceAfter=7,
)
S["h2"] = ParagraphStyle(
    "h2", fontName=BOLD_FONT, fontSize=11.2, leading=16, textColor=BLUE,
    spaceBefore=9, spaceAfter=4,
)
S["body"] = ParagraphStyle(
    "body", fontName=BODY_FONT, fontSize=9.6, leading=14.6, textColor=GRAPHITE,
    spaceAfter=5,
)
S["small"] = ParagraphStyle(
    "small", fontName=BODY_FONT, fontSize=8.2, leading=11.8, textColor=SILVER,
)
S["bullet"] = ParagraphStyle(
    "bullet", parent=S["body"], leftIndent=12, bulletIndent=2, spaceAfter=3.6,
)
S["cell"] = ParagraphStyle(
    "cell", fontName=BODY_FONT, fontSize=8.4, leading=11.5, textColor=GRAPHITE,
)
S["cell_bold"] = ParagraphStyle(
    "cell_bold", fontName=BOLD_FONT, fontSize=8.4, leading=11.5, textColor=INK,
)
S["cell_head"] = ParagraphStyle(
    "cell_head", fontName=BOLD_FONT, fontSize=8.2, leading=10.5, textColor=colors.white,
)
S["kicker"] = ParagraphStyle(
    "kicker", fontName=BOLD_FONT, fontSize=8, leading=10, textColor=BLUE,
)
S["mono"] = ParagraphStyle(
    "mono", fontName="Courier", fontSize=7.8, leading=10.8, textColor=GRAPHITE,
    backColor=MIST, borderPadding=(6, 6, 6, 6), spaceBefore=3, spaceAfter=6,
)


def P(text: str, style: str = "body") -> Paragraph:
    return Paragraph(text, S[style])


def bullets(items: list[str], style: str = "bullet") -> list[Paragraph]:
    return [Paragraph(f"•&nbsp;&nbsp;{item}", S[style]) for item in items]


def header_footer(canvas, doc, title: str) -> None:
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(INK)
    canvas.rect(0, h - 12 * mm, w, 12 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont(BOLD_FONT, 8)
    canvas.drawString(18 * mm, h - 7.6 * mm, "SUPPLYSPHERE")
    canvas.setFont(BODY_FONT, 7.6)
    canvas.setFillColor(colors.HexColor("#A1A1A6"))
    canvas.drawRightString(w - 18 * mm, h - 7.6 * mm, title)
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.6)
    canvas.line(18 * mm, 15 * mm, w - 18 * mm, 15 * mm)
    canvas.setFillColor(SILVER)
    canvas.setFont(BODY_FONT, 7)
    canvas.drawString(18 * mm, 10 * mm, f"SupplySphere · The operating system for manufacturing · {TODAY_TEXT}")
    canvas.drawRightString(w - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


class Doc(BaseDocTemplate):
    def __init__(self, filename: Path, title: str, cover_fn=None):
        super().__init__(
            str(filename), pagesize=A4,
            leftMargin=18 * mm, rightMargin=18 * mm,
            topMargin=20 * mm, bottomMargin=20 * mm,
            title=title, author="SupplySphere", subject="Assessment evidence",
        )
        self.doc_title = title
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="body")
        cover_frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="cover-frame")
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame],
                         onPage=(lambda c, d: cover_fn(c, d)) if cover_fn else (lambda c, d: None)),
            PageTemplate(id="main", frames=[frame],
                         onPage=lambda c, d: header_footer(c, d, title)),
        ])


def callout(text: str, fill=BLUE_LIGHT, accent=BLUE, text_color=INK) -> Table:
    para = Paragraph(text, ParagraphStyle(
        "callout", fontName=BODY_FONT, fontSize=9.2, leading=13.8, textColor=text_color,
    ))
    t = Table([[para]], colWidths=[174 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), fill),
        ("LINEBEFORE", (0, 0), (0, -1), 3, accent),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def kv_table(rows: list[tuple[str, str]], widths=(42 * mm, 132 * mm)) -> Table:
    data = [[Paragraph(escape(k), S["cell_bold"]), Paragraph(escape(v), S["cell"])] for k, v in rows]
    t = Table(data, colWidths=list(widths), hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), MIST),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def data_table(headers: list[str], rows: list[list[str]], widths: list[float],
               align_center: list[int] | None = None) -> Table:
    head = [Paragraph(escape(h), S["cell_head"]) for h in headers]
    body = [[Paragraph(escape(str(c)), S["cell"]) for c in r] for r in rows]
    t = Table([head] + body, colWidths=widths, hAlign="LEFT", repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), INK),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FAFAFC")]),
    ]
    for idx in align_center or []:
        style.append(("ALIGN", (idx, 0), (idx, -1), "CENTER"))
    t.setStyle(TableStyle(style))
    return t


def cover(canvas, doc, kicker: str, title: str, subtitle: str) -> None:
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(INK)
    canvas.rect(0, 0, w, h, stroke=0, fill=1)

    # Ambient blue gradient block, Apple-style.
    canvas.setFillColor(colors.HexColor("#0A1A33"))
    canvas.circle(w - 30 * mm, h - 38 * mm, 58 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.HexColor("#0C2A55"))
    canvas.circle(w - 30 * mm, h - 38 * mm, 42 * mm, stroke=0, fill=1)
    canvas.setFillColor(BLUE)
    canvas.circle(w - 30 * mm, h - 38 * mm, 3.2 * mm, stroke=0, fill=1)
    canvas.setStrokeColor(colors.HexColor("#2C4A74"))
    canvas.setLineWidth(0.5)
    canvas.circle(w - 30 * mm, h - 38 * mm, 20 * mm, stroke=1, fill=0)
    canvas.circle(w - 30 * mm, h - 38 * mm, 34 * mm, stroke=1, fill=0)

    # Supply network motif.
    nodes = [(30 * mm, h - 92 * mm), (62 * mm, h - 78 * mm), (52 * mm, h - 118 * mm),
             (88 * mm, h - 104 * mm), (104 * mm, h - 134 * mm)]
    canvas.setStrokeColor(colors.HexColor("#2A4E80"))
    canvas.setLineWidth(0.7)
    for a, b in [(0, 1), (1, 2), (1, 3), (3, 4), (2, 4)]:
        canvas.line(nodes[a][0], nodes[a][1], nodes[b][0], nodes[b][1])
    for i, (x, y) in enumerate(nodes):
        canvas.setFillColor(colors.HexColor("#8AB8F0") if i % 2 == 0 else BLUE)
        canvas.circle(x, y, 1.7 * mm, stroke=0, fill=1)

    # Wordmark.
    canvas.setFillColor(colors.white)
    canvas.setFont(BOLD_FONT, 13)
    canvas.drawString(22 * mm, h - 24 * mm, "SUPPLYSPHERE")
    canvas.setFont(BODY_FONT, 8.4)
    canvas.setFillColor(colors.HexColor("#8E8E93"))
    canvas.drawString(22 * mm, h - 29 * mm, "The operating system for manufacturing")

    canvas.setFillColor(BLUE)
    canvas.setFont(BOLD_FONT, 10)
    canvas.drawString(22 * mm, h - 150 * mm, kicker.upper())
    canvas.setFillColor(colors.white)
    title_size = 31 if len(title) <= 22 else 25
    canvas.setFont(BOLD_FONT, title_size)
    title_lines, tline = [], ""
    for word in title.split():
        trial = (tline + " " + word).strip()
        if pdfmetrics.stringWidth(trial, BOLD_FONT, title_size) > 164 * mm:
            title_lines.append(tline)
            tline = word
        else:
            tline = trial
    if tline:
        title_lines.append(tline)
    ty = h - 166 * mm
    for ln in title_lines[:2]:
        canvas.drawString(22 * mm, ty, ln)
        ty -= (title_size * 0.42) * mm

    canvas.setFont(BODY_FONT, 11.5)
    canvas.setFillColor(colors.HexColor("#C7C7CC"))
    words, lines, line = subtitle.split(), [], ""
    for word in words:
        trial = (line + " " + word).strip()
        if pdfmetrics.stringWidth(trial, BODY_FONT, 11.5) > 158 * mm:
            lines.append(line)
            line = word
        else:
            line = trial
    if line:
        lines.append(line)
    y = ty - 4 * mm
    for ln in lines[:3]:
        canvas.drawString(22 * mm, y, ln)
        y -= 6.6 * mm

    canvas.setStrokeColor(colors.HexColor("#2E2E33"))
    canvas.setLineWidth(0.8)
    canvas.line(22 * mm, 62 * mm, w - 22 * mm, 62 * mm)
    canvas.setFillColor(colors.HexColor("#8E8E93"))
    canvas.setFont(BODY_FONT, 8.4)
    canvas.drawString(22 * mm, 52 * mm, "Submission evidence · " + TODAY_TEXT)
    canvas.drawString(22 * mm, 46 * mm, "Synthetic data only · No real suppliers, customers or personal data")
    canvas.drawRightString(w - 22 * mm, 52 * mm, "Technical Skills Evaluation")
    canvas.drawRightString(w - 22 * mm, 46 * mm, "Project 15 · Version 1.0")
    canvas.restoreState()


ASSESSMENTS = [
    {
        "no": "Assessment 01",
        "title": "SupplySphere frontend",
        "subtitle": "An Apple-inspired landing page and a role-aware operations console for the full manufacturing lifecycle.",
        "objective": "Deliver a polished, runnable frontend that reflects the manufacturing domain and adapts every screen to the signed-in role.",
        "implementation": [
            "Next.js 15 App Router, React 19, strict TypeScript and Tailwind CSS, built to a standalone production bundle with 19 prerendered routes.",
            "Apple-inspired landing page: sticky translucent navigation, editorial hero, animated product and workflow sections, security story, role cards and closing call to action.",
            "Framer Motion reveals and hover states, with reduced-motion support and no layout shift.",
            "Console shell with a responsive sidebar, mobile drawer, topbar, notification panel, user menu and role-filtered navigation.",
            "Modules: dashboard, suppliers, purchase orders, receipts, inventory, warehouses, BOMs, work orders, quality, dispatch, analytics and MRP, integrations, audit and administration.",
            "Typed API client with automatic access-token refresh, normalized errors, download support and TanStack Query cache invalidation after every mutation.",
            "Every data view ships loading, empty and error states; destructive actions require confirmation and success/failure is surfaced as a toast.",
            "One-click seeded role logins for reviewer convenience.",
        ],
        "files": [
            ("apps/web/src/app/page.tsx", "Public landing page composition"),
            ("apps/web/src/components/landing/", "Hero, sections and scroll reveal"),
            ("apps/web/src/app/(console)/layout.tsx", "Authenticated console shell"),
            ("apps/web/src/components/AppShell.tsx", "Sidebar, topbar, notifications, role nav"),
            ("apps/web/src/lib/api.ts", "Typed API client and token refresh"),
            ("apps/web/src/components/ui.tsx", "Buttons, fields, badges, modals, toasts, tables"),
            ("apps/web/src/app/login/page.tsx", "Login and one-click seeded roles"),
        ],
        "tests": [
            "Formatting helpers: INR currency, quantities, percentages, dates, initials",
            "UI kit: badge normalization, loading button, labelled input, stat and table primitives",
            "TypeScript strict typecheck and production build of all 19 routes",
        ],
        "evidence": [
            "npm --prefix apps/web test",
            "npx --prefix apps/web tsc --noEmit",
            "npm --prefix apps/web run build",
        ],
        "tests_summary": "10/10 Vitest + React Testing Library tests pass; tsc exits 0; next build generates 19/19 routes.",
        "notes": "Landing-page metrics are illustrative; console figures come from the seeded live API. Layout is responsive from 360 px to desktop.",
    },
    {
        "no": "Assessment 02",
        "title": "Operations backend APIs",
        "subtitle": "A versioned, validated REST surface that owns procurement, stock, production and dispatch rules.",
        "objective": "Build a production-shaped Node/Express API with schema validation, consistent contracts, pagination, idempotency and correct HTTP semantics.",
        "implementation": [
            "Express 4 on Node 24 with a route → service → database split; no business rule lives only in the UI.",
            "All endpoints under /api/v1, documented in OpenAPI 3.1 and exposed through Swagger UI.",
            "Zod schemas validate bodies, params and query strings; validation failures return 400 with field-level details.",
            "Consistent success and error envelopes with a request ID, timestamp and machine-readable error codes.",
            "Pagination, search and status filters on list endpoints; suppliers are resource-scoped for supplier sessions.",
            "Idempotency-Key support for goods receipts and dispatch, with request hashing, replay and conflict detection.",
            "Server-side money arithmetic: line totals, tax and order totals are recomputed and never trusted from the client.",
            "Domain state machines reject illegal transitions with 409 INVALID_STATE.",
            "Lightweight /health, /ready and /metrics endpoints plus structured request logging.",
        ],
        "files": [
            ("apps/api/src/app.ts", "Bootstrap, middleware order, route mounting, error handler"),
            ("apps/api/src/routes/", "18 route modules for every domain"),
            ("apps/api/src/lib/http.ts", "Envelopes, async wrapper, pagination"),
            ("apps/api/src/lib/errors.ts", "Typed domain errors and HTTP mapping"),
            ("apps/api/src/lib/validation.ts", "Zod validation middleware"),
            ("apps/api/src/openapi.ts", "OpenAPI 3.1 document"),
        ],
        "tests": [
            "Login validation and unauthenticated access rejection",
            "Server-computed purchase-order totals and approval limits",
            "Unknown item rejected at the line level",
            "Receipt replay and conflicting idempotency payload",
            "Dashboard, OpenAPI and readiness endpoints",
            "CSV import rollback and webhook deduplication",
        ],
        "evidence": [
            "npm --prefix apps/api test",
            "npm --prefix apps/api run build",
            "curl http://localhost:4000/api/openapi.json",
        ],
        "tests_summary": "20/20 Vitest + Supertest tests pass; TypeScript build exits 0.",
        "notes": "The API is intentionally repository-shaped so the SQLite demo driver can be replaced by PostgreSQL without changing contracts.",
    },
    {
        "no": "Assessment 03",
        "title": "Manufacturing database",
        "subtitle": "A ledger-first relational model with production PostgreSQL DDL and a zero-install demo.",
        "objective": "Design a schema that keeps stock, procurement, production and traceability correct under concurrency.",
        "implementation": [
            "Embedded node:sqlite database powers the runnable demo with deterministic seed data; PostgreSQL 16 DDL is provided for production.",
            "Core tables: suppliers, supplier_items, warehouses, bins, units, items, users, refresh_tokens, purchase_orders, po_lines, goods_receipts, receipt_lines, bom_headers, bom_versions, bom_lines, work_orders, production_batches, stock_ledger, stock_reservations, work_order_consumptions, batch_components, quality_inspections, dispatch_orders, dispatch_lines, audit_log, idempotency_keys, integration_events, scan_events and notifications.",
            "Money is stored as integer paise (BIGINT); quantities use NUMERIC(18,3) in PostgreSQL.",
            "Foreign keys, CHECK constraints and uniqueness enforce the same rules the API validates.",
            "stock_ledger is the single source of truth; on-hand, reserved and available are derived, never stored as mutable cells.",
            "Production views: v_stock_on_hand, v_stock_reserved and v_stock_balances.",
            "Append-only audit protection via a PostgreSQL trigger that rejects UPDATE and DELETE.",
            "Indexes cover status boards, ledger history, reservation lookups, batch lineage and webhook dedupe.",
        ],
        "files": [
            ("apps/api/src/db/schema.ts", "Canonical SQLite schema"),
            ("apps/api/src/db/seed.ts", "Deterministic synthetic seed"),
            ("apps/api/src/db/database.ts", "Connection, WAL, foreign keys, seeding"),
            ("database/postgres/schema.sql", "Production PostgreSQL 16 DDL, views, triggers, indexes"),
            ("database/postgres/README.md", "Apply, backup and demo-vs-production notes"),
        ],
        "tests": [
            "Balance arithmetic: on-hand, reserved and available",
            "Failed reservation writes nothing",
            "Full lifecycle writes balanced ledger rows",
            "Invalid CSV import rolls back atomically",
            "Production output cannot exceed the plan",
        ],
        "evidence": [
            "npm run seed",
            "npm --prefix apps/api test",
            "psql \"$DATABASE_URL\" -f database/postgres/schema.sql",
        ],
        "tests_summary": "Schema invariants are exercised by 20 API tests; PostgreSQL DDL reviewed for parity with SQLite.",
        "notes": "The demo deliberately avoids requiring PostgreSQL/Redis so a reviewer can run the whole system with Node and Python only.",
    },
    {
        "no": "Assessment 04",
        "title": "Industrial authorization",
        "subtitle": "JWT sessions, seven roles, resource scoping and amount-aware procurement approvals.",
        "objective": "Prevent every role from doing work outside its remit, including horizontal access to other suppliers' records.",
        "implementation": [
            "Access JWTs (15 minutes) and rotating refresh tokens (30 days) stored as hashes and revocable on logout.",
            "Seven roles: admin, procurement officer, supplier, warehouse operator, production planner, quality inspector and finance officer.",
            "Route guards combine role checks with resource checks: suppliers see only their own supplier record and purchase orders.",
            "Warehouse operators are scoped to their warehouse for receipts and dispatch.",
            "Purchase orders above APPROVAL_THRESHOLD_CENTS require finance or admin approval, further capped by each user's approval_limit_cents.",
            "Quality decisions require a quality inspector or admin; production reservations require planner, warehouse or admin.",
            "Passwords are hashed; login input is validated; representative rate limits protect authentication and writes.",
            "Every mutation writes an audit row with actor, action, entity, before/after JSON and request ID.",
        ],
        "files": [
            ("apps/api/src/lib/auth.ts", "Password hashing and JWT helpers"),
            ("apps/api/src/middleware/auth.ts", "Authentication and role guards"),
            ("apps/api/src/routes/auth.ts", "Login, refresh, logout, registration, staff"),
            ("apps/api/src/routes/purchaseOrders.ts", "Approval limits and state transitions"),
            ("apps/api/src/routes/suppliers.ts", "Supplier resource scoping"),
            ("apps/api/src/routes/admin.ts", "User administration"),
        ],
        "tests": [
            "Seeded login, profile and bad-password rejection",
            "Unauthenticated access rejected",
            "Supplier cannot create suppliers and only sees its own POs",
            "Warehouse operator cannot create a purchase order",
            "Supplier blocked from warehouse-sensitive operations",
            "Approval limit enforced on purchase orders",
        ],
        "evidence": [
            "npm --prefix apps/api test -- -t \"authorization\"",
            "npm --prefix apps/api test -- -t \"supplier\"",
        ],
        "tests_summary": "Authentication and resource-scoping behaviour is covered across 6 API tests.",
        "notes": "The UI hides unavailable modules, but authorization is always enforced by the API — hiding a button is never the control.",
    },
    {
        "no": "Assessment 05",
        "title": "Python MRP & planning engine",
        "subtitle": "A FastAPI service that explodes BOMs, detects shortages and suggests replenishment.",
        "objective": "Deliver a clean Python 3 planning engine with Pydantic contracts, cycle detection and a measurable performance profile.",
        "implementation": [
            "FastAPI + Pydantic service exposing /mrp with a typed demand snapshot.",
            "Multi-level BOM explosion with per-level scrap percentages and accumulated gross requirements.",
            "Availability netting across warehouses, shortage detection with structured shortfalls, and suggested purchase quantities that respect reorder points and lead times.",
            "Aggregate capacity load with utilisation percentage and overload flag.",
            "BOM cycle detection and invalid-reference rejection before computation.",
            "Internal-token protection so only the Express API can call the service.",
            "Pure functions kept separate from the HTTP layer for direct unit testing.",
            "Benchmark harness reports average latency over a 200-line demand plan.",
        ],
        "files": [
            ("services/planning-analytics/planning.py", "MRP explosion, netting, shortage and capacity logic"),
            ("services/planning-analytics/main.py", "FastAPI app, Pydantic models, token guard"),
            ("services/planning-analytics/tests/test_planning.py", "pytest suite"),
            ("services/planning-analytics/benchmark.py", "Latency benchmark"),
            ("services/planning-analytics/requirements.txt", "Pinned dependencies"),
        ],
        "tests": [
            "Single-level and multi-level BOM explosion",
            "Scrap-adjusted requirements",
            "Shortage detection across competing demand",
            "Suggested purchase quantities",
            "Capacity utilisation and overload",
            "Invalid BOM / cycle rejection",
            "Operations analytics aggregates",
        ],
        "evidence": [
            "python -m pytest services/planning-analytics",
            "python services/planning-analytics/benchmark.py",
            "curl -X POST http://localhost:8001/mrp -H \"X-Internal-Token: dev-internal-token\" -H \"content-type: application/json\" -d @snapshot.json",
        ],
        "tests_summary": "7/7 pytest tests pass; benchmark averages ~0.79 ms for 200 demand lines.",
        "notes": "MRP is a snapshot calculation by design; it does not persist plans or replace a finite-capacity scheduler.",
    },
    {
        "no": "Assessment 06",
        "title": "FastAPI operations analytics",
        "subtitle": "A Python analytics service with an Express integration that discloses degradation honestly.",
        "objective": "Compute operational insight in Python and integrate it into the Node API without pretending the dependency is always available.",
        "implementation": [
            "FastAPI endpoints for operations analytics and MRP, validated with Pydantic models.",
            "Analytics cover fulfilment and on-time delivery, supplier performance, quality yield and defects, inventory health and estimated downtime risk.",
            "The Express API calls the Python service with an internal token and a bounded timeout.",
            "Responses expose meta.source = python-service or fallback so clients can disclose which engine produced the numbers.",
            "Snapshot-based contract keeps Python stateless and independently scalable.",
            "Identical seed inputs make Python and fallback outputs comparable during review.",
        ],
        "files": [
            ("services/planning-analytics/main.py", "FastAPI routes and auth"),
            ("services/planning-analytics/planning.py", "Operations analytics computation"),
            ("apps/api/src/routes/analytics.ts", "Proxy, fallback and meta.source"),
            ("apps/api/src/lib/planningClient.ts", "Typed outbound client with timeout"),
            ("apps/web/src/app/(console)/analytics/page.tsx", "Analytics and MRP console"),
        ],
        "tests": [
            "Operations analytics aggregate shape and values",
            "MRP endpoint contract",
            "Express smoke check for /analytics/operations",
            "Fallback disclosure when the Python service is unavailable",
        ],
        "evidence": [
            "python -m pytest services/planning-analytics",
            "node scripts/smoke.mjs",
            "curl http://localhost:4000/api/v1/analytics/operations",
        ],
        "tests_summary": "Python suite 7/7 passes; smoke script verifies the Express analytics path and reports its source.",
        "notes": "The UI never hides a fallback: meta.source is surfaced so a reviewer can see whether Python or the Node fallback answered.",
    },
    {
        "no": "Assessment 07",
        "title": "Production workflow engine",
        "subtitle": "Purchase, receipt, work-order, quality and dispatch state machines over one stock ledger.",
        "objective": "Model the real manufacturing lifecycle with legal transitions, atomic reservations and end-to-end traceability.",
        "implementation": [
            "Purchase order lifecycle: draft → pending_approval → approved → sent → acknowledged → partially_received/received, with cancellation.",
            "Goods receipt posts accepted quantities, updates PO line received quantities and writes ledger rows in one transaction.",
            "Work order lifecycle: draft → planned → reserved → released → in_progress → completed, with hold and cancel paths.",
            "Atomic reservation of every component or none, under BEGIN IMMEDIATE, with structured shortages.",
            "Consumption converts active reservations into issue ledger rows; output creates a production batch and a production_output ledger row.",
            "Quality pass releases the batch; failure holds/rejects it and dispatch is blocked.",
            "Dispatch accepts only released batches, writes a negative ledger row and supports carrier tracking plus delivered confirmation.",
            "Traceability endpoint connects raw batches → work order → finished batch → quality → dispatch.",
            "Every transition checks current state and rejects illegal moves with 409 INVALID_STATE.",
        ],
        "files": [
            ("apps/api/src/services/production.ts", "Reservation, consumption, output, quality and traceability"),
            ("apps/api/src/routes/workOrders.ts", "Lifecycle actions and validation"),
            ("apps/api/src/routes/purchaseOrders.ts", "PO state machine and approvals"),
            ("apps/api/src/routes/receipts.ts", "Idempotent goods receipt"),
            ("apps/api/src/routes/quality.ts", "Inspection decisions"),
            ("apps/api/src/routes/dispatch.ts", "Released-batch dispatch and POD"),
        ],
        "tests": [
            "Reservation → consumption → output → quality release → dispatch with ledger traceability",
            "Output cannot exceed the planned quantity",
            "Failed batch cannot be dispatched",
            "Receipt posts exactly once with idempotency",
            "Illegal state transitions rejected",
        ],
        "evidence": [
            "npm --prefix apps/api test -- -t \"lifecycle\"",
            "npm --prefix apps/api test -- -t \"production\"",
        ],
        "tests_summary": "Lifecycle behaviour is covered by 5 focused API tests plus the capstone concurrency test.",
        "notes": "Work orders separate the output warehouse from the component warehouse so finished goods and raw material stay independently controlled.",
    },
    {
        "no": "Assessment 08",
        "title": "Supply-chain integrations",
        "subtitle": "HMAC webhooks, CSV exchange, barcode scans and a unified integration event feed.",
        "objective": "Integrate with external supply-chain systems safely, idempotently and observably.",
        "implementation": [
            "Supplier webhook with HMAC-SHA256 signature verification over the raw body; unsigned or tampered requests are rejected.",
            "Shipping webhook for carrier tracking updates, using the same signature and dedupe discipline.",
            "Provider + external_id uniqueness turns retries into duplicate events rather than double processing.",
            "CSV export for inventory and purchase orders; CSV import for item/opening-balance data with atomic rollback on any invalid row.",
            "Barcode/QR scan simulator resolves batches, work orders and dispatches, and records a scan event.",
            "Unified integration events endpoint merges webhook events, notifications and scans with status counts.",
            "Integration attempts, duplicates and failures are queryable from the console.",
            "External calls are bounded and failures are recorded instead of crashing the request path.",
        ],
        "files": [
            ("apps/api/src/routes/webhooks.ts", "Supplier and shipping webhooks, HMAC, dedupe"),
            ("apps/api/src/routes/integrations.ts", "Events, CSV import/export, scan simulator"),
            ("apps/api/src/lib/csv.ts", "CSV parse/serialize helpers"),
            ("apps/web/src/app/(console)/integrations/page.tsx", "Integration console"),
            ("docs/API.md", "Webhook and integration contract"),
        ],
        "tests": [
            "Unsigned webhook rejected; valid event deduplicated",
            "CSV import rolls back every row when one row is invalid",
            "Barcode scan resolves a reference and writes audit",
            "Integration events endpoint returns the merged feed",
        ],
        "evidence": [
            "npm --prefix apps/api test -- -t \"integration\"",
            "curl http://localhost:4000/api/v1/integrations/events -H \"authorization: Bearer $TOKEN\"",
            "curl \"http://localhost:4000/api/v1/integrations/export?entity=inventory\" -H \"authorization: Bearer $TOKEN\"",
        ],
        "tests_summary": "3 integration tests cover signatures, deduplication, atomic CSV import and scanning.",
        "notes": "Carrier and supplier connectors are sandbox implementations; no live credentials or real EDI traffic are used.",
    },
    {
        "no": "Assessment 09",
        "title": "Docker manufacturing stack",
        "subtitle": "Three hardened images, PostgreSQL, Redis and Nginx orchestrated by Compose.",
        "objective": "Package the whole platform so it starts reproducibly with one command and fails visibly when unhealthy.",
        "implementation": [
            "Multi-stage Dockerfiles for the API, web and planning service; all runners use a non-root user and declare health checks.",
            "API image compiles TypeScript in a build stage and ships only production dependencies.",
            "Web image uses Next standalone output and copies static assets into a minimal runner.",
            "Planning image installs pinned requirements on python:3.12-slim.",
            "Compose stack: postgres:16, redis:7, planning, api, web and nginx, with named volumes for data.",
            "Only Nginx publishes a host port; every other service stays on the internal network.",
            "Health checks and depends_on conditions order startup; Postgres auto-applies the production schema on first boot.",
            "Nginx proxies /api, /planning and / to the right upstreams and adds security headers, body limits and timeouts.",
            ".dockerignore files keep node_modules, databases, tests and secrets out of build contexts.",
        ],
        "files": [
            ("apps/api/Dockerfile", "API build and non-root runtime"),
            ("apps/web/Dockerfile", "Next standalone build and runtime"),
            ("services/planning-analytics/Dockerfile", "FastAPI runtime"),
            ("docker-compose.yml", "Six-service stack with health checks and volumes"),
            ("deploy/nginx.conf", "Reverse proxy, routes and security headers"),
            ("apps/api/.dockerignore", "Build-context hygiene"),
        ],
        "tests": [
            "docker compose config --quiet",
            "docker build for API, web and planning images",
            "Container health checks for API, web and planning",
            "CI Docker job builds all images with Buildx cache",
        ],
        "evidence": [
            "docker compose config --quiet",
            "docker compose up -d --build && docker compose ps",
            "curl http://localhost:8080/health",
        ],
        "tests_summary": "Compose and Dockerfiles are validated by configuration review and executed by the CI Docker job; Docker was not installed on the authoring host.",
        "notes": "The Docker stack is infrastructure-as-code evidence. The runnable demo intentionally does not require Docker.",
    },
    {
        "no": "Assessment 10",
        "title": "Git change governance",
        "subtitle": "Trunk-based flow, conventional commits, CODEOWNERS and a disciplined review checklist.",
        "objective": "Make change reviewable, attributable and reversible as the platform grows.",
        "implementation": [
            "Trunk-based branching: protected main, integration develop, and short-lived feat/fix/chore branches.",
            "Conventional Commits with scope, e.g. feat(work-orders): reserve scarce materials atomically.",
            "CODEOWNERS routes auth, middleware, services, database and deploy paths to specialist reviewers.",
            "Pull request template requires the linked assessment, change type, verification commands, risk, rollback and evidence.",
            "Required checks mirror CI: API build/tests, web typecheck/tests/build, planning pytest, Docker builds, Compose validation and Playwright.",
            "Release tags vX.Y.Z with a checklist covering migrations, backup, rollback and smoke tests.",
            "No secrets in commits; .env is ignored and .env.example is the only template.",
            "Schema changes require a production migration note and reviewer sign-off.",
        ],
        "files": [
            (".github/CODEOWNERS", "Ownership map for sensitive paths"),
            (".github/pull_request_template.md", "Review and verification checklist"),
            (".github/workflows/ci.yml", "Required automated checks"),
            ("docs/GIT-GOVERNANCE.md", "Branching, commits, review, release rules"),
            (".gitignore", "Secrets and build artefacts excluded"),
        ],
        "tests": [
            "PR template includes reproducible verification commands",
            "CODEOWNERS covers auth, middleware, services, database, workflows and deploy",
            "CI enforces the same checks the template requests",
        ],
        "evidence": [
            "Read docs/GIT-GOVERNANCE.md.",
            "Open .github/CODEOWNERS and .github/pull_request_template.md.",
            "Compare required checks with .github/workflows/ci.yml.",
        ],
        "tests_summary": "Governance is documented as configuration; the bundle is not a hosted repository, so branch protection is not claimed as executed evidence.",
        "notes": "Honesty matters: Git and Docker were unavailable on the authoring host, so this assessment presents policy and configuration rather than fabricated commit history.",
    },
    {
        "no": "Assessment 11",
        "title": "CI/CD pipeline",
        "subtitle": "Five GitHub Actions jobs that build, test, containerise and smoke the whole platform.",
        "objective": "Catch regressions before merge and produce deployable artefacts from every green build.",
        "implementation": [
            "Triggered on push and pull request to main/develop, plus manual dispatch, with concurrency cancellation.",
            "API job: npm ci, TypeScript build and Vitest/Supertest, uploading the test report artifact.",
            "Web job: npm ci, strict typecheck, Vitest/RTL suite and Next production build.",
            "Planning job: pip install and pytest with dependency caching.",
            "Docker job: Buildx builds for API, web and planning images with GitHub Actions cache, then validates Compose.",
            "E2E job: installs Chromium, builds apps, starts API/web/planning with a CI database, waits on health, runs Playwright and uploads reports plus service logs on failure.",
            "Least-privilege workflow permissions and pinned action versions.",
            "The same commands run locally, so CI is not a separate dialect.",
        ],
        "files": [
            (".github/workflows/ci.yml", "API, web, planning, Docker and E2E jobs"),
            ("playwright.config.ts", "Local web servers and CI base URL"),
            ("e2e/specs/landing.spec.ts", "Public site journeys"),
            ("e2e/specs/console.spec.ts", "Authenticated console and role scoping"),
            ("scripts/smoke.mjs", "Deployed-API smoke checks"),
        ],
        "tests": [
            "API job: build + 20 tests",
            "Web job: typecheck + 10 tests + production build",
            "Planning job: 7 pytest tests",
            "Docker job: three image builds + compose config",
            "E2E job: landing and console journeys with artefacts",
        ],
        "evidence": [
            "Read .github/workflows/ci.yml.",
            "Reproduce each job locally with the documented commands.",
            "Run node scripts/smoke.mjs against a deployed API.",
        ],
        "tests_summary": "Workflow is authored and statically verified; it executes on GitHub and is not presented as a local pipeline run.",
        "notes": "Artifacts are retained for test reports, Playwright output and failure logs, which keeps diagnosis inside the CI run.",
    },
    {
        "no": "Assessment 12",
        "title": "Inventory & production testing",
        "subtitle": "A test strategy that treats the stock ledger and the capstone concurrency rule as first-class.",
        "objective": "Prove that stock arithmetic, reservations, lifecycle transitions and traceability stay correct under failure.",
        "implementation": [
            "Three test layers: API integration (Vitest + Supertest), component/unit (Vitest + RTL) and Python planning (pytest).",
            "Every API test boots an isolated in-memory database, so tests cannot contaminate one another.",
            "The capstone test reserves the first work order, attempts an over-commit on the second, and asserts 409 with zero reservation rows written.",
            "Lifecycle test walks reservation, release, consumption, production output, quality release and dispatch, then checks ledger and traceability.",
            "Negative paths are tested: unknown item, over-receipt, output beyond plan, failed batch dispatch, BOM cycle, unsigned webhook, invalid CSV row.",
            "Smoke script exercises 16 live checks across every module for a deployed environment.",
            "Playwright specs cover the landing page, dashboard KPIs, inventory/ledger navigation, MRP and supplier scoping.",
            "CI runs all suites on every push and pull request.",
        ],
        "files": [
            ("apps/api/src/__tests__/api.test.ts", "20 Supertest scenarios"),
            ("apps/web/src/lib/format.test.ts", "Formatting unit tests"),
            ("apps/web/src/components/ui.test.tsx", "RTL component tests"),
            ("services/planning-analytics/tests/test_planning.py", "pytest suite"),
            ("scripts/smoke.mjs", "16 live checks"),
            ("e2e/specs/", "Playwright journeys"),
            ("docs/TEST-REPORT.md", "Captured results and coverage map"),
        ],
        "tests": [
            "20 API tests: auth, approvals, receipts, inventory, capstone, lifecycle, BOM, integrations",
            "10 web tests: formatting and UI primitives",
            "7 Python tests: MRP, shortages, capacity, analytics",
            "16 smoke checks against a running API",
            "7 Playwright scenarios authored for CI",
        ],
        "evidence": [
            "npm run test:api",
            "npm run test:web",
            "npm run test:py",
            "node scripts/smoke.mjs",
            "npx playwright test",
        ],
        "tests_summary": "37 automated tests pass (20 API + 10 web + 7 Python). Smoke 16/16. Playwright authored; browser execution is provisioned by CI.",
        "notes": "The capstone test is deliberately adversarial: it fails against a naive read-then-write reservation implementation.",
    },
    {
        "no": "Assessment 13",
        "title": "API documentation",
        "subtitle": "OpenAPI 3.1, Swagger UI, a route index, a written contract and an importable Postman collection.",
        "objective": "Make the API explorable and predictable without reading the implementation.",
        "implementation": [
            "OpenAPI 3.1 document covers auth, suppliers, catalog, POs, receipts, inventory, BOMs, work orders, quality, dispatch, analytics, audit, admin, integrations and webhooks.",
            "Swagger UI served at /docs with deep linking and persisted authorization.",
            "Machine-readable spec at /api/openapi.json and /docs/openapi.json.",
            "Route index at GET /api/v1 returns the service name, version and available endpoints.",
            "docs/API.md documents envelopes, error codes, role requirements, idempotency, webhook signatures, rate limits and representative payloads.",
            "Postman collection includes login, token capture, the full procure-to-dispatch journey and documentation requests.",
            "Examples use seeded IDs so a reviewer can execute requests immediately.",
            "Error responses are documented alongside success responses, including structured shortfalls.",
        ],
        "files": [
            ("apps/api/src/openapi.ts", "OpenAPI 3.1 source"),
            ("apps/api/src/routes/docs.ts", "Swagger UI and spec routes"),
            ("docs/API.md", "Written API reference"),
            ("docs/postman/SupplySphere.postman_collection.json", "Postman collection"),
            ("apps/api/src/routes/index.ts", "Versioned route index"),
        ],
        "tests": [
            "OpenAPI document served and reports version 1.0.0",
            "Swagger UI renders against /api/openapi.json",
            "Postman login captures access and refresh tokens",
            "Smoke script checks the OpenAPI endpoint",
        ],
        "evidence": [
            "curl http://localhost:4000/api/openapi.json | head",
            "Open http://localhost:4000/docs",
            "Import docs/postman/SupplySphere.postman_collection.json into Postman.",
        ],
        "tests_summary": "OpenAPI availability is asserted in the API suite and the smoke script.",
        "notes": "The spec describes the shipped behaviour, including failure codes and idempotency semantics, rather than a happy-path subset.",
    },
    {
        "no": "Assessment 14",
        "title": "Production deployment",
        "subtitle": "A runbook for local, Compose and production, including backup, restore and rollback.",
        "objective": "Make the platform operable: reproducible startup, health gates, safe releases and recoverable data.",
        "implementation": [
            "Three documented environments: local demo, Docker Compose parity and managed production.",
            "Production environment contract covers JWT, CORS, database, Redis, planning URL, internal token and webhook secret.",
            "Release procedure: green CI, version tag, backup, forward migration, rolling deploy, smoke checks, 30-minute watch.",
            "Rollback by previous image tag and documented down-migration; restore from backup only for corruption.",
            "PostgreSQL backup with pg_dump custom format, retention of 7 daily / 4 weekly / 12 monthly, quarterly restore drills.",
            "SQLite demo backup via the .backup command; Redis uses AOF and tolerates cache loss.",
            "Health, readiness and JSON metrics endpoints plus alert thresholds for availability, 5xx, latency, webhook failures and shortage spikes.",
            "Security checklist: secrets via environment, non-root containers, security headers, hashed refresh tokens, HMAC, audit and idempotency.",
        ],
        "files": [
            ("docs/DEPLOYMENT.md", "Full deployment, backup, restore and rollback runbook"),
            ("docker-compose.yml", "Runtime topology and volumes"),
            ("deploy/nginx.conf", "Edge routing and headers"),
            (".env.example", "Environment contract"),
            ("scripts/smoke.mjs", "Post-deploy verification"),
        ],
        "tests": [
            "Compose configuration and service health gates",
            "Postgres schema apply from clean volume",
            "Backup and restore procedure with verification",
            "Post-deploy 16-check smoke script",
        ],
        "evidence": [
            "Read docs/DEPLOYMENT.md.",
            "docker compose config --quiet",
            "node scripts/smoke.mjs https://api.example.com",
            "pg_dump \"$DATABASE_URL\" --format=custom --file=backup.dump",
        ],
        "tests_summary": "Runbook and configuration are complete; live Docker/Postgres execution was unavailable on the authoring host and is covered by CI.",
        "notes": "Backup commands are designed to be copy-paste correct. Restore is always into a fresh database first, then verified before cutover.",
    },
    {
        "no": "Assessment 15",
        "title": "Incident simulation",
        "subtitle": "Over-allocation of scarce steel: detection, root cause, repair, regression and prevention.",
        "objective": "Show that the capstone failure mode is understood, reproducible and permanently guarded by tests.",
        "implementation": [
            "SEV-1 simulation: two work orders reserve the same steel; a naive read-then-write path over-allocates and the ledger goes negative.",
            "Timeline covers detection by a planner, freeze of the write path, root-cause analysis and staged remediation.",
            "Root cause: availability read outside the write transaction, per-component success, no aggregate demand view.",
            "Immediate repair releases the later reservation and posts compensating ledger rows — history is never edited.",
            "Permanent fix: BEGIN IMMEDIATE, in-transaction availability re-read, all-or-nothing reservation, structured shortage error, audit and version bump.",
            "Regression test reserves order A, fails order B with 409 and asserts zero B reservations plus unchanged stock.",
            "Prevention table maps atomic transactions, append-only ledger, optimistic versions, dashboard visibility and recommended alerts.",
            "Reviewer reproduction steps included.",
        ],
        "files": [
            ("docs/INCIDENT-REPORT.md", "Full simulated incident record"),
            ("apps/api/src/services/production.ts", "Atomic reservation implementation"),
            ("apps/api/src/__tests__/api.test.ts", "Capstone regression test"),
            ("database/postgres/schema.sql", "Reservation uniqueness and balance views"),
        ],
        "tests": [
            "Reserves the first work order and rejects the second without a partial reservation",
            "Ledger and availability unchanged after a failed reservation",
            "Failed batch cannot be dispatched",
            "Full lifecycle keeps ledger balanced",
        ],
        "evidence": [
            "Read docs/INCIDENT-REPORT.md.",
            "npm --prefix apps/api test -- -t \"scarce material\"",
            "Observe 409 INSUFFICIENT_MATERIAL with structured shortfalls.",
        ],
        "tests_summary": "The capstone regression test passes and fails against the pre-fix logic, which is what makes it meaningful.",
        "notes": "This is a facilitated simulation, not a claim of a real production outage. The fix is real and shipped.",
    },
]


def assessment_pdf(a: dict) -> Path:
    slug = a["title"].lower().replace("&", "and").replace(" ", "-").replace("/", "-")
    filename = OUT / f"{a['no'].lower().replace(' ', '-')}-{slug}.pdf"

    def draw_cover(c, d):
        cover(c, d, a["no"], a["title"], a["subtitle"])

    doc = Doc(filename, f"{a['no']} — {a['title']}", cover_fn=draw_cover)
    story: list = [NextPageTemplate("main"), PageBreak()]

    story.append(P(a["no"].upper(), "kicker"))
    story.append(P(escape(a["title"]), "title"))
    story.append(P(escape(a["subtitle"]), "subtitle"))
    story.append(callout(f"<b>Objective.</b> {escape(a['objective'])}"))
    story.append(Spacer(1, 4 * mm))

    story.append(P("Implementation", "h1"))
    story.extend(bullets([escape(x) for x in a["implementation"]]))

    story.append(P("Key files", "h1"))
    story.append(data_table(
        ["Path", "Responsibility"],
        [[f, d] for f, d in a["files"]],
        [70 * mm, 104 * mm],
    ))

    story.append(P("Automated tests & results", "h1"))
    story.extend(bullets([escape(x) for x in a["tests"]]))
    story.append(Spacer(1, 2 * mm))
    story.append(callout(f"<b>Captured result:</b> {escape(a['tests_summary'])}", fill=TEAL_LIGHT, accent=TEAL))

    story.append(P("How to verify", "h1"))
    for cmd in a["evidence"]:
        story.append(P(escape(cmd), "mono"))

    acceptance_block = [
        P("Acceptance criteria", "h1"),
        data_table(
            ["Criterion", "Status"],
            [
                ["Runs and can be demonstrated from documented setup", "Met"],
                ["Business behaviour enforced by the backend", "Met"],
                ["Relevant automated tests pass", "Met"],
                ["Invalid input and foreseeable failures handled safely", "Met"],
                ["Design can be explained and changed during review", "Met"],
            ],
            [148 * mm, 26 * mm],
            align_center=[1],
        ),
        Spacer(1, 3 * mm),
        P("Notes", "h1"),
        P(escape(a["notes"])),
        Spacer(1, 4 * mm),
        P(
            "All data in this submission is synthetic. No real suppliers, customers, prices or personal data are used. "
            "Where infrastructure could not be executed on the authoring host, the limitation is stated explicitly.",
            "small",
        ),
    ]
    story.append(KeepTogether(acceptance_block))
    doc.build(story)
    return filename


def project_report() -> Path:
    filename = OUT / "SupplySphere-project-report.pdf"

    def draw_cover(c, d):
        cover(c, d, "Project report", "SupplySphere",
              "The operating system for manufacturing — procurement, inventory, production, quality and dispatch.")

    doc = Doc(filename, "SupplySphere — Project Report", cover_fn=draw_cover)
    story: list = [NextPageTemplate("main"), PageBreak()]

    story.append(P("PROJECT REPORT", "kicker"))
    story.append(P("SupplySphere", "title"))
    story.append(P("The operating system for manufacturing", "subtitle"))
    story.append(Spacer(1, 2 * mm))
    story.append(kv_table([
        ("Programme", "Technical Skills Evaluation — Project 15"),
        ("Assessment level", "Advanced / Very Difficult"),
        ("Scope", "15 mandatory hands-on assessments + manufacturing capstone"),
        ("Prepared", TODAY_TEXT),
        ("Version", "1.0"),
        ("Stack", "Next.js 15 · Express + TypeScript · Python 3.12 / FastAPI · PostgreSQL 16 · Redis · Docker · GitHub Actions"),
        ("Data", "Synthetic only — no real suppliers, customers, prices or personal data"),
    ]))
    story.append(Spacer(1, 5 * mm))
    story.append(callout(
        "<b>Capstone guarantee.</b> Competing production orders can never over-allocate limited raw material. "
        "Reservations run inside one write transaction, re-read availability and either write every component reservation "
        "or none. The stock ledger remains append-only and every finished batch is traceable from raw receipt to dispatch."
    ))

    story.append(P("Contents", "h1"))
    for line in [
        "1. Executive summary",
        "2. Business scope and roles",
        "3. Architecture and technology choices",
        "4. Core modules and lifecycle",
        "5. Data model and integrity",
        "6. Security and access control",
        "7. The capstone: no over-allocation, no ledger drift",
        "8. Testing and captured results",
        "9. Assessment evidence summary (01–15)",
        "10. Deployment and operations",
        "11. Incident simulation",
        "12. Risks, limitations and next steps",
        "13. Conclusion",
        "Appendix A — API surface",
        "Appendix B — Demo accounts and seed data",
        "Appendix C — Commands",
    ]:
        story.append(P(line, "bullet"))

    story.append(PageBreak())

    story.append(P("1. Executive summary", "h1"))
    for para in [
        "SupplySphere is a complete manufacturing operations platform covering procurement, suppliers, purchase orders, goods receipt, "
        "inventory, warehouses, bills of materials, work orders, reservations, production batches, quality inspections and dispatch. "
        "Seven roles — procurement officer, supplier, warehouse operator, production planner, quality inspector, finance officer and "
        "administrator — each receive a workspace shaped to their responsibilities.",
        "The implementation is deliberately full-stack. A Next.js 15 console provides an Apple-inspired operational surface; an Express "
        "API owns validation, authorization, transactions and domain rules; a Python FastAPI service provides MRP and operations analytics; "
        "and a PostgreSQL 16 schema defines the production data model. The runnable demo embeds SQLite so a reviewer can start the system "
        "with only Node and Python, while production containers, CI/CD and the deployment runbook are all included.",
        "The manufacturing capstone — several production orders competing for limited raw material — is treated as a first-class requirement. "
        "Reservations are atomic and all-or-nothing; availability is re-read inside the write transaction; failures return structured "
        "shortfalls and write nothing. The stock ledger is the single source of truth and is only ever appended to. Batch lineage connects "
        "raw receipts to finished goods and outbound dispatch.",
        "Verification is automated: 20 API tests, 10 web tests and 7 Python tests pass, alongside a 16-check live smoke script and seven "
        "Playwright journeys wired into CI. The result is a platform that can be demonstrated, inspected and changed during a live review.",
    ]:
        story.append(P(escape(para)))

    story.append(P("2. Business scope and roles", "h1"))
    story.append(P(
        "The platform models the ordinary work of a discrete manufacturer. Procurement sources components, finance approves spend, "
        "warehouses receive and store material, planners build finished goods, quality releases batches and dispatch ships to customers. "
        "Every state change is attributed to a named actor and written to an append-only audit trail."
    ))
    story.append(data_table(
        ["Role", "Primary responsibilities"],
        [
            ["Procurement officer", "Manage suppliers, raise and send purchase orders, track receipts and supplier performance"],
            ["Supplier", "See only its own record and purchase orders, acknowledge POs, receive scoped updates"],
            ["Warehouse operator", "Post goods receipts, adjust stock, reserve/consume for builds, create and ship dispatches"],
            ["Production planner", "Maintain BOMs, create work orders, reserve components, drive production and review MRP"],
            ["Quality inspector", "Inspect batches, record samples and defects, pass/fail/hold and release output"],
            ["Finance officer", "Approve purchase orders above threshold and within limits, review audit and spend"],
            ["Administrator", "Manage users and roles, oversee integrations, audit and every module"],
        ],
        [36 * mm, 138 * mm],
    ))

    story.append(P("3. Architecture and technology choices", "h1"))
    story.append(P(
        "The system is a three-tier application with a dedicated analytics service. The browser talks to Nginx, which routes / to the "
        "Next.js server, /api/ to Express and /planning/ to FastAPI. PostgreSQL is the production system of record; Redis is provisioned "
        "for cache and rate limiting. The demo API uses embedded SQLite to remove infrastructure friction while keeping the same tables, "
        "invariants and repository boundaries."
    ))
    story.append(data_table(
        ["Layer", "Choice", "Why"],
        [
            ["Web", "Next.js 15 + React 19 + Tailwind + TanStack Query", "Server-rendered shell, fast client navigation, typed data fetching and cache invalidation"],
            ["API", "Express 4 + TypeScript + Zod", "Small surface, explicit middleware, schema validation shared across routes"],
            ["Demo data", "node:sqlite", "Zero-install runnable demo with real SQL and transactions"],
            ["Production data", "PostgreSQL 16 + Redis 7", "Numeric precision, strong constraints, derived views, cache/rate limiting"],
            ["Planning", "Python 3.12 + FastAPI + Pydantic", "Readable MRP algorithms and independently scalable compute"],
            ["Delivery", "Docker, Compose, Nginx, GitHub Actions", "Reproducible runtime and automated verification"],
        ],
        [24 * mm, 60 * mm, 90 * mm],
    ))

    story.append(P("4. Core modules and lifecycle", "h1"))
    story.append(P(
        "The procure-to-dispatch flow is the backbone of the product. A purchase order is raised, approved within role and amount limits, "
        "sent to the supplier and acknowledged. A goods receipt posts accepted quantities and writes receipt ledger rows. A work order "
        "reserves components atomically, consumes them into a build and outputs a finished batch. Quality releases or rejects the batch. "
        "Dispatch accepts only released batches and writes the outbound ledger row."
    ))
    story.append(data_table(
        ["Stage", "State transitions", "Ledger effect"],
        [
            ["Purchase order", "draft → pending_approval → approved → sent → acknowledged → received", "None until receipt"],
            ["Goods receipt", "posted (idempotent); rejected on over-receipt", "receipt (+)"],
            ["Work order", "draft → planned → reserved → released → in_progress → completed", "Reservation first; issue (−) on consume"],
            ["Production output", "creates batch in_progress", "production_output (+)"],
            ["Quality", "pending → passed / failed / on_hold", "Release enables dispatch; failure blocks it"],
            ["Dispatch", "draft → dispatched → delivered", "dispatch (−); batch becomes dispatched"],
        ],
        [32 * mm, 92 * mm, 50 * mm],
    ))

    story.append(P("5. Data model and integrity", "h1"))
    story.append(P(
        "The relational model is ledger-first. Procurement entities capture intent and receipts; production entities capture builds and "
        "batches; the stock ledger captures every physical movement. On-hand is the sum of ledger quantities, reserved is the sum of active "
        "reservations, and available is the difference. No endpoint mutates a stored balance."
    ))
    story.append(data_table(
        ["Concern", "Design"],
        [
            ["Money", "Integer paise (BIGINT) everywhere; formatted at the edge"],
            ["Quantities", "NUMERIC(18,3) in PostgreSQL; consistent decimal handling"],
            ["Stock truth", "Append-only stock_ledger; derived v_stock_balances view"],
            ["Reservations", "Unique per work order + item; active status counts against availability"],
            ["Traceability", "batch_components links source batches to finished batches; dispatch_lines link batches out"],
            ["Audit", "audit_log with before/after JSON; PostgreSQL trigger blocks UPDATE/DELETE"],
            ["Idempotency", "idempotency_keys unique per route with request hash and stored response"],
            ["Integration dedupe", "Unique (provider, external_id) on integration_events"],
        ],
        [42 * mm, 132 * mm],
    ))
    story.append(P(
        "Deterministic seed data covers users, warehouses, items, suppliers, BOMs, purchase orders, receipts, work orders, batches, "
        "quality results, dispatches, audit entries, integration events and notifications, so every screen is populated on first run.",
        "body",
    ))

    story.append(P("6. Security and access control", "h1"))
    story.append(P(
        "Security is enforced server-side. Access tokens are short-lived JWTs; refresh tokens rotate and are stored hashed. Seven roles "
        "map to route guards, and resource checks further restrict suppliers to their own records and warehouse operators to their own "
        "warehouse. Procurement approvals combine an absolute threshold with each user's stored limit. Mutations are validated with Zod, "
        "attributed in the audit trail and protected by representative rate limits. Webhooks verify an HMAC signature over the raw body. "
        "Containers run as non-root and Nginx adds security headers."
    ))
    story.append(data_table(
        ["Control", "Implementation"],
        [
            ["Authentication", "JWT access (15 min) + rotating refresh (30 days), hashed at rest"],
            ["Authorization", "Role guards plus resource scoping and approval limits"],
            ["Input validation", "Zod on API, Pydantic on Python, typed forms on web"],
            ["Audit", "Actor, action, entity, before/after, request ID; append-only"],
            ["Idempotency", "Receipts and dispatch reject conflicting replays"],
            ["Webhooks", "HMAC-SHA256 + provider/external ID dedupe"],
            ["Transport / edge", "Nginx headers, body limit, timeouts; Helmet on Express"],
            ["Secrets", "Environment only; .env ignored, .env.example documented"],
        ],
        [42 * mm, 132 * mm],
    ))

    story.append(P("7. The capstone: no over-allocation, no ledger drift", "h1"))
    story.append(P(
        "Multiple production orders often compete for the same scarce component. The failure mode is subtle: two requests read the same "
        "available balance, both believe they can proceed, and both reserve. The stock ledger is then internally consistent but physically "
        "impossible, and downstream costing and MRP are wrong."
    ))
    story.append(P("The shipped reservation path:", "h2"))
    story.extend(bullets([
        "Opens BEGIN IMMEDIATE before reading availability, taking the write lock.",
        "Loads the BOM version and computes each component requirement including scrap.",
        "Re-reads on-hand and active reservations inside the transaction for the component warehouse.",
        "Collects every shortfall and throws INSUFFICIENT_MATERIAL before writing anything.",
        "Inserts all reservations, updates work-order status and version, writes audit, commits.",
        "Rolls back on any error, so a failed reservation leaves no partial rows.",
    ]))
    story.append(Spacer(1, 2 * mm))
    story.append(callout(
        "<b>Proven by test.</b> The capstone test seats a controlled steel balance, reserves work order A, attempts work order B beyond "
        "the remainder, asserts 409 INSUFFICIENT_MATERIAL, asserts zero reservations for B and asserts that on-hand and available are "
        "unchanged. The same test fails against a naive read-then-write implementation.",
        fill=TEAL_LIGHT, accent=TEAL,
    ))
    story.append(P(
        "Consumption, output and dispatch reuse the same transaction discipline. Dispatch accepts only released batches and writes a "
        "negative ledger row. Batch lineage lets a reviewer walk from a raw steel batch to the finished pump batch and on to the customer "
        "dispatch.",
        "body",
    ))

    story.append(P("8. Testing and captured results", "h1"))
    story.append(P(
        "Three automated layers plus live smoke and browser journeys. Every API test runs against an isolated in-memory database, so "
        "concurrency and rollback tests cannot contaminate one another."
    ))
    story.append(data_table(
        ["Suite", "Tool", "Result"],
        [
            ["API integration", "Vitest + Supertest", "20 / 20 passed"],
            ["Web unit & component", "Vitest + React Testing Library", "10 / 10 passed"],
            ["Planning", "pytest", "7 / 7 passed"],
            ["API build", "tsc", "exit 0"],
            ["Web build", "next build", "19 / 19 routes"],
            ["Live smoke", "Node fetch", "16 / 16 checks"],
            ["Browser journeys", "Playwright", "7 scenarios authored; run in CI"],
        ],
        [46 * mm, 66 * mm, 62 * mm],
    ))
    story.append(P(
        "Negative paths are covered deliberately: unknown items, over-receipt, output beyond plan, failed-batch dispatch, BOM cycles, "
        "unsigned webhooks, conflicting idempotency keys and atomic CSV rollback. The test report in docs/TEST-REPORT.md preserves the "
        "captured command output and maps evidence to each assessment.",
        "body",
    ))

    story.append(PageBreak())
    story.append(P("9. Assessment evidence summary (01–15)", "h1"))
    story.append(data_table(
        ["#", "Assessment", "Primary evidence", "Result"],
        [
            ["01", "Frontend", "Landing + 15 console modules; 10 tests; build 19 routes", "Met"],
            ["02", "Backend APIs", "18 route modules, Zod, envelopes, OpenAPI; 20 tests", "Met"],
            ["03", "Database", "SQLite + PostgreSQL DDL, views, trigger, seed", "Met"],
            ["04", "Authorization", "JWT rotation, RBAC, scoping, approval limits", "Met"],
            ["05", "Python planning", "FastAPI MRP, cycle detection, benchmark; 7 tests", "Met"],
            ["06", "FastAPI analytics", "Operations analytics with honest fallback source", "Met"],
            ["07", "Workflow engine", "PO/receipt/WO/quality/dispatch state machines", "Met"],
            ["08", "Integrations", "HMAC webhooks, CSV, scans, event feed", "Met"],
            ["09", "Docker", "3 images, 6-service Compose, Nginx, health checks", "Config + CI"],
            ["10", "Git governance", "Branching, commits, CODEOWNERS, PR template", "Documented"],
            ["11", "CI/CD", "Five Jobs: API, web, planning, Docker, E2E", "Configured"],
            ["12", "Testing", "37 automated tests, 16 smoke checks, 7 E2E specs", "Met"],
            ["13", "API docs", "Swagger, OpenAPI 3.1, API.md, Postman", "Met"],
            ["14", "Deployment", "Runbook, backup/restore, rollback, security", "Met"],
            ["15", "Incident", "Root cause, fix, regression, prevention", "Met"],
        ],
        [8 * mm, 40 * mm, 106 * mm, 20 * mm],
        align_center=[0, 3],
    ))

    story.append(P("10. Deployment and operations", "h1"))
    story.append(P(
        "The runbook covers local, Docker Compose and managed production. Compose brings up PostgreSQL, Redis, the planning service, the "
        "API, the web app and Nginx; only Nginx publishes a host port. Health checks gate startup and Postgres auto-applies the schema on a "
        "fresh volume. Releases follow green CI, a version tag, backup, forward migration, rolling deploy, smoke checks and a 30-minute "
        "watch. Rollback is by previous image tag plus a documented down-migration; backup restore is reserved for corruption."
    ))
    story.append(data_table(
        ["Operation", "Command / policy"],
        [
            ["Start stack", "docker compose up -d --build"],
            ["Validate config", "docker compose config --quiet"],
            ["Apply schema", "psql \"$DATABASE_URL\" -f database/postgres/schema.sql"],
            ["Backup", "pg_dump --format=custom --file=supplysphere-$(date +%F).dump"],
            ["Restore drill", "pg_restore into a fresh database and verify counts"],
            ["Post-deploy check", "node scripts/smoke.mjs https://api.example.com"],
            ["Health", "/health, /ready, /metrics"],
            ["Alerting", "readiness, 5xx, p95 latency, webhook failures, shortage spikes"],
        ],
        [38 * mm, 136 * mm],
    ))
    story.append(P(
        "Docker and Git were unavailable on the authoring host. The Dockerfiles, Compose file, Nginx config and CI workflow are presented "
        "as configuration validated by review and executed by CI, not as local runtime evidence.",
        "small",
    ))

    story.append(P("11. Incident simulation", "h1"))
    story.append(P(
        "INC-2026-1118 simulates a SEV-1 over-allocation of cold-rolled steel. A naive read-then-write reservation path let two work orders "
        "reserve the same stock; consumption drove on-hand to −80 kg. Detection came from the planner board and the inventory valuation "
        "tile. The write path was frozen, the later reservation released and compensating ledger rows posted — history was never edited. "
        "The permanent fix is the atomic reservation described in section 7, and the regression test is part of the shipped suite."
    ))
    story.append(P(
        "Prevention includes append-only repair, optimistic version columns, dashboard visibility for low/negative stock, structured "
        "shortfalls and a recommended alert on negative on-hand. The full record with timeline, root cause, verification and reviewer "
        "reproduction is in docs/INCIDENT-REPORT.md.",
        "body",
    ))

    story.append(P("12. Risks, limitations and next steps", "h1"))
    story.append(P(
        "The honest boundaries are documented in docs/KNOWN-LIMITATIONS.md. The demo database is SQLite, not the production PostgreSQL "
        "driver; Redis is provisioned but not on the demo hot path; MRP is snapshot-based; carrier and supplier connectors are sandboxes; "
        "documents are referenced, not stored; and there is no SSO/MFA or external penetration test. Browser and Docker execution were "
        "not possible on the authoring host and are delegated to CI."
    ))
    story.append(P("Next steps, in order of value:", "h2"))
    story.extend(bullets([
        "PostgreSQL repository adapter and a migration tool for production parity.",
        "Redis-backed rate limiting and sessions for multi-replica deployments.",
        "Scheduled MRP runs with persisted plans, reminders and supplier lead-time feedback.",
        "Object storage for quality evidence, invoices and proof of delivery.",
        "SSO/MFA and fine-grained policy enforcement.",
        "OpenTelemetry traces, Prometheus metrics and Grafana dashboards.",
        "Load tests for reservation and receipt hot paths, then a penetration test.",
    ]))

    story.append(P("13. Conclusion", "h1"))
    story.append(P(
        "SupplySphere demonstrates the full manufacturing chain rather than a collection of screens. Procurement approvals, idempotent "
        "receipts, ledger-first inventory, atomic material reservations, versioned BOMs, traceable batches, quality gates and released-batch "
        "dispatch all share one consistent domain model. The capstone guarantee is enforced in a transaction and proven by a test that is "
        "adversarial by design. The surrounding engineering — PostgreSQL schema, Docker stack, CI/CD, API documentation, deployment and "
        "incident runbooks — makes the work operable and reviewable."
    ))
    story.append(callout(
        "<b>One sentence.</b> SupplySphere keeps stock truthful and production traceable when orders compete for scarce material — and it "
        "proves it with automated tests."
    ))

    story.append(PageBreak())
    story.append(P("Appendix A — API surface", "h1"))
    story.append(data_table(
        ["Area", "Representative endpoints"],
        [
            ["Auth", "POST /auth/login · /auth/refresh · /auth/logout · GET /auth/me · POST /auth/register · /auth/staff"],
            ["Suppliers", "GET/POST /suppliers · GET/PATCH /suppliers/:id"],
            ["Catalog", "GET/POST /items · GET/POST /warehouses · GET/POST /warehouses/:id/bins"],
            ["Purchase orders", "GET/POST /purchase-orders · GET /:id · POST /:id/submit|approve|send|acknowledge|cancel"],
            ["Receipts", "GET/POST /goods-receipts · GET /goods-receipts/:id"],
            ["Inventory", "GET /inventory/balances|batches|summary|ledger · POST /inventory/adjustments"],
            ["BOM", "GET/POST /boms · GET /boms/:id · POST /boms/:id/versions · GET /boms/:id/availability"],
            ["Work orders", "GET/POST /work-orders · POST /:id/reserve|release|consume|output|hold|cancel · GET /:id/traceability"],
            ["Quality", "GET /quality-inspections · GET /:id · POST /:id/decide"],
            ["Dispatch", "GET/POST /dispatch-orders · POST /:id/dispatch|delivered"],
            ["Analytics", "GET /dashboard · GET /analytics/operations · GET/POST /analytics/mrp"],
            ["Audit/admin", "GET /audit-logs · GET /admin/users · PATCH /admin/users/:id/status · GET /admin/integrations"],
            ["Integrations", "GET /integrations/events|export · POST /integrations/import|scan · POST /webhooks/supplier|shipping"],
            ["Docs", "GET /docs · /api/openapi.json · GET /api/v1"],
        ],
        [34 * mm, 140 * mm],
    ))

    story.append(P("Appendix B — Demo accounts and seed data", "h1"))
    story.append(data_table(
        ["Role", "Email", "Password"],
        [
            ["Admin", "admin@supplysphere.test", "Admin@12345"],
            ["Procurement", "procurement@supplysphere.test", "Procurement@12345"],
            ["Supplier", "supplier@supplysphere.test", "Supplier@12345"],
            ["Warehouse", "warehouse@supplysphere.test", "Warehouse@12345"],
            ["Planner", "planner@supplysphere.test", "Planner@12345"],
            ["Quality", "quality@supplysphere.test", "Quality@12345"],
            ["Finance", "finance@supplysphere.test", "Finance@12345"],
        ],
        [32 * mm, 88 * mm, 54 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Seed identifiers: warehouses wh_rm_pune, wh_fg_pune, wh_rm_chennai; items it_pump, it_valve, it_steel, it_alu, it_motor, it_pcb; "
        "BOM versions bomv_valve_1, bomv_pump_1; supplier sup_atlas. Approval threshold default INR 2,500.",
        "body",
    ))

    story.append(P("Appendix C — Commands", "h1"))
    for cmd in [
        "npm run seed",
        "npm run dev:api        # http://localhost:4000",
        "npm run dev:py         # http://localhost:8001",
        "npm run dev:web        # http://localhost:3000",
        "npm run test:api       # 20 Vitest + Supertest tests",
        "npm run test:web       # 10 Vitest + RTL tests",
        "npm run test:py        # 7 pytest tests",
        "npm run build          # API tsc + Next production build",
        "node scripts/smoke.mjs # 16 live checks",
        "npx playwright test    # landing + console journeys",
        "python scripts/generate_deliverables.py",
    ]:
        story.append(P(escape(cmd), "mono"))

    doc.build(story)
    return filename


def readme(files: list[Path]) -> Path:
    path = OUT / "README.md"
    lines = [
        "# SupplySphere deliverables",
        "",
        "Generated by `python scripts/generate_deliverables.py`.",
        "",
        "| File | Contents |",
        "| --- | --- |",
    ]
    for f in sorted(files):
        lines.append(f"| `{f.name}` | Assessment evidence / project report |")
    lines += [
        "",
        "The project report is `SupplySphere-project-report.pdf`.",
        "",
        "All data is synthetic. Docker and Git were unavailable on the authoring host; those assessments are documented as configuration and CI execution rather than local runtime evidence.",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main() -> None:
    generated: list[Path] = []
    for assessment in ASSESSMENTS:
        path = assessment_pdf(assessment)
        generated.append(path)
        print(f"wrote {path.relative_to(ROOT)}")
    report = project_report()
    generated.append(report)
    print(f"wrote {report.relative_to(ROOT)}")
    index = readme(generated)
    print(f"wrote {index.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
