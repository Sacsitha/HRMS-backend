import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EmployeeWorkspace from "./EmployeeWorkspace.jsx";

const departments = [{ id: 1, name: "Engineering", description: "", employees: 1 }];
const positions = [{ id: 2, name: "Software Engineer", description: "", departmentId: 1, departmentName: "Engineering" }];

function makeEmployee() {
  return {
    id: "EMP-013",
    employeeId: 13,
    fullName: "QA Employee",
    email: "qa.employee@example.invalid",
    phone: "+94771234567",
    dateOfBirth: "1990-01-15",
    gender: "Female",
    nationalId: "199001150013",
    nationality: "Sri Lankan",
    maritalStatus: "Single",
    personalEmail: "",
    residentialAddress: "1 Test Street",
    city: "Colombo",
    country: "Sri Lanka",
    postalCode: "10000",
    employeeAlternativePhone: "",
    departmentId: 1,
    positionId: 2,
    joined: "2026-01-01",
    employmentType: "Permanent",
    status: "Active",
    managerName: "QA Manager",
    workLocation: "Colombo",
    companyName: "Test Company",
    emergencyName: "QA Contact",
    relationship: "Other",
    emergencyPhone: "+94771234568",
    emergencyEmail: "",
    emergencyAddress: "2 Test Street",
    emergencyCity: "Colombo",
    emergencyAlternativePhone: "",
    documents: [],
  };
}

function renderEditEmployee(onUpdate = vi.fn(), onNavigate = vi.fn()) {
  render(
    <EmployeeWorkspace
      activeRole="System Administrator"
      activeView="editEmployee"
      departments={departments}
      editReturnView="viewEmployee"
      employees={[makeEmployee()]}
      notice=""
      noticeIsError={false}
      onCreate={vi.fn()}
      onDownload={vi.fn()}
      onEdit={vi.fn()}
      onNavigate={onNavigate}
      onUpdate={onUpdate}
      onView={vi.fn()}
      positions={positions}
      selectedEmployeeId="EMP-013"
    />,
  );
  return { onNavigate, onUpdate };
}

describe("EmployeeWorkspace error handling", () => {
  it("asks for confirmation and a reason before deleting an employee", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <EmployeeWorkspace
        activeRole="HR Manager"
        activeView="directory"
        departments={departments}
        editReturnView="directory"
        employees={[makeEmployee()]}
        notice=""
        noticeIsError={false}
        onCreate={vi.fn()}
        onDelete={onDelete}
        onDownload={vi.fn()}
        onEdit={vi.fn()}
        onNavigate={vi.fn()}
        onUpdate={vi.fn()}
        onView={vi.fn()}
        positions={positions}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete QA Employee" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Are you sure you want to delete QA Employee?");
    expect(onDelete).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Reason for deletion *"), "Duplicate record");
    await user.click(screen.getByRole("button", { name: "Delete employee" }));

    expect(onDelete).toHaveBeenCalledWith("EMP-013", "Duplicate record");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not show employee deletion actions to HR officers", () => {
    render(
      <EmployeeWorkspace
        activeRole="HR Officer"
        activeView="directory"
        departments={departments}
        editReturnView="directory"
        employees={[makeEmployee()]}
        notice=""
        noticeIsError={false}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onDownload={vi.fn()}
        onEdit={vi.fn()}
        onNavigate={vi.fn()}
        onUpdate={vi.fn()}
        onView={vi.fn()}
        positions={positions}
      />,
    );

    expect(screen.queryByRole("button", { name: "Delete QA Employee" })).not.toBeInTheDocument();
  });

  it("limits department managers to viewing and editing employees assigned to them", () => {
    render(
      <EmployeeWorkspace
        activeRole="Department Manager"
        activeView="directory"
        departments={departments}
        editReturnView="directory"
        employees={[makeEmployee()]}
        notice=""
        noticeIsError={false}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onDownload={vi.fn()}
        onEdit={vi.fn()}
        onNavigate={vi.fn()}
        onUpdate={vi.fn()}
        onView={vi.fn()}
        positions={positions}
      />,
    );

    expect(screen.getByRole("button", { name: "View QA Employee" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit QA Employee" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Employee" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete QA Employee" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Departments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Job Positions" })).not.toBeInTheDocument();
  });

  it("surfaces API errors when adding an employee", async () => {
    const onCreate = vi.fn().mockResolvedValue({ error: "An employee with this email already exists." });
    const { container } = render(
      <EmployeeWorkspace
        activeRole="System Administrator"
        activeView="addEmployee"
        departments={departments}
        editReturnView="directory"
        employees={[]}
        notice=""
        noticeIsError={false}
        onCreate={onCreate}
        onDownload={vi.fn()}
        onEdit={vi.fn()}
        onNavigate={vi.fn()}
        onUpdate={vi.fn()}
        onView={vi.fn()}
        positions={positions}
      />,
    );

    fireEvent.submit(container.querySelector("#employee-form"));

    expect(await screen.findByRole("alert")).toHaveTextContent("An employee with this email already exists.");
  });

  it("passes the validated emergency phone into the edit request", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const { onNavigate } = renderEditEmployee(onUpdate);

    await user.click(screen.getAllByRole("button", { name: "Save Changes" })[0]);

    expect(onUpdate).toHaveBeenCalledWith(
      "EMP-013",
      expect.objectContaining({ emergencyPhone: "+94 77 123 4568" }),
    );
    expect(onNavigate).toHaveBeenCalledWith("viewEmployee");
  });

  it("keeps the form open and shows an API error after a rejected edit", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue({ error: "Employee profile could not be saved." });
    const { onNavigate } = renderEditEmployee(onUpdate);

    await user.click(screen.getAllByRole("button", { name: "Save Changes" })[0]);

    expect(await screen.findByRole("alert")).toHaveTextContent("Employee profile could not be saved.");
    expect(onNavigate).not.toHaveBeenCalled();
  });
});
