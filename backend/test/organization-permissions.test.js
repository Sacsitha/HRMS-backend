const test = require("node:test");
const assert = require("node:assert/strict");
const { getRolesForPermission } = require("../src/config/rolePermissions");

test("only HR Managers can manage departments", () => {
  assert.deepEqual(getRolesForPermission("departments:manage"), ["HR Manager"]);
});

test("System Admins and HR Officers retain read-only department access", () => {
  const permissions = {
    "System Admin": getRolesForPermission("departments:read").includes("System Admin"),
    "HR Officer": getRolesForPermission("departments:read").includes("HR Officer"),
  };
  assert.deepEqual(permissions, { "System Admin": true, "HR Officer": true });
  assert.deepEqual(getRolesForPermission("departments:manage"), ["HR Manager"]);
});
