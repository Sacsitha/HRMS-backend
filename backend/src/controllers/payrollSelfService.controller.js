const { Prisma } = require("@prisma/client");
const PDFDocument = require("pdfkit");
const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { assertAllowedFields } = require("../utils/requestValidation");
const { monthRange, parseMonth } = require("./payroll.controller");

const formatMonth = (date) => date.toISOString().slice(0, 7);
const formatDisplayMonth = (date) => date.toLocaleDateString("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const amountString = (amount) => amount?.toString() ?? null;

const serializePayslip = (record) => ({
  payrollRecordId: record.payrollRecordId,
  payrollMonth: formatMonth(record.payrollMonth),
  basic: record.basic.toString(),
  allowances: record.allowances.toString(),
  transportAllowance: amountString(record.transportAllowance),
  bonus: amountString(record.bonus),
  grossEarnings: amountString(record.grossEarnings),
  deductions: record.deductions.toString(),
  epfDeduction: amountString(record.epfDeduction),
  taxDeduction: amountString(record.taxDeduction),
  otherDeductions: amountString(record.otherDeductions),
  totalDeductions: record.deductions.toString(),
  netPay: record.netPay.toString(),
  status: record.status,
});

const getSessionEmployeeId = async (req) => {
  const employee = await prisma.employee.findUnique({
    where: { userId: req.auth.userId },
    select: { employeeId: true },
  });
  if (!employee) {
    throw new AppError(
      "Your account is not associated with an employee record",
      403,
      "PAYROLL_EMPLOYEE_IDENTITY_REQUIRED",
    );
  }
  return employee.employeeId;
};

const getSessionEmployeeDetails = async (req) => {
  const employee = await prisma.employee.findUnique({
    where: { userId: req.auth.userId },
    select: { employeeId: true, fullName: true },
  });
  if (!employee) {
    throw new AppError(
      "Your account is not associated with an employee record",
      403,
      "PAYROLL_EMPLOYEE_IDENTITY_REQUIRED",
    );
  }
  return employee;
};

const getMyPayslip = async (req, res, next) => {
  try {
    assertAllowedFields(req.query, ["month"], "My payslip query");
    const requestedMonth = req.query.month === undefined
      ? undefined
      : parseMonth(req.query.month);
    const employeeId = await getSessionEmployeeId(req);
    const records = await prisma.payrollRecord.findMany({
      where: { employeeId, status: "Approved" },
      orderBy: [{ payrollMonth: "desc" }, { payrollRecordId: "desc" }],
    });
    const availableMonths = [...new Set(records.map(({ payrollMonth }) => formatMonth(payrollMonth)))];
    const month = requestedMonth === undefined
      ? availableMonths[0] ?? null
      : requestedMonth;
    const selectedRecord = month
      ? records.find((record) => formatMonth(record.payrollMonth) === month) ?? null
      : null;

    res.json({
      success: true,
      message: "Approved payslips retrieved successfully",
      data: {
        month,
        availableMonths,
        payslip: selectedRecord ? serializePayslip(selectedRecord) : null,
        history: records.map(serializePayslip),
      },
    });
  } catch (error) {
    next(error);
  }
};

const formatMoney = (amount) => {
  if (amount === null || amount === undefined) return "—";
  const [whole, fraction] = new Prisma.Decimal(amount).toFixed(2).split(".");
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `Rs. ${groupedWhole}.${fraction}`;
};

const createPayslipPdf = (record, employee) => new Promise((resolve, reject) => {
  const document = new PDFDocument({ size: "A4", margin: 48 });
  const chunks = [];
  document.on("data", (chunk) => chunks.push(chunk));
  document.once("end", () => resolve(Buffer.concat(chunks)));
  document.once("error", reject);

  const row = (label, amount) => {
    document.fontSize(10).fillColor("#526271").text(label, { continued: true });
    document.fillColor("#17212b").text(formatMoney(amount), { align: "right" });
  };

  document.fillColor("#0787a5").fontSize(18).text("HRMS");
  document.moveDown(0.25);
  document.fillColor("#17212b").fontSize(23).text("My Payslip");
  document.moveDown(0.35);
  document.fillColor("#526271").fontSize(10).text(`Employee: ${employee.fullName || "Name not set"}`);
  document.text(`Employee ID: ${employee.employeeId}`);
  document.moveDown(0.3);
  document.fillColor("#667788").fontSize(11).text(`${formatDisplayMonth(record.payrollMonth)} · Approved`);
  if (record.isSample) {
    document.fillColor("#a25a00").fontSize(10).text("Sample data");
  }
  document.moveDown(0.8);
  document.fillColor("#17212b").fontSize(14).text("Net Pay");
  document.fillColor("#0787a5").fontSize(22).text(formatMoney(record.netPay));
  document.moveDown(0.8);

  document.fillColor("#17212b").fontSize(13).text("Earnings");
  document.moveDown(0.3);
  row("Basic Salary", record.basic);
  row("Transport Allowance", record.transportAllowance);
  row("Bonus", record.bonus);
  row("Gross Earnings", record.grossEarnings);
  document.moveDown(0.7);

  document.fillColor("#17212b").fontSize(13).text("Deductions");
  document.moveDown(0.3);
  row("EPF (8%)", record.epfDeduction);
  row("Tax", record.taxDeduction);
  row("Other", record.otherDeductions);
  row("Total Deductions", record.deductions);
  document.moveDown(0.8);
  document.fillColor("#526271").fontSize(10).text(
    `${formatMoney(record.grossEarnings)} - ${formatMoney(record.deductions)} = ${formatMoney(record.netPay)}`,
  );
  document.end();
});

const downloadMyPayslip = async (req, res, next) => {
  try {
    assertAllowedFields(req.query, ["month"], "Payslip download query");
    const month = parseMonth(req.query.month);
    const employee = await getSessionEmployeeDetails(req);
    const record = await prisma.payrollRecord.findFirst({
      where: {
        employeeId: employee.employeeId,
        status: "Approved",
        payrollMonth: monthRange(month),
      },
      orderBy: { payrollRecordId: "desc" },
    });
    if (!record) {
      throw new AppError("Approved payslip not found", 404, "PAYROLL_PAYSLIP_NOT_FOUND");
    }

    const pdf = await createPayslipPdf(record, employee);
    res
      .status(200)
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="payslip-${month}.pdf"`,
        "Content-Length": pdf.length,
      })
      .send(pdf);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMyPayslip,
  downloadMyPayslip,
  serializePayslip,
};
