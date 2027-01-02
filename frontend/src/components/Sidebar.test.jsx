import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Sidebar from "./Sidebar.jsx";

afterEach(cleanup);

describe("Sidebar", () => {
  it.each(["Employee", "HR Manager", "System Admin"])(
    "shows Settings and navigates to it for the %s role",
    (role) => {
      const onNavigate = vi.fn();
      render(
        <Sidebar
          activeView="dashboard"
          onNavigate={onNavigate}
          profile={{ fullName: "Test User", roles: [role] }}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Settings" }));

      expect(onNavigate).toHaveBeenCalledWith("settings");
    },
  );

  it("hides Reports, Employee, and Recruitment navigation from Employees", () => {
    render(
      <Sidebar
        activeView="dashboard"
        onNavigate={vi.fn()}
        profile={{ fullName: "Test Employee", roles: ["Employee"] }}
      />,
    );

    expect(screen.queryByRole("button", { name: "Reports" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Employee" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Recruitment" })).toBeNull();
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
  });

  it.each(["Employee", "HR Officer", "HR Manager", "System Admin"])(
    "hides Attendance navigation from %s",
    (role) => {
      render(
        <Sidebar
          activeView="dashboard"
          onNavigate={vi.fn()}
          profile={{ fullName: "Test User", roles: [role] }}
        />,
      );

      expect(screen.queryByRole("button", { name: "Attendance" })).toBeNull();
    },
  );

  it.each(["HR Manager", "System Admin"])(
    "keeps Reports available to %s",
    (role) => {
      render(
        <Sidebar
          activeView="dashboard"
          onNavigate={vi.fn()}
          profile={{ fullName: "Admin User", roles: [role] }}
        />,
      );

      expect(screen.getByRole("button", { name: "Reports" })).toBeTruthy();
    },
  );

  it("shows Reports and Recruitment navigation to HR Officers", () => {
    render(
      <Sidebar
        activeView="dashboard"
        onNavigate={vi.fn()}
        profile={{ fullName: "HR User", roles: ["HR Officer"] }}
      />,
    );

    expect(screen.getByRole("button", { name: "Reports" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recruitment" })).toBeTruthy();
  });

  it("shows Employee navigation to HR Officer, matching its backend permission", () => {
    render(
      <Sidebar
        activeView="dashboard"
        onNavigate={vi.fn()}
        profile={{ fullName: "HR User", roles: ["HR Officer"] }}
      />,
    );

    expect(screen.getByRole("button", { name: "Employee" })).toBeTruthy();
  });
});
