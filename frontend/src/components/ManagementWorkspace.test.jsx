import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ManagementWorkspace from "./ManagementWorkspace.jsx";

const departments = [
  { id: 1, name: "Operations", employees: 4 },
  { id: 2, name: "People", employees: 3 },
];
const items = [
  { id: 1, name: "Engineering", description: "", employees: 4 },
  { id: 2, name: "Sales", description: "", employees: 3 },
];

afterEach(cleanup);

describe("ManagementWorkspace", () => {
  it("filters departments and blocks duplicates before creating a new one", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Department"
        items={items}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        loading={false}
        error=""
        onRetry={vi.fn()}
        type="department"
      />,
    );

    const table = screen.getByRole("table");
    fireEvent.change(screen.getByRole("textbox", { name: "Search department" }), {
      target: { value: "sales" },
    });
    expect(within(table).queryByRole("cell", { name: "Engineering" })).toBeNull();
    expect(within(table).getByRole("cell", { name: "Sales" })).toBeTruthy();

    const departmentInputs = screen.getAllByLabelText(/Department name/);
    fireEvent.change(departmentInputs[0], { target: { value: " sales " } });
    const addButtons = screen.getAllByRole("button", { name: "Add Department" });
    fireEvent.click(addButtons[addButtons.length - 1]);
    expect((await screen.findByRole("alert")).textContent).toContain("already exists");
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(departmentInputs[0], { target: { value: " Finance " } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add Department" }).slice(-1)[0]);
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(onCreate).toHaveBeenCalledWith({ name: "Finance" });
  });

  it("exposes a retry action when organization data fails to load", () => {
    const onRetry = vi.fn();
    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Department"
        items={items}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        loading={false}
        error="Organization API unavailable"
        onRetry={onRetry}
        type="department"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert").textContent).toContain("Organization API unavailable");
  });
});
