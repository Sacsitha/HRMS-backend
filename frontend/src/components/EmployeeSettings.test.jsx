import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
});
