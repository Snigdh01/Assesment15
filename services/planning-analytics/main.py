from __future__ import annotations

from fastapi import FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from planning import (
    MrpRequest,
    MrpResponse,
    OperationsRequest,
    OperationsResponse,
    build_operations,
    build_plan,
    iso_now,
)
import os

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-token")

app = FastAPI(
    title="SupplySphere Planning & Analytics Service",
    version="1.0.0",
    description=(
        "Deterministic MRP explosion and operations analytics. The Node API owns "
        "transactional writes and sends read-only snapshots to this service."
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def require_internal_token(x_internal_token: str | None) -> None:
    if x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Invalid internal service token"},
        )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "planning-analytics", "version": "1.0.0"}


@app.post("/v1/mrp/plan", response_model=MrpResponse)
def mrp_plan(
    request: MrpRequest, x_internal_token: str | None = Header(default=None)
) -> MrpResponse:
    require_internal_token(x_internal_token)
    try:
        return build_plan(request)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "INVALID_PLANNING_INPUT", "message": str(exc)},
        ) from exc


@app.post("/v1/operations/analytics", response_model=OperationsResponse)
def operations_analytics(
    request: OperationsRequest, x_internal_token: str | None = Header(default=None)
) -> OperationsResponse:
    require_internal_token(x_internal_token)
    return build_operations(request)


@app.get("/v1/service-info")
def service_info() -> dict[str, object]:
    return {
        "name": "planning-analytics",
        "version": "1.0.0",
        "generatedAt": iso_now(),
        "capabilities": ["bom-explosion", "mrp", "inventory-aging", "supplier-scoring", "yield"],
    }
