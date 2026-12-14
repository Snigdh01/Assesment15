import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge, Button, Field, Input, Stat, TableShell, Td, Th } from "@/components/ui";

describe("UI kit", () => {
  it("renders a status badge with normalized status text", () => {
    render(<Badge status="in_progress" />);
    expect(screen.getByText("in progress")).toBeInTheDocument();
  });

  it("renders a button and respects the loading state", () => {
    render(
      <Button loading variant="success">
        Approve
      </Button>
    );
    const button = screen.getByRole("button", { name: /approve/i });
    expect(button).toBeDisabled();
  });

  it("renders a labelled input", () => {
    render(
      <Field label="SKU" hint="required">
        <Input defaultValue="RM-STEEL-02" />
      </Field>
    );
    expect(screen.getByText("SKU")).toBeInTheDocument();
    expect(screen.getByDisplayValue("RM-STEEL-02")).toBeInTheDocument();
  });

  it("renders stat and table primitives", () => {
    render(
      <div>
        <Stat label="Inventory value" value="₹1.2L" hint="Across all warehouses" />
        <TableShell>
          <thead>
            <tr><Th>SKU</Th></tr>
          </thead>
          <tbody>
            <tr><Td>RM-STEEL-02</Td></tr>
          </tbody>
        </TableShell>
      </div>
    );
    expect(screen.getByText("Inventory value")).toBeInTheDocument();
    expect(screen.getByText("RM-STEEL-02")).toBeInTheDocument();
  });
});
