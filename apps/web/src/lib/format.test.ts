import { describe, expect, it } from "vitest";
import { date, initials, inr, pct, qty, titleize, todayPlus } from "@/lib/format";

describe("format helpers", () => {
  it("formats paise as Indian rupees", () => {
    expect(inr(125000)).toContain("1,250");
    expect(inr(0)).toContain("0");
  });

  it("formats quantities with at most two decimals", () => {
    expect(qty(1234.567)).toBe("1,234.57");
    expect(qty(null)).toBe("0");
  });

  it("formats percentages with a fixed precision", () => {
    expect(pct(98.34)).toBe("98%");
    expect(pct(98.34, 1)).toBe("98.3%");
  });

  it("titleizes snake_case and dotted values", () => {
    expect(titleize("in_progress")).toBe("In Progress");
    expect(titleize("po.acknowledged")).toBe("Po Acknowledged");
    expect(titleize(null)).toBe("—");
  });

  it("derives initials from a full name", () => {
    expect(initials("Aarav Mehta")).toBe("AM");
    expect(initials(null)).toBe("SS");
  });

  it("renders a stable date and supports future offsets", () => {
    expect(date("2026-01-15T00:00:00.000Z")).toContain("2026");
    expect(date(null)).toBe("—");
    expect(todayPlus(0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
