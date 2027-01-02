import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ManagementWorkspace from "./ManagementWorkspace.jsx";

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
