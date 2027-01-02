import { describe, expect, it } from "vitest";
import { canManageEmployeeWorkspace, getRoleSafeView } from "./roleAccess.js";

describe("roleAccess", () => {
  it("redirects Employees away from restricted workspaces", () => {
    for (const view of ["reports", "directory", "departments", "positions", "recruitment"]) {
      expect(getRoleSafeView(view, ["Employee"])).toBe("dashboard");
    }
  });

  it("allows HR workspace roles to open employee management pages", () => {
    for (const role of ["System Admin", "HR Manager", "HR Officer"]) {
      expect(canManageEmployeeWorkspace([role])).toBe(true);
      expect(getRoleSafeView("directory", [role])).toBe("directory");
      expect(getRoleSafeView("departments", [role])).toBe("departments");
      expect(getRoleSafeView("positions", [role])).toBe("positions");
    }
  });

  it("redirects non-managers away from employee management pages", () => {
    for (const roles of [[], ["Employee"], ["Recruiter"]]) {
      expect(canManageEmployeeWorkspace(roles)).toBe(false);
      expect(getRoleSafeView("directory", roles)).toBe("dashboard");
      expect(getRoleSafeView("departments", roles)).toBe("dashboard");
      expect(getRoleSafeView("positions", roles)).toBe("dashboard");
    }
  });

  it("does not restrict unrelated workspace views", () => {
    for (const view of ["dashboard", "leave", "training", "performance", "settings"]) {
      expect(getRoleSafeView(view, ["Employee"])).toBe(view);
    }
  });
});
