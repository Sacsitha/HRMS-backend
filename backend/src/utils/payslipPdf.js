const PDFDocument = require("pdfkit");

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const money = (value) => {
  const text = value && typeof value.toFixed === "function"
    ? value.toFixed(2)
    : String(value);
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new RangeError("Payslip contains an invalid monetary value");
  const [, sign, whole, fraction = ""] = match;
  return `Rs. ${sign}${BigInt(whole).toLocaleString("en-US")}.${fraction.padEnd(2, "0")}`;
};


const row = (doc, label, value, x, y, width, bold = false) => {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10).fillColor("#000");
  doc.text(label, x, y, { width: width - 100 });
  doc.text(value, x + width - 100, y, { width: 100, align: "right" });
};

const buildPayslipPdf = (payslip, res) => {
  const { payroll } = payslip;
  const doc = new PDFDocument({ size: "A4", margin: 50 });
  const filename = String(payslip.payslipNumber).replace(/[^A-Za-z0-9._-]/g, "_");

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename}.pdf"`
  );
  doc.on("error", (error) => res.destroy(error));
  doc.pipe(res);

 
  doc.font("Helvetica-Bold").fontSize(22).fillColor("#0891b2").text("HRMS", 50, 50);
  doc.fillColor("#000").fontSize(16).text(
    `${MONTHS[payroll.payMonth - 1]} ${payroll.payYear} Payslip`, 50, 85
  );
  doc.font("Helvetica").fontSize(10).fillColor("#555");
  doc.text("Monthly salary statement", 50, 108);
  doc.text(`Payslip No: ${payslip.payslipNumber}`, 50, 128);
  doc.text(`Employee ID: ${payslip.employeeId}`, 50, 143);
  doc.text(`Status: ${payroll.status}`, 50, 158);
  doc.text(`Generated on: ${new Date(payslip.generatedAt).toISOString().slice(0, 10)}`, 50, 173);

  // Net Pay
  doc.fillColor("#555").text("Net Pay", 50, 210);
  doc.font("Helvetica-Bold").fontSize(28).fillColor("#000")
    .text(money(payroll.netSalary), 50, 225);

 
  doc.font("Helvetica-Bold").fontSize(12).fillColor("#000");
  doc.text("Earnings", 50, 285);
  doc.text("Deductions", 315, 285);

  row(doc, "Basic Salary", money(payroll.basicSalary), 50, 310, 230);
  row(doc, "Allowances", money(payroll.allowances), 50, 330, 230);
  row(doc, "Bonus", money(payroll.bonus), 50, 350, 230);

  row(doc, "EPF", money(payroll.epf), 315, 310, 230);
  row(doc, "Tax", money(payroll.tax), 315, 330, 230);
  row(doc, "Other", money(payroll.otherDeductions), 315, 350, 230);

  doc.moveTo(50, 378).lineTo(280, 378).stroke("#999");
  doc.moveTo(315, 378).lineTo(545, 378).stroke("#999");

  row(doc, "Gross Earnings", money(payroll.grossSalary), 50, 388, 230, true);
  row(doc, "Total Deductions", money(payroll.totalDeductions), 315, 388, 230, true);


  doc.font("Helvetica").fontSize(9).fillColor("#555").text(
    `Gross Earnings ${money(payroll.grossSalary)} - Total Deductions ${money(payroll.totalDeductions)} = Net Pay ${money(payroll.netSalary)}`,
    50, 430
  );

  doc.end();
};

module.exports = { buildPayslipPdf };