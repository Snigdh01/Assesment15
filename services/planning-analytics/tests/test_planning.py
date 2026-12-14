from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from main import app
from planning import (
    BomComponent,
    BomDefinition,
    DemandLine,
    InventoryInput,
    Item,
    MrpRequest,
    OperationsRequest,
    SupplierInput,
    build_operations,
    build_plan,
)

client = TestClient(app)
TOKEN = {"x-internal-token": "dev-internal-token"}


def sample_request() -> MrpRequest:
    return MrpRequest(
        horizonDays=30,
        items=[
            Item(id="it_steel", sku="RM-STEEL-01", name="Steel", safetyStock=100, leadTimeDays=10, onHand=120),
            Item(id="it_valve", sku="FG-VALVE-01", name="Valve", safetyStock=5, leadTimeDays=4, onHand=4),
        ],
        boms=[
            BomDefinition(
                parentItemId="it_valve",
                components=[BomComponent(itemId="it_steel", quantityPer=2.5, scrapPercent=4)],
            )
        ],
        demand=[DemandLine(itemId="it_valve", quantity=10, dueInDays=10)],
    )


def test_bom_explosion_includes_scrap_and_dependent_demand() -> None:
    plan = build_plan(sample_request())
    steel = next(line for line in plan.plan if line.itemId == "it_steel")
    valve = next(line for line in plan.plan if line.itemId == "it_valve")
    assert valve.grossRequirement == 10
    assert steel.grossRequirement == pytest.approx(26.0)
    assert steel.level == 1
    assert valve.shortage is True
    assert steel.shortage is True


def test_net_requirement_respects_safety_stock() -> None:
    plan = build_plan(sample_request())
    valve = next(line for line in plan.plan if line.itemId == "it_valve")
    # 10 demand - (4 on hand - 5 safety) => 11 net
    assert valve.netRequirement == 11
    assert valve.plannedOrderQty == 11


def test_bom_cycle_is_rejected() -> None:
    request = MrpRequest(
        items=[
            Item(id="a", sku="A", name="A", onHand=10),
            Item(id="b", sku="B", name="B", onHand=10),
        ],
        boms=[
            BomDefinition(parentItemId="a", components=[BomComponent(itemId="b", quantityPer=1)]),
            BomDefinition(parentItemId="b", components=[BomComponent(itemId="a", quantityPer=1)]),
        ],
        demand=[DemandLine(itemId="a", quantity=1)],
    )
    with pytest.raises(ValueError, match="cycle"):
        build_plan(request)


def test_unknown_demand_item_is_rejected_by_api() -> None:
    payload = {
        "horizonDays": 30,
        "items": [{"id": "a", "sku": "A", "name": "A"}],
        "boms": [],
        "demand": [{"itemId": "missing", "quantity": 2}],
    }
    response = client.post("/v1/mrp/plan", json=payload, headers=TOKEN)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "INVALID_PLANNING_INPUT"


def test_api_requires_internal_token() -> None:
    response = client.post("/v1/mrp/plan", json=sample_request().model_dump())
    assert response.status_code == 401


def test_api_returns_a_valid_plan() -> None:
    response = client.post(
        "/v1/mrp/plan", json=sample_request().model_dump(), headers=TOKEN
    )
    assert response.status_code == 200
    body = response.json()
    assert body["horizonDays"] == 30
    assert body["shortages"]
    assert body["capacity"]["feasible"] is True


def test_operations_analytics_scores_suppliers_and_buckets_inventory() -> None:
    request = OperationsRequest(
        suppliers=[
            SupplierInput(
                supplierId="s1",
                name="Atlas",
                rating=4.6,
                onTimeRate=0.94,
                spendCents=900_000,
                poCount=12,
                lateOrders=1,
            ),
            SupplierInput(
                supplierId="s2",
                name="Risky",
                rating=2.1,
                onTimeRate=0.55,
                spendCents=100_000,
                poCount=2,
                lateOrders=6,
            ),
        ],
        inventory=[
            InventoryInput(itemId="i1", sku="A", name="Fresh", onHand=10, valueCents=100_000, ageDays=5),
            InventoryInput(itemId="i2", sku="B", name="Stale", onHand=4, valueCents=50_000, ageDays=120),
        ],
    )
    result = build_operations(request)
    assert result.supplierPerformance[0].name == "Atlas"
    assert result.supplierPerformance[0].sharePercent == 90.0
    assert result.supplierPerformance[1].riskLevel == "high"
    assert result.inventoryAging[0].bucket == "0-30 days"
    assert result.inventoryAging[0].valueCents == 100_000
    assert result.inventoryAging[3].valueCents == 50_000
