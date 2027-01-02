function createAttendanceModel(client) {
    return {
        createCheckIn(employeeId, date, checkIn) {
            return client.attendance.create({
                data: { employeeId, date, checkIn, status: "PRESENT" }
            });
        },
        findForEmployeeDate(employeeId, date) {
            return client.attendance.findUnique({
                where: { employeeId_date: { employeeId, date } }
            });
        },
        completeCheckOut(id, checkOut, hoursWorked) {
            // The conditional update prevents concurrent requests from recording two check-outs.
            return client.attendance.updateMany({
                where: { id, checkOut: null },
                data: { checkOut, hoursWorked }
            });
        },
        findById(id) {
            return client.attendance.findUnique({ where: { id } });
        },
        listBetween({ employeeId, employeeIds, start, end }) {
            // The caller supplies UTC day boundaries; reports retain a stable employee/date ordering.
            const where = {
                date: { gte: start, lte: end }
            };
            if (employeeId !== undefined) where.employeeId = employeeId;
            if (employeeIds !== undefined) where.employeeId = { in: employeeIds };
            return client.attendance.findMany({
                where,
                orderBy: employeeIds === undefined
                    ? { date: "desc" }
                    : [{ employeeId: "asc" }, { date: "desc" }]
            });
        }
    };
}

module.exports = createAttendanceModel;
