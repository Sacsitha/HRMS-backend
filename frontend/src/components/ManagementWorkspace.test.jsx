import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

  it("filters positions by department and shows empty and loading states", () => {
    const positions = [
      { id: 10, name: "Analyst", departmentId: 1, description: "" },
      { id: 11, name: "Engineer", departmentId: 2, description: "" },
    ];
    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Job Position"
        items={positions}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        loading
        error=""
        onRetry={vi.fn()}
        type="position"
      />,
    );

    expect(screen.getByText("Refreshing organization data…")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by department" }), {
      target: { value: "2" },
    });
    expect(screen.getByRole("cell", { name: "Engineer" })).toBeTruthy();
    expect(screen.queryByRole("cell", { name: "Analyst" })).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Search job position" }), {
      target: { value: "missing" },
    });
    expect(screen.getByText("No job position match your search.")).toBeTruthy();
  });

  it("requires a name and department before creating a position", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Job Position"
        items={[]}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        loading={false}
        error=""
        onRetry={vi.fn()}
        type="position"
      />,
    );

    expect(screen.getByText("No job position match your search.")).toBeTruthy();
    const addButtons = screen.getAllByRole("button", { name: "Add Job Position" });
    fireEvent.click(addButtons[addButtons.length - 1]);
    const positionNameInputs = screen.getAllByLabelText(/Position name/);
    expect(positionNameInputs[0].required).toBe(true);
    expect(screen.getByLabelText(/Department/).required).toBe(true);
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(positionNameInputs[0], {
      target: { value: "  Data Analyst  " },
    });
    fireEvent.change(screen.getByLabelText(/Department/), { target: { value: "2" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add Job Position" }).slice(-1)[0]);

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({ name: "Data Analyst", departmentId: 2 });
    });
  });

  it("surfaces update errors without losing the selected edit values", async () => {
    const onUpdate = vi.fn().mockRejectedValue(new Error("Update rejected"));
    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Department"
        items={items}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        loading={false}
        error=""
        onRetry={vi.fn()}
        type="department"
      />,
    );

    const editName = screen.getAllByLabelText(/Department name/)[1];
    fireEvent.change(editName, { target: { value: "Operations West" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Update rejected");
    expect(onUpdate).toHaveBeenCalledWith(1, { name: "Operations West" });
    expect(editName.value).toBe("Operations West");
  });
});
