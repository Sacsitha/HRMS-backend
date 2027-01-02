function createEmployeeModel(client) {
    return {
        // Keep the unique key authoritative while allowing callers to select related data.
        findByEmployeeId(employeeId, options = {}) {
            return client.employee.findUnique({
                ...options,
                where: { employeeId }
            });
        },
        // Email is unique in the employee model and is used during account reconciliation.
        findByEmail(email, options = {}) {
            return client.employee.findUnique({
                ...options,
                where: { email }
            });
        }
    };
}

module.exports = createEmployeeModel;
