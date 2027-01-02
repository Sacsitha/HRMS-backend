import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { apiRequest } from "./api.js";

vi.mock("./api.js", () => ({
  apiRequest: vi.fn(),
}));

vi.mock("./components/Sidebar.jsx", () => ({
  default: ({ activeView, onNavigate }) => (
    <nav>
      <span>{activeView}</span>
      <button onClick={() => onNavigate("reports")} type="button">Try reports deep link</button>
      <button onClick={() => onNavigate("directory")} type="button">Try employee deep link</button>
      <button onClick={() => onNavigate("recruitment")} type="button">Try recruitment deep link</button>
      <button onClick={() => onNavigate("attendance")} type="button">Try attendance deep link</button>
    </nav>
  ),
}));

vi.mock("./components/ReportsWorkspace.jsx", () => ({
  default: () => <h1>Reports &amp; Analytics</h1>,
}));

function setSessionRole(role) {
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
      return Promise.resolve({ data: {} });
    }
    return Promise.resolve({});
  });
}

describe("App role access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/");
  });
  afterEach(cleanup);

  it.each(["Employee", "HR Officer", "HR Manager", "System Admin"])(
    "redirects %s away from Attendance without requesting Attendance APIs",
    async (role) => {
      setSessionRole(role);
      window.history.replaceState(null, "", "/attendance?month=1");
      render(<App />);

      expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeTruthy();
      expect(window.location.pathname).toBe("/");

      fireEvent.click(screen.getByRole("button", { name: "Try attendance deep link" }));
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
      expect(apiRequest.mock.calls.some(([path]) => path.startsWith("/api/v1/attendance"))).toBe(false);
    },
  );

  it("routes Employee attempts to Reports, Employee, and Recruitment back to Dashboard", async () => {
    setSessionRole("Employee");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeTruthy();
    for (const label of ["Try reports deep link", "Try employee deep link", "Try recruitment deep link"]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Reports & Analytics" })).toBeNull();
    }
  });

  it.each(["HR Manager", "System Admin"])(
    "allows %s to open Reports",
    async (role) => {
      setSessionRole(role);
      render(<App />);

      await screen.findByRole("heading", { name: "Dashboard" });
      fireEvent.click(screen.getByRole("button", { name: "Try reports deep link" }));
      expect(await screen.findByRole("heading", { name: "Reports & Analytics" })).toBeTruthy();
    },
  );
});
