import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Sidebar from "./Sidebar.jsx";

afterEach(cleanup);

describe("Sidebar", () => {
  it.each(["Employee", "Department Manager", "Admin"])(
    "shows Settings and navigates to it for the %s role",
    (role) => {
      const onNavigate = vi.fn();
      render(
        <Sidebar
          activeView="dashboard"
          onNavigate={onNavigate}
          profile={{ fullName: "Test User", role }}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Settings" }));

      expect(onNavigate).toHaveBeenCalledWith("settings");
    },
  );
});
