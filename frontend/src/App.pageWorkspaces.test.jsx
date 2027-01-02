import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { apiRequest } from "./api.js";

vi.mock("./api.js", () => ({
  apiRequest: vi.fn(),
}));

vi.mock("./components/Sidebar.jsx", () => ({
  default: ({ onNavigate }) => (
    <nav>
      <button onClick={() => onNavigate("dashboard")} type="button">Dashboard</button>
      <button onClick={() => onNavigate("directory")} type="button">Directory</button>
      <button onClick={() => onNavigate("performance")} type="button">Performance</button>
      <button onClick={() => onNavigate("recruitment")} type="button">Recruitment</button>
    </nav>
  ),
}));

vi.mock("./components/ReportsWorkspace.jsx", () => ({
  default: () => <h1>Reports &amp; Analytics</h1>,
}));

function setSessionRole(role = "HR Manager") {
  apiRequest.mockImplementation((path) => {
    if (path === "/api/employees/me") {
      return Promise.resolve({
        employee: {
          employeeId: "E-1",
          fullName: "Test User",
          email: "test@example.com",
          roles: [role],
        },
      });
    }
    if (path === "/api/v1/dashboard/summary") {
      return Promise.resolve({
        data: {
          headcount: { totalEmployees: 18, activeEmployees: { available: true } },
          leave: { pending: 2 },
          recruitment: { vacancies: { open: 3 }, applicants: { total: 7 } },
          attendance: { presentToday: 12 },
        },
      });
    }
    if (path.startsWith("/api/employees?")) {
      return Promise.resolve({
        employees: [{
          employeeId: "E-2",
          fullName: "Taylor Example",
          email: "taylor@example.com",
          department: { name: "People" },
          position: { name: "Analyst" },
          isActive: true,
        }],
        pagination: { page: 1, totalPages: 1, total: 1 },
      });
    }
    if (path.startsWith("/api/v1/performance-goals/employee/")) {
      return Promise.resolve({
        data: {
          items: [{
            goalId: 12,
            title: "Improve onboarding",
            dueDate: "2027-03-31T00:00:00.000Z",
            progress: 50,
            status: "InProgress",
          }],
          summary: {
            totalGoals: 1,
            averageProgress: 50,
            statusCounts: { InProgress: 1 },
          },
        },
      });
    }
    return Promise.resolve({});
  });
}

describe("App page workspaces", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders dashboard metrics and ignores attendance summary data", async () => {
    setSessionRole();
    render(<App />);

    expect(await screen.findByText("18")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.queryByText("12")).toBeNull();
    expect(screen.queryByText(/attendance/i)).toBeNull();
  });

  it("loads directory rows and sends the employee search query", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Directory" }));
    expect(await screen.findByText("Taylor Example")).toBeTruthy();
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/employees?page=1&limit=20",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Search employees" }), {
      target: { value: "Taylor" },
    });
    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        "/api/employees?page=1&limit=20&search=Taylor",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("shows directory API failures and retries the request", async () => {
    setSessionRole();
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/employees?")) {
        return Promise.reject(new Error("Directory unavailable"));
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Directory" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Directory unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(apiRequest.mock.calls.filter(([path]) => path.startsWith("/api/employees?"))).toHaveLength(2);
    });
  });

  it("loads performance goal metrics and reports API failures", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect(await screen.findByText("Improve onboarding")).toBeTruthy();
    expect(screen.getByText("Average progress").parentElement.textContent).toContain("50%");

    cleanup();
    vi.clearAllMocks();
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/v1/performance-goals/employee/")) {
        return Promise.reject(new Error("Goals unavailable"));
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Goals unavailable");
  });

  it("renders the generic placeholder for other application workspaces", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Recruitment" }));
    expect(await screen.findByRole("heading", { name: "Recruitment" })).toBeTruthy();
  });
});
