function getManagedEmployeeWhere(managerName) {
    return {
        employmentRecords: {
            some: {
                endDate: null,
                managerName: { equals: managerName, mode: "insensitive" }
            }
        }
    };
}

function isManagerNameMatch(managerName, assignedManagerName) {
    // Manager assignments are stored as names in employment history, so compare normalized text.
    return typeof managerName === "string"
        && typeof assignedManagerName === "string"
        && managerName.trim().toLowerCase() === assignedManagerName.trim().toLowerCase();
}

module.exports = { getManagedEmployeeWhere, isManagerNameMatch };
