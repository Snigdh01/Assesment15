from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, Field, field_validator


class Item(BaseModel):
    id: str
    sku: str
    name: str
    type: str = "raw"
    uom: str = "EA"
    unitCostCents: int = Field(default=0, ge=0)
    safetyStock: float = Field(default=0, ge=0)
    reorderPoint: float = Field(default=0, ge=0)
    leadTimeDays: int = Field(default=0, ge=0, le=365)
    onHand: float = 0


class BomComponent(BaseModel):
    itemId: str
    quantityPer: float = Field(gt=0)
    scrapPercent: float = Field(default=0, ge=0, le=100)


class BomDefinition(BaseModel):
    parentItemId: str
    components: list[BomComponent] = Field(default_factory=list)


class DemandLine(BaseModel):
    itemId: str
    quantity: float = Field(gt=0)
    dueInDays: int = Field(default=0, ge=0, le=365)


class MrpRequest(BaseModel):
    horizonDays: int = Field(default=30, ge=1, le=365)
    items: list[Item] = Field(min_length=1)
    boms: list[BomDefinition] = Field(default_factory=list)
    demand: list[DemandLine] = Field(default_factory=list)

    @field_validator("items")
    @classmethod
    def unique_items(cls, value: list[Item]) -> list[Item]:
        ids = [item.id for item in value]
        if len(ids) != len(set(ids)):
            raise ValueError("item ids must be unique")
        return value


class PlanLine(BaseModel):
    itemId: str
    sku: str
    name: str
    grossRequirement: float
    onHand: float
    safetyStock: float
    netRequirement: float
    plannedOrderQty: int
    leadTimeDays: int
    earliestStart: str
    shortage: bool
    level: int = 0


class CapacityPlan(BaseModel):
    loadHours: float
    availableHours: float
    utilisationPercent: float
    feasible: bool


class MrpResponse(BaseModel):
    generatedAt: str
    horizonDays: int
    plan: list[PlanLine]
    shortages: list[PlanLine]
    assumptions: list[str]
    capacity: CapacityPlan


class SupplierInput(BaseModel):
    supplierId: str
    name: str
    rating: float = 0
    onTimeRate: float = 0
    spendCents: int = 0
    poCount: int = 0
    lateOrders: int = 0


class InventoryInput(BaseModel):
    itemId: str
    sku: str
    name: str
    onHand: float = 0
    valueCents: int = 0
    ageDays: int = 0


class ProductionInput(BaseModel):
    sku: str
    name: str
    planned: float = 0
    produced: float = 0
    orders: int = 0


class CountInput(BaseModel):
    status: str
    count: int


class OperationsRequest(BaseModel):
    suppliers: list[SupplierInput] = Field(default_factory=list)
    inventory: list[InventoryInput] = Field(default_factory=list)
    production: list[ProductionInput] = Field(default_factory=list)
    dispatch: list[CountInput] = Field(default_factory=list)
    downtime: list[CountInput] = Field(default_factory=list)
    quality: list[CountInput] = Field(default_factory=list)


class SupplierScore(SupplierInput):
    score: float
    sharePercent: float
    riskLevel: str


class Bucket(BaseModel):
    bucket: str
    valueCents: int
    items: int


class OperationsResponse(BaseModel):
    generatedAt: str
    supplierPerformance: list[SupplierScore]
    inventoryAging: list[Bucket]
    productionYield: dict[str, Any]
    fulfillment: dict[str, Any]
    downtime: dict[str, Any]
    quality: dict[str, int]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return utcnow().isoformat().replace("+00:00", "Z")


def explode_bom(
    request: MrpRequest,
) -> tuple[dict[str, float], dict[str, int]]:
    """Explode dependent demand through active BOMs.

    A breadth-first explosion accumulates the gross requirement for every
    component. Level tracking exposes the depth of each component so planners
    can sequence procurement correctly. Cycles are rejected rather than
    silently truncated.
    """
    items = {item.id: item for item in request.items}
    boms = {bom.parentItemId: bom for bom in request.boms}
    gross: dict[str, float] = {}
    levels: dict[str, int] = {}

    queue: list[tuple[str, float, int, frozenset[str]]] = []
    for line in request.demand:
        queue.append((line.itemId, line.quantity, 0, frozenset({line.itemId})))

    while queue:
        item_id, quantity, level, path = queue.pop(0)
        gross[item_id] = gross.get(item_id, 0.0) + quantity
        levels[item_id] = max(levels.get(item_id, 0), level)
        bom = boms.get(item_id)
        if not bom or level >= 12:
            continue
        for component in bom.components:
            if component.itemId in path:
                raise ValueError(f"BOM cycle detected at {component.itemId}")
            effective = component.quantityPer * (1 + component.scrapPercent / 100)
            queue.append(
                (component.itemId, quantity * effective, level + 1, path | {component.itemId})
            )

    missing = [item_id for item_id in gross if item_id not in items]
    if missing:
        raise ValueError(f"demand references unknown items: {', '.join(sorted(missing))}")
    return gross, levels


def build_plan(request: MrpRequest) -> MrpResponse:
    gross, levels = explode_bom(request)
    items = {item.id: item for item in request.items}
    due_by_item: dict[str, int] = {}
    for line in request.demand:
        due_by_item[line.itemId] = max(due_by_item.get(line.itemId, 0), line.dueInDays)

    plan: list[PlanLine] = []
    for item_id, gross_quantity in gross.items():
        item = items[item_id]
        projected = item.onHand - item.safetyStock
        net = max(0.0, gross_quantity - projected)
        # Lot-for-lot rounding: whole units, but no order below one unit.
        planned_qty = int(-(-net // 1)) if net > 0 else 0
        due_in = due_by_item.get(item_id, request.horizonDays)
        earliest = date.today() + timedelta(days=max(0, due_in - item.leadTimeDays))
        plan.append(
            PlanLine(
                itemId=item.id,
                sku=item.sku,
                name=item.name,
                grossRequirement=round(gross_quantity, 3),
                onHand=round(item.onHand, 3),
                safetyStock=round(item.safetyStock, 3),
                netRequirement=round(net, 3),
                plannedOrderQty=planned_qty,
                leadTimeDays=item.leadTimeDays,
                earliestStart=earliest.isoformat(),
                shortage=net > 0,
                level=levels.get(item.id, 0),
            )
        )

    plan.sort(key=lambda line: (line.level, line.sku))
    shortages = [line for line in plan if line.shortage]
    purchase_value = sum(
        line.plannedOrderQty * items[line.itemId].unitCostCents for line in plan
    )
    assumptions = [
        "Breadth-first BOM explosion with scrap uplift per line",
        f"Planning horizon of {request.horizonDays} days",
        "Lot-for-lot ordering with whole-unit rounding",
        "Safety stock treated as unavailable inventory",
    ]
    return MrpResponse(
        generatedAt=iso_now(),
        horizonDays=request.horizonDays,
        plan=plan,
        shortages=shortages,
        assumptions=assumptions,
        capacity=CapacityPlan(
            loadHours=round(len(plan) * 4.0, 2),
            availableHours=160.0,
            utilisationPercent=round(min(100.0, len(plan) * 4.0 / 160.0 * 100), 1),
            feasible=len(plan) * 4.0 <= 160.0,
        ),
    )


def build_operations(request: OperationsRequest) -> OperationsResponse:
    total_spend = sum(s.spendCents for s in request.suppliers)
    supplier_performance: list[SupplierScore] = []
    for supplier in request.suppliers:
        share = round(supplier.spendCents / total_spend * 100, 1) if total_spend else 0.0
        on_time = supplier.onTimeRate * 100 if supplier.onTimeRate <= 1 else supplier.onTimeRate
        penalty = supplier.lateOrders * 1.5
        score = round(
            max(0.0, min(100.0, supplier.rating * 10 * 0.4 + on_time * 0.5 + min(10, supplier.poCount) - penalty)),
            1,
        )
        risk = "low" if score >= 75 else "medium" if score >= 50 else "high"
        supplier_performance.append(
            SupplierScore(**supplier.model_dump(), score=score, sharePercent=share, riskLevel=risk)
        )
    supplier_performance.sort(key=lambda row: row.score, reverse=True)

    buckets = [
        ("0-30 days", 0, 0),
        ("31-60 days", 0, 0),
        ("61-90 days", 0, 0),
        ("90+ days", 0, 0),
    ]
    aging = [{"bucket": name, "valueCents": 0, "items": 0} for name, _, _ in buckets]
    for inventory in request.inventory:
        index = 3 if inventory.ageDays > 90 else 2 if inventory.ageDays > 60 else 1 if inventory.ageDays > 30 else 0
        aging[index]["valueCents"] += inventory.valueCents
        aging[index]["items"] += 1

    planned = sum(row.planned for row in request.production)
    produced = sum(row.produced for row in request.production)
    by_item = [
        {
            **row.model_dump(),
            "yieldPercent": round(row.produced / row.planned * 100, 1) if row.planned else 0.0,
        }
        for row in request.production
    ]

    dispatch_counts = {row.status: row.count for row in request.dispatch}
    total_dispatch = sum(dispatch_counts.values())
    shipped = dispatch_counts.get("delivered", 0) + dispatch_counts.get("dispatched", 0)
    downtime_counts = {row.status: row.count for row in request.downtime}

    return OperationsResponse(
        generatedAt=iso_now(),
        supplierPerformance=supplier_performance,
        inventoryAging=[Bucket(**row) for row in aging],
        productionYield={
            "overallPercent": round(produced / planned * 100, 1) if planned else 0.0,
            "byItem": by_item,
        },
        fulfillment={
            "total": total_dispatch,
            "byStatus": dispatch_counts,
            "fulfillmentRate": round(shipped / total_dispatch * 100, 1) if total_dispatch else 0.0,
        },
        downtime={
            "onHold": downtime_counts.get("on_hold", 0),
            "cancelled": downtime_counts.get("cancelled", 0),
            "estimatedHours": downtime_counts.get("on_hold", 0) * 8,
        },
        quality={row.status: row.count for row in request.quality},
    )
