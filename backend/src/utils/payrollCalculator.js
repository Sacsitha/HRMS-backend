
const EPF_RATE = 0.08; 
const TAX_RATE = 0.02; 


const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const calculatePayroll = ({ basicSalary, allowances = 0, bonus = 0, otherDeductions = 0 }) => {
  const basic = Number(basicSalary);
  const allow = Number(allowances);
  const bon = Number(bonus);
  const other = Number(otherDeductions);

  const grossSalary = round2(basic + allow + bon);
  const epf = round2(basic * EPF_RATE);
  const tax = round2(grossSalary * TAX_RATE);
  const totalDeductions = round2(epf + tax + other);
  const netSalary = round2(grossSalary - totalDeductions);

  return {
    basicSalary: round2(basic),
    allowances: round2(allow),
    bonus: round2(bon),
    grossSalary,
    epf,
    tax,
    otherDeductions: round2(other),
    totalDeductions,
    netSalary,
  };
};

module.exports = { calculatePayroll, EPF_RATE, TAX_RATE };