const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEmployeeData } = require("../src/controllers/employeeProfileController");

const employeeInput = {
    fullName: "Alex Employee",
    email: "alex@example.com",
    phone: "0771234567",
    dateOfBirth: "1990-04-15",
    gender: "Prefer not to say",
    nationalId: "199004151234",
    nationality: "Sri Lankan",
    maritalStatus: "Single",
    personalEmail: null,
    residentialAddress: "1 Main Street",
    city: "Colombo",
    country: "Sri Lanka",
    postalCode: "00100",
    alternativePhone: null,
    departmentId: 2,
    positionId: 3,
    startDate: "2025-01-01",
    employmentType: "Permanent",
    managerName: "Jordan Lee",
    workLocation: null,
    companyName: "Example Ltd",
    emergencyContact: {
        fullName: "Jamie Employee",
        relationship: "Sibling",
        phone: "0779876543",
        email: null,
        address: "2 Main Street",
        city: "Colombo",
        alternativePhone: null
    }
};

test("validates and normalizes the employee creation API payload", () => {
    const result = validateEmployeeData(employeeInput);

    assert.equal(result.error, undefined);
    assert.equal(result.value.profile.phone, "+94771234567");
    assert.equal(result.value.emergencyContact.phone, "+94779876543");
    assert.equal(result.value.employment.positionId, 3);
});

test("rejects client-supplied role and unsupported national ID formats", () => {
    assert.match(validateEmployeeData({ ...employeeInput, role: "HR Manager" }).error, /Unsupported fields: role/);
    assert.match(validateEmployeeData({ ...employeeInput, nationalId: "invalid" }).error, /nationalId/);
});
