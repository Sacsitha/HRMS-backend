import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render, screen, waitFor, within } = await import("@testing-library/react");
const h = React.createElement;
const vite = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.js", import.meta.url)),
  server: { middlewareMode: true },
  appType: "custom",
});
const [{ default: MyPerformanceWorkspace }, { default: PerformanceWorkspace }, { default: PayrollWorkspace },
  { default: MyPayslipWorkspace }, { default: PerformanceAccess }, { default: ProfileMenu }, { default: App }] = await Promise.all([
  vite.ssrLoadModule("/src/components/MyPerformanceWorkspace.jsx"),
  vite.ssrLoadModule("/src/components/PerformanceWorkspace.jsx"),
  vite.ssrLoadModule("/src/components/PayrollWorkspace.jsx"),
  vite.ssrLoadModule("/src/components/MyPayslipWorkspace.jsx"),
  vite.ssrLoadModule("/src/components/PerformanceAccess.jsx"),
  vite.ssrLoadModule("/src/components/ProfileMenu.jsx"),
  vite.ssrLoadModule("/src/App.jsx"),
]);

const originalFetch = globalThis.fetch;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
const originalAnchorClick = dom.window.HTMLAnchorElement.prototype.click;
let requests = [];

after(async () => {
  await vite.close();
  dom.window.close();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  dom.window.HTMLAnchorElement.prototype.click = originalAnchorClick;
  requests = [];
});

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => payload,
  };
}

function mockFetch(handler) {
  requests = [];
  globalThis.fetch = async (url, options = {}) => {
    const request = { url: String(url), options };
    requests.push(request);
    return handler(request);
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function teamResponse(items = [], periods = ["2026-Q4"]) {
  return jsonResponse({ success: true, data: { items, periods } });
}

function pendingReview(overrides = {}) {
  return {
    employeeId: 25,
    employeeName: "Fictional Teammate",
    departmentName: "Operations",
    periodLabel: "2026-Q4",
    status: "Pending",
    lastRating: null,
    ratings: {},
    comments: "",
    validationFlags: [],
    ...overrides,
  };
}

function payrollResponse(items = []) {
  return jsonResponse({
    success: true,
    data: {
      month: "2026-10",
      availableMonths: ["2026-10"],
      summary: { totalPayroll: "90000", employeesProcessed: items.length, flaggedRecords: 0 },
      items,
    },
  });
}

function payrollRecord(overrides = {}) {
  return {
    payrollRecordId: 44,
    employeeId: 25,
    employeeName: "Fictional Teammate",
    payrollMonth: "2026-10",
    basic: "85000",
    allowances: "0",
    deductions: "8500",
    netPay: "76500",
    status: "Pending",
    validatedAt: "2026-11-01T00:00:00.000Z",
    validationFlags: [],
    ...overrides,
  };
}

function payslip(month, id, overrides = {}) {
  return {
    payrollRecordId: id,
    payrollMonth: month,
    basic: "85000",
    transportAllowance: "0",
    bonus: "0",
    allowances: "0",
    grossEarnings: "85000",
    epfDeduction: "6800",
    taxDeduction: "1700",
    otherDeductions: "0",
    totalDeductions: "8500",
    deductions: "8500",
    netPay: "76500",
    status: "Approved",
    ...overrides,
  };
}

const employeeContext = {
  employeeId: 12,
  employeeName: "Fictional Employee",
  roles: ["Employee"],
  permissions: ["payroll:self:read"],
};

const hrManagerContext = {
  employeeId: 3,
  employeeName: "Fictional HR Manager",
  roles: ["HR Manager"],
  permissions: [
    "payroll:view",
    "payroll:validate",
    "payroll:approve",
    "payroll:reject",
    "payroll:self:read",
    "performance:evaluations:team:read",
    "performance:evaluations:write",
  ],
};

test("My Performance shows loading, empty, and API error states", async (t) => {
  await t.test("loading", async () => {
    const history = deferred();
    const goals = deferred();
    mockFetch(({ url }) => url.includes("performance-history")
      ? history.promise
      : goals.promise);
    render(h(MyPerformanceWorkspace, { employeeId: 12 }));
    assert.ok(screen.getByText(/Loading your saved performance reviews/));
    history.resolve(jsonResponse({ success: true, data: { evaluations: [] } }));
    goals.resolve(jsonResponse({ success: true, data: { items: [] } }));
    await screen.findByRole("heading", { name: "My Performance" });
  });

  await t.test("empty", async () => {
    mockFetch(() => jsonResponse({ success: true, data: { evaluations: [], items: [] } }));
    render(h(MyPerformanceWorkspace, { employeeId: 12 }));
    assert.ok(await screen.findByText(/No submitted reviews are available yet/));
    assert.ok(screen.getByText(/No goals for this review period/));
  });

  await t.test("error", async () => {
    mockFetch(() => jsonResponse({ error: { message: "Performance service unavailable" } }, 503));
    render(h(MyPerformanceWorkspace, { employeeId: 12 }));
    assert.ok(await screen.findByText("Performance service unavailable"));
    assert.equal(screen.queryByText(/Fictional/), null);
  });
});

test("Employee can access My Performance without a Team Reviews link", async () => {
  mockFetch(({ url }) => url.includes("performance-history")
    ? jsonResponse({ success: true, data: { evaluations: [] } })
    : jsonResponse({ success: true, data: { items: [] } }));
  render(h(PerformanceAccess, {
    activeView: "my-performance",
    initialContext: employeeContext,
    onContextChange: () => {},
    onNavigate: () => {},
  }));
  assert.ok(await screen.findByRole("heading", { name: "My Performance" }));
  assert.equal(screen.queryByRole("button", { name: "Team reviews" }), null);
});

test("Team Reviews shows loading, empty, and API error states", async (t) => {
  await t.test("loading", async () => {
    const response = deferred();
    mockFetch(() => response.promise);
    render(h(PerformanceWorkspace, { canReviewOthers: true, context: hrManagerContext, onNavigate: () => {} }));
    assert.ok(screen.getByText(/Loading team reviews from HRMS/));
    response.resolve(teamResponse());
    assert.ok(await screen.findByText(/No employees are assigned to your review scope/));
  });

  await t.test("empty", async () => {
    mockFetch(() => teamResponse());
    render(h(PerformanceWorkspace, { canReviewOthers: true, context: hrManagerContext, onNavigate: () => {} }));
    assert.ok(await screen.findByText(/No employees are assigned to your review scope/));
  });

  await t.test("error", async () => {
    mockFetch(() => jsonResponse({ error: { message: "Team review service unavailable" } }, 503));
    render(h(PerformanceWorkspace, { canReviewOthers: true, context: hrManagerContext, onNavigate: () => {} }));
    assert.ok(await screen.findByText("Team review service unavailable"));
  });
});

test("Team Reviews access is denied to Employee and available to HR Manager", async (t) => {
  await t.test("Employee is denied", async () => {
    render(h(PerformanceAccess, {
      activeView: "performance",
      initialContext: employeeContext,
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByText("Your role does not have permission to access this workspace."));
  });

  await t.test("HR Manager can view the review list", async () => {
    mockFetch(() => teamResponse());
    render(h(PerformanceAccess, {
      activeView: "performance",
      initialContext: hrManagerContext,
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByRole("heading", { name: "Team reviews" }));
  });
});

test("Team Reviews validates missing ratings without saving", async () => {
  mockFetch(() => teamResponse([pendingReview()]));
  render(h(PerformanceWorkspace, { canReviewOthers: true, onNavigate: () => {} }));
  fireEvent.click(await screen.findByRole("button", { name: "Review" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit review" }));
  assert.ok(await screen.findByText("Select a rating from 1 to 5 for every category."));
  assert.equal(requests.some(({ options }) => options.method === "POST" || options.method === "PATCH"), false);
});

test("Team Reviews submits all ratings and reloads after a successful save", async () => {
  let teamLoadCount = 0;
  mockFetch(({ url, options }) => {
    if (url.includes("/team?")) {
      teamLoadCount += 1;
      return teamResponse(teamLoadCount === 1 ? [pendingReview()] : [
        pendingReview({ evaluationId: 81, status: "Reviewed", lastRating: 4 }),
      ]);
    }
    if (url.endsWith("/performance-evaluations") && options.method === "POST") {
      return jsonResponse({ success: true, data: { evaluationId: 81 } });
    }
    return jsonResponse({ success: true, data: {} });
  });
  render(h(PerformanceWorkspace, { canReviewOthers: true, onNavigate: () => {} }));
  fireEvent.click(await screen.findByRole("button", { name: "Review" }));
  const ratings = [
    ["Work quality rating", "5 stars"],
    ["Productivity rating", "4 stars"],
    ["Teamwork rating", "3 stars"],
    ["Communication rating", "4 stars"],
  ];
  for (const [groupName, buttonName] of ratings) {
    fireEvent.click(within(screen.getByRole("group", { name: groupName })).getByRole("button", { name: buttonName }));
  }
  fireEvent.change(screen.getByLabelText("Comments"), { target: { value: "Excellent progress" } });
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit review" }));
  assert.ok(await screen.findByText(/Review for Fictional Teammate saved to HRMS/));
  assert.deepEqual(requests.filter(({ options }) => options.method).map(({ url, options }) => [
    options.method,
    url,
    options.body ? JSON.parse(options.body) : undefined,
  ]), [
    ["POST", "/api/v1/performance-evaluations", { employeeId: 25, periodLabel: "2026-Q4" }],
    ["PATCH", "/api/v1/performance-evaluations/81", {
      workQuality: 5,
      productivity: 4,
      teamwork: 3,
      communication: 4,
      strengths: "Excellent progress",
    }],
    ["POST", "/api/v1/performance-evaluations/81/submit", {}],
  ]);
  assert.equal(teamLoadCount, 2);
});

test("Team Reviews keeps typed ratings and comments after a failed save", async () => {
  mockFetch(({ url, options }) => {
    if (url.includes("/team?")) return teamResponse([pendingReview()]);
    if (url.endsWith("/performance-evaluations") && options.method === "POST") {
      return jsonResponse({ success: true, data: { evaluationId: 81 } });
    }
    if (options.method === "PATCH") {
      return jsonResponse({ error: { message: "Save failed" } }, 500);
    }
    return jsonResponse({ success: true, data: {} });
  });
  render(h(PerformanceWorkspace, { canReviewOthers: true, onNavigate: () => {} }));
  fireEvent.click(await screen.findByRole("button", { name: "Review" }));
  for (const category of ["Work quality", "Productivity", "Teamwork", "Communication"]) {
    fireEvent.click(within(screen.getByRole("group", { name: `${category} rating` }))
      .getByRole("button", { name: "4 stars" }));
  }
  const comment = screen.getByLabelText("Comments");
  fireEvent.change(comment, { target: { value: "Keep these typed values" } });
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit review" }));
  assert.ok(await screen.findByText("Save failed"));
  assert.equal(comment.value, "Keep these typed values");
  for (const category of ["Work quality", "Productivity", "Teamwork", "Communication"]) {
    assert.equal(
      within(screen.getByRole("group", { name: `${category} rating` }))
        .getByRole("button", { name: "4 stars" }).getAttribute("aria-pressed"),
      "true",
    );
  }
});

test("Payroll Management shows loading, empty, and API error states", async (t) => {
  const permissions = ["payroll:validate"];
  await t.test("loading", async () => {
    const response = deferred();
    mockFetch(() => response.promise);
    render(h(PayrollWorkspace, {
      userContext: { ...hrManagerContext, permissions },
      onNavigate: () => {},
    }));
    assert.ok(screen.getByText(/Loading payroll records/));
    response.resolve(payrollResponse());
    assert.ok(await screen.findByText(/No payroll records for/));
  });

  await t.test("empty", async () => {
    mockFetch(() => payrollResponse());
    render(h(PayrollWorkspace, {
      userContext: { ...hrManagerContext, permissions },
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByText(/No payroll records for/));
  });

  await t.test("error", async () => {
    mockFetch(() => jsonResponse({ error: { message: "Payroll service unavailable" } }, 503));
    render(h(PayrollWorkspace, {
      userContext: { ...hrManagerContext, permissions },
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByText("Payroll service unavailable"));
  });
});

test("Payroll Management access is denied to Employee and available to HR Manager", async (t) => {
  await t.test("Employee is denied", async () => {
    render(h(PerformanceAccess, {
      activeView: "payroll",
      initialContext: employeeContext,
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByRole("heading", { name: "Payroll is not available" }));
  });

  await t.test("HR Manager can view payroll", async () => {
    mockFetch(() => payrollResponse());
    render(h(PerformanceAccess, {
      activeView: "payroll",
      initialContext: hrManagerContext,
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByRole("heading", { name: "Payroll Management" }));
  });
});

test("Payroll must be validated before record actions are available", async () => {
  let validated = false;
  mockFetch(({ url, options }) => {
    if (url.endsWith("/payroll/validate") && options.method === "POST") {
      validated = true;
      return payrollResponse([payrollRecord({ validatedAt: "2026-11-02T00:00:00.000Z" })]);
    }
    return payrollResponse([payrollRecord({ validatedAt: validated ? "2026-11-02T00:00:00.000Z" : null })]);
  });
  render(h(PayrollWorkspace, { userContext: hrManagerContext, onNavigate: () => {} }));
  assert.ok(await screen.findByText("Validate before action"));
  assert.equal(screen.queryByRole("button", { name: "Approve" }), null);
  fireEvent.click(screen.getByRole("button", { name: "Validate Payroll" }));
  await waitFor(() => assert.equal(validated, true));
  assert.ok(await screen.findByRole("button", { name: "Approve" }));
  assert.ok(requests.some(({ url, options }) => url.endsWith("/payroll/validate") && options.method === "POST"));
});

test("Flagged payroll approval requires explicit confirmation and a note", async () => {
  const flagged = payrollRecord({
    validationFlags: [{ code: "NET_PAY_MISMATCH", reason: "Calculated net pay differs." }],
  });
  mockFetch(({ url }) => url.endsWith("/payroll/44/approve")
    ? jsonResponse({ success: true, data: {} })
    : payrollResponse([flagged]));
  render(h(PayrollWorkspace, { userContext: hrManagerContext, onNavigate: () => {} }));
  fireEvent.click(await screen.findByRole("button", { name: "Approve", exact: true }));
  const submit = within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" });
  assert.equal(submit.disabled, true);
  const note = screen.getByLabelText("Approval note *");
  fireEvent.change(note, { target: { value: "Reviewed against source records" } });
  assert.equal(submit.disabled, true);
  fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed these flags/ }));
  assert.equal(submit.disabled, false);
  fireEvent.click(submit);
  await waitFor(() => assert.ok(requests.some(({ url, options }) =>
    url.endsWith("/payroll/44/approve") && options.method === "POST")));
  const approvalRequest = requests.find(({ url }) => url.endsWith("/payroll/44/approve"));
  assert.deepEqual(JSON.parse(approvalRequest.options.body), {
    confirmation: true,
    note: "Reviewed against source records",
  });
});

test("Payroll rejection requires a non-empty reason", async () => {
  mockFetch(({ url }) => url.endsWith("/payroll/44/reject")
    ? jsonResponse({ success: true, data: {} })
    : payrollResponse([payrollRecord()]));
  render(h(PayrollWorkspace, { userContext: hrManagerContext, onNavigate: () => {} }));
  fireEvent.click(await screen.findByRole("button", { name: "Reject", exact: true }));
  const submit = within(screen.getByRole("dialog")).getByRole("button", { name: "Reject" });
  assert.equal(submit.disabled, true);
  const reason = screen.getByLabelText("Rejection reason *");
  fireEvent.change(reason, { target: { value: "Incorrect payroll calculation" } });
  assert.equal(submit.disabled, false);
  fireEvent.click(submit);
  await waitFor(() => assert.ok(requests.some(({ url, options }) =>
    url.endsWith("/payroll/44/reject") && options.method === "POST")));
  const rejectionRequest = requests.find(({ url }) => url.endsWith("/payroll/44/reject"));
  assert.deepEqual(JSON.parse(rejectionRequest.options.body), { reason: "Incorrect payroll calculation" });
});

test("My Payslip shows loading, empty, and API error states", async (t) => {
  await t.test("loading", async () => {
    const response = deferred();
    mockFetch(() => response.promise);
    render(h(MyPayslipWorkspace));
    assert.ok(screen.getByText(/Loading your approved payslips/));
    response.resolve(jsonResponse({ success: true, data: { history: [], availableMonths: [], month: null } }));
    assert.ok(await screen.findByRole("heading", { name: "No approved payslips yet" }));
  });

  await t.test("empty", async () => {
    mockFetch(() => jsonResponse({ success: true, data: { history: [], availableMonths: [], month: null } }));
    render(h(MyPayslipWorkspace));
    assert.ok(await screen.findByRole("heading", { name: "No approved payslips yet" }));
  });

  await t.test("error", async () => {
    mockFetch(() => jsonResponse({ error: { message: "Payslip service unavailable" } }, 503));
    render(h(MyPayslipWorkspace));
    assert.ok(await screen.findByText("Payslip service unavailable"));
  });
});

test("Employee can access My Payslip while HR Manager without self-read permission is denied", async (t) => {
  await t.test("Employee is allowed", async () => {
    mockFetch(() => jsonResponse({ success: true, data: { history: [], availableMonths: [], month: null } }));
    render(h(PerformanceAccess, {
      activeView: "my-payslip",
      initialContext: employeeContext,
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByRole("heading", { name: "My Payslip" }));
  });

  await t.test("HR Manager without payroll:self:read is denied", async () => {
    render(h(PerformanceAccess, {
      activeView: "my-payslip",
      initialContext: { ...hrManagerContext, permissions: ["payroll:view"] },
      onContextChange: () => {},
      onNavigate: () => {},
    }));
    assert.ok(await screen.findByRole("heading", { name: "My Payslip is not available" }));
  });
});

test("My Payslip month changes update the displayed details", async () => {
  mockFetch(() => jsonResponse({
    success: true,
    data: {
      month: "2026-10",
      availableMonths: ["2026-10", "2026-09"],
      history: [payslip("2026-10", 2), payslip("2026-09", 1, { netPay: "70000" })],
    },
  }));
  render(h(MyPayslipWorkspace));
  assert.ok(await screen.findByRole("heading", { name: "October 2026 Payslip" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Payslip month" }), { target: { value: "2026-09" } });
  assert.ok(screen.getByRole("heading", { name: "September 2026 Payslip" }));
  assert.ok(within(document.querySelector(".payslip-card")).getByText("Rs. 70,000"));
});

test("My Payslip downloads the selected month as a PDF", async () => {
  let clickedDownload;
  URL.createObjectURL = () => "blob:mock-payslip";
  URL.revokeObjectURL = () => {};
  dom.window.HTMLAnchorElement.prototype.click = function click() {
    clickedDownload = { href: this.href, download: this.download };
  };
  mockFetch(({ url }) => url.includes("/pdf")
    ? {
      ok: true,
      status: 200,
      headers: { get: () => "application/pdf" },
      blob: async () => new Blob(["%PDF-mock"], { type: "application/pdf" }),
    }
    : jsonResponse({
      success: true,
      data: {
        month: "2026-10",
        availableMonths: ["2026-10"],
        history: [payslip("2026-10", 2)],
      },
    }));
  render(h(MyPayslipWorkspace));
  fireEvent.click(await screen.findByRole("button", { name: "Download Payslip" }));
  await waitFor(() => assert.ok(clickedDownload));
  assert.match(requests.find(({ url }) => url.includes("/pdf")).url, /month=2026-10/);
  assert.equal(clickedDownload.download, "payslip-2026-10.pdf");
});

test("My Payslip displays the approved-only history returned by the mock API", async () => {
  mockFetch(() => jsonResponse({
    success: true,
    data: {
      month: "2026-10",
      availableMonths: ["2026-10"],
      history: [payslip("2026-10", 2)],
    },
  }));
  render(h(MyPayslipWorkspace));
  assert.ok(await screen.findByRole("heading", { name: "October 2026 Payslip" }));
  assert.equal(document.querySelectorAll(".payslip-history-table tbody tr").length, 1);
  assert.equal(screen.getAllByText("Approved").length, 2);
});

test("Sign out clears the open profile menu after success and reports failure without closing", async (t) => {
  await t.test("successful sign out", async () => {
    let signOutCalls = 0;
    render(h(ProfileMenu, {
      onSignOut: async () => { signOutCalls += 1; return true; },
      profileName: "Fictional Employee",
      profileRole: "Employee",
      userContext: employeeContext,
    }));
    fireEvent.click(screen.getByRole("button", { name: "Open profile menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => assert.equal(signOutCalls, 1));
    assert.equal(screen.queryByRole("button", { name: "Sign out" }), null);
  });

  await t.test("failed sign out", async () => {
    render(h(ProfileMenu, {
      onSignOut: async () => false,
      profileName: "Fictional Employee",
      profileRole: "Employee",
      signOutError: "Could not reach the HRMS server.",
      userContext: employeeContext,
    }));
    fireEvent.click(screen.getByRole("button", { name: "Open profile menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    assert.ok(await screen.findByRole("button", { name: "Sign out" }));
    assert.ok(screen.getByText("Could not reach the HRMS server."));
  });
});

test("A signed-in app session can sign out and return to sign in", async () => {
  let currentUserRequests = 0;
  mockFetch(({ url, options }) => {
    if (url === "/api/auth/me") {
      currentUserRequests += 1;
      return currentUserRequests === 1
        ? jsonResponse({ error: { message: "Not authenticated" } }, 401)
        : jsonResponse({
          userId: 7,
          email: "employee@example.invalid",
          roles: ["Employee"],
          employee: { employeeId: 25, fullName: "Fictional Employee" },
        });
    }
    if (url === "/api/auth/login") return jsonResponse({ challengeId: "challenge-1", expiresIn: 300 });
    if (url === "/api/auth/verify-otp") return jsonResponse({ token: "session-token" });
    if (url === "/api/v1/dashboard/summary") return jsonResponse({ success: true, data: {} });
    if (url === "/api/auth/logout" && options.method === "POST") {
      return jsonResponse({ message: "Logged out successfully." });
    }
    throw new Error(`Unexpected mocked request: ${options.method ?? "GET"} ${url}`);
  });
  render(h(App));
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "employee@example.invalid" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "valid-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
  await screen.findByRole("button", { name: "Verify & Continue" });
  fireEvent.change(screen.getByLabelText("Email verification code, digit 1"), { target: { value: "123456" } });
  fireEvent.change(screen.getByLabelText("SMS verification code, digit 1"), { target: { value: "654321" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify & Continue" }));
  await waitFor(() => assert.ok(document.querySelector(".sidebar")?.textContent.includes("Fictional Employee")));
  const sidebar = within(document.querySelector(".sidebar"));
  fireEvent.click(sidebar.getByRole("button", { name: "Open profile menu" }));
  fireEvent.click(sidebar.getByRole("button", { name: "Sign out" }));
  assert.ok(await screen.findByRole("heading", { name: "Sign in to your account" }));
  assert.equal(document.querySelector(".sidebar"), null);
  assert.ok(requests.some(({ url, options }) => url === "/api/auth/logout" && options.method === "POST"));
});
