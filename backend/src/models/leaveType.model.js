function createLeaveTypeModel(client) {
    return {
        findById(leaveTypeId) {
            return client.leaveType.findUnique({ where: { leaveTypeId } });
        },
        listActive() {
            return client.leaveType.findMany({
                where: { isActive: true },
                orderBy: { leaveTypeId: "asc" }
            });
        },
        create(data) {
            return client.leaveType.create({ data });
        },
        updateById(leaveTypeId, data) {
            return client.leaveType.update({ where: { leaveTypeId }, data });
        },
        deactivateById(leaveTypeId) {
            // Preserve historical leave-request references instead of deleting the type.
            return client.leaveType.update({
                where: { leaveTypeId },
                data: { isActive: false }
            });
        }
    };
}

module.exports = createLeaveTypeModel;
