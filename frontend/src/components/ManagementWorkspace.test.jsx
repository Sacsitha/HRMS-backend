import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ManagementWorkspace from "./ManagementWorkspace.jsx";

const departments = [
  { id: 1, name: "Engineering", employees: 4, positionCount: 2, vacancyCount: 1 },
];

describe("ManagementWorkspace", () => {
  it("creates a department with a trimmed name", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <ManagementWorkspace
        activeRole="HR Manager"
        departments={departments}
        entityLabel="Department"
        items={departments}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        successMessage=""
        type="department"
      />,
    );

    await user.type(screen.getAllByLabelText(/Department name/)[0], "  Human Resources  ");
    await user.click(screen.getAllByRole("button", { name: "Add Department" })[1]);

    expect(onCreate).toHaveBeenCalledWith({ name: "Human Resources" });
  });

  it("rejects a duplicate department name", async () => {
    const onCreate = vi.fn();
    const user = userEvent.setup();

    render(
      <ManagementWorkspace
        activeRole="HR Manager"
        departments={departments}
        entityLabel="Department"
        items={departments}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        successMessage=""
        type="department"
      />,
    );

    await user.type(screen.getAllByLabelText(/Department name/)[0], "Engineering");
    await user.click(screen.getAllByRole("button", { name: "Add Department" })[1]);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A department with this name already exists.",
    );
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("filters positions by department", async () => {
    const positions = [
      { id: 1, name: "Software Engineer", departmentId: 1, departmentName: "Engineering", employees: 2, vacancies: 1 },
    ];
    const user = userEvent.setup();

    render(
      <ManagementWorkspace
        departments={departments}
        entityLabel="Position"
        items={positions}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        successMessage=""
        type="position"
      />,
    );

    await user.type(screen.getByLabelText(/Search position/), "no match");

    expect(screen.getByText("No position match your search.")).toBeInTheDocument();
  });
});

describe("ManagementWorkspace deletion", () => {
  it("requires confirmation and a reason before deleting an organization record", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <ManagementWorkspace
        activeRole="HR Manager"
        departments={[]}
        entityLabel="Department"
        items={[{ id: 3, name: "Finance", description: "Accounting", employees: 0 }]}
        onCreate={vi.fn()}
        onDelete={onDelete}
        onUpdate={vi.fn()}
        type="department"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete Finance" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Are you sure you want to delete Finance?");
    await user.type(screen.getByLabelText("Reason for deletion *"), "Department closed");
    await user.click(screen.getByRole("button", { name: "Delete department" }));

    expect(onDelete).toHaveBeenCalledWith(3, "Department closed");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
