import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmployeeSettings from "./EmployeeSettings.jsx";
import { apiRequest } from "../api.js";

vi.mock("../api.js", () => ({
  apiRequest: vi.fn(),
}));

const employeeProfile = (positionName) => ({
  employeeId: "E-100",
  fullName: "Taylor Employee",
  email: "taylor@example.com",
  phone: "+94770000000",
  department: { name: "Operations" },
  position: { name: positionName },
});

describe("EmployeeSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    apiRequest.mockResolvedValue({ employee: employeeProfile("Employee") });
  });

  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute("data-theme");
  });

  it("shows personal settings but not Team Setting for an employee", async () => {
    render(<EmployeeSettings onSignedOut={vi.fn()} />);

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Team Setting" })).toBeNull();
  });

  it("shows Team Setting to a manager with the Department Manager position", async () => {
    apiRequest.mockResolvedValue({ employee: employeeProfile("Department Manager") });
    render(<EmployeeSettings onSignedOut={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Team Setting" })).toBeTruthy();
    });
  });

  it("shows Team Setting when the position is exactly Manager", async () => {
    apiRequest.mockResolvedValue({ employee: employeeProfile("Manager") });
    render(<EmployeeSettings onSignedOut={vi.fn()} />);

    expect(await screen.findByRole("heading", { name: "Team Setting" })).toBeTruthy();
  });

  it("shows profile load errors and retries successfully", async () => {
    apiRequest
      .mockRejectedValueOnce(new Error("Profile unavailable"))
      .mockResolvedValueOnce({ employee: employeeProfile("Employee") });
    render(<EmployeeSettings onSignedOut={vi.fn()} />);

    expect((await screen.findByRole("alert")).textContent).toContain("Profile unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry profile load" }));
    expect(await screen.findByText("Taylor Employee")).toBeTruthy();
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("saves edited profile fields and preserves the editor when the API fails", async () => {
    apiRequest
      .mockResolvedValueOnce({ employee: employeeProfile("Employee") })
      .mockRejectedValueOnce(new Error("Profile update rejected"));
    render(<EmployeeSettings onSignedOut={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), {
      target: { value: "  New Name  " },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Phone" }), {
      target: { value: "  +94771112222  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(apiRequest).toHaveBeenLastCalledWith("/api/employees/me", {
      method: "PATCH",
      body: { fullName: "New Name", phone: "+94771112222" },
    });
    expect((await screen.findByRole("alert")).textContent).toContain("Profile update rejected");
    expect(screen.getByRole("button", { name: "Save profile" })).toBeTruthy();
  });

  it("rejects mismatched password confirmation without calling the API", async () => {
    render(<EmployeeSettings onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Settings" });

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "current-password" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "new-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "different-password" },
    });
    fireEvent.submit(screen.getByLabelText("Confirm new password").closest("form"));

    expect((await screen.findByRole("alert")).textContent).toContain("do not match");
    expect(apiRequest.mock.calls.some(([path]) => path === "/api/auth/change-password")).toBe(false);
  });
});
