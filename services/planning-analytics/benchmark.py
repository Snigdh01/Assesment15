"""Synthetic benchmark for the MRP engine.

Run with: python benchmark.py --demand 200 --repeat 5
It prints JSON so CI can archive the result as evidence.
"""
from __future__ import annotations

import argparse
import json
import time

from planning import BomComponent, BomDefinition, DemandLine, Item, MrpRequest, build_plan


def make_request(demand_lines: int) -> MrpRequest:
    items = [
        Item(
            id="it_steel",
            sku="RM-STEEL-01",
            name="Cold rolled steel",
            safetyStock=200,
            leadTimeDays=10,
            onHand=1200,
            unitCostCents=4200,
        ),
        Item(
            id="it_valve",
            sku="FG-VALVE-01",
            name="Precision valve",
            safetyStock=20,
            leadTimeDays=4,
            onHand=72,
            unitCostCents=129000,
        ),
    ]
    boms = [
        BomDefinition(
            parentItemId="it_valve",
            components=[BomComponent(itemId="it_steel", quantityPer=2.4, scrapPercent=2)],
        )
    ]
    demand = [
        DemandLine(itemId="it_valve", quantity=5 + (index % 7), dueInDays=7 + index % 21)
        for index in range(demand_lines)
    ]
    return MrpRequest(horizonDays=30, items=items, boms=boms, demand=demand)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--demand", type=int, default=100)
    parser.add_argument("--repeat", type=int, default=3)
    args = parser.parse_args()

    request = make_request(args.demand)
    durations: list[float] = []
    for _ in range(args.repeat):
        started = time.perf_counter()
        plan = build_plan(request)
        durations.append((time.perf_counter() - started) * 1000)

    print(
        json.dumps(
            {
                "demandLines": args.demand,
                "repeat": args.repeat,
                "planLines": len(plan.plan),
                "shortages": len(plan.shortages),
                "minMs": round(min(durations), 2),
                "maxMs": round(max(durations), 2),
                "avgMs": round(sum(durations) / len(durations), 2),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
