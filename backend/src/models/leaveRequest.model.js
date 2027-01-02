function createLeaveRequestModel(client) {
    return {
        findOverlapping(employeeId, startDate, endDate) {
            // Date bounds are inclusive; rejected requests do not reserve leave dates.
            return client.leaveRequest.findFirst({
                where: {
                    employeeId,
                    status: { not: "REJECTED" },
                    startDate: { lte: endDate },
                    endDate: { gte: startDate }
                }
            });
        },
        createPending(data) {
            return client.leaveRequest.create({
                data: { ...data, status: "PENDING" },
                include: { leaveType: true }
            });
        },
        findById(id, options = {}) {
            return client.leaveRequest.findUnique({ ...options, where: { id } });
        },
        listForEmployee(employeeId) {
            return client.leaveRequest.findMany({
                where: { employeeId },
                include: { leaveType: true },
                orderBy: { createdAt: "desc" }
            });
        },
        listApprovedForEmployee(employeeId) {
            return client.leaveRequest.findMany({
                where: { employeeId, status: "APPROVED" },
                select: { leaveTypeId: true, startDate: true, endDate: true }
            });
        },
        cancelPending(id, employeeId) {
            return client.leaveRequest.deleteMany({
                where: { id, employeeId, status: "PENDING" }
            });
        },
        listForManagedEmployees(employeeIds, status, order) {
            const where = { employeeId: { in: employeeIds } };
            if (status) where.status = status;
            return client.leaveRequest.findMany({
                where,
                include: { leaveType: true },
                orderBy: { createdAt: order }
            });
        },
        reviewPending(id, employeeId, data) {
            // Guard the transition at write time in case another reviewer changed the request concurrently.
            return client.leaveRequest.updateMany({
                where: { id, status: "PENDING", employeeId },
                data
            });
        }
    };
}

module.exports = createLeaveRequestModel;
