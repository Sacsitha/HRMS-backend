const prisma = require("../config/prisma");

const parsePositiveInteger = (value) => {
    if (typeof value === "number") {
        return Number.isSafeInteger(value) && value > 0 ? value : null;
    }

    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const parsedValue = Number(value);
    return Number.isSafeInteger(parsedValue) ? parsedValue : null;
};

const parseUserListPagination = (query) => {
    const unknownFilter = Object.keys(query).find(
        (key) => !["page", "pageSize"].includes(key)
    );
    if (unknownFilter) {
        return { error: `Unsupported filter: ${unknownFilter}` };
    }

    const page = query.page === undefined ? 1 : parsePositiveInteger(query.page);
    const pageSize = query.pageSize === undefined
        ? 50
        : parsePositiveInteger(query.pageSize);
    if (
        !page
        || !pageSize
        || pageSize > 100
        || !Number.isSafeInteger((page - 1) * pageSize)
    ) {
        return { error: "page must be positive and pageSize must be between 1 and 100" };
    }

    return {
        pagination: {
            page,
            pageSize,
            skip: (page - 1) * pageSize
        }
    };
};

const getActorUserId = (req) => {
    if (req.auth && req.auth.userId !== undefined) {
        return parsePositiveInteger(req.auth.userId);
    }

    const authenticatedUser = req.user || {};
    const userId = authenticatedUser.userId === undefined
        ? authenticatedUser.id === undefined
            ? authenticatedUser.sub
            : authenticatedUser.id
        : authenticatedUser.userId;

    return parsePositiveInteger(userId);
};

const createRequestError = (status, code, message) => {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
};

const sendControllerError = (res, error, operation) => {
    if (error.status) {
        return res.status(error.status).json({
            success: false,
            message: error.message,
            error: {
                code: error.code
            }
        });
    }

    if (error.code === "P2002") {
        return res.status(409).json({
            success: false,
            message: "This role is already assigned to the user",
            error: {
                code: "ROLE_ALREADY_ASSIGNED"
            }
        });
    }

    if (error.code === "P2034") {
        return res.status(409).json({
            success: false,
            message: "The role assignment changed concurrently; retry the request",
            error: {
                code: "ROLE_CHANGE_CONFLICT"
            }
        });
    }

    console.error(`${operation} error:`, error);
    return res.status(500).json({
        success: false,
        message: `Failed to ${operation.toLowerCase()}`,
        error: {
            code: "INTERNAL_SERVER_ERROR"
        }
    });
};

const ensureAnotherSystemAdminRemains = async (transaction, roleId) => {
    const assignedAdmins = await transaction.userRole.count({
        where: { roleId }
    });

    if (assignedAdmins <= 1) {
        throw createRequestError(
            409,
            "LAST_SYSTEM_ADMIN",
            "The last assigned System Admin role cannot be removed"
        );
    }
};

// Get all available roles
const getAllRoles = async (req, res) => {
    try {
        const roles = await prisma.role.findMany({
            select: {
                roleId: true,
                roleName: true,
                description: true
            },
            orderBy: {
                roleId: "asc"
            }
        });

        return res.status(200).json({
            success: true,
            message: "Roles retrieved successfully",
            data: roles
        });
    } catch (error) {
        console.error("Get roles error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to retrieve roles",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

const getUsersWithRoles = async (req, res) => {
    const parsed = parseUserListPagination(req.query);
    if (parsed.error) {
        return res.status(400).json({
            success: false,
            message: "Invalid user listing filters",
            error: {
                code: "INVALID_FILTERS",
                details: parsed.error
            }
        });
    }

    try {
        const [users, total] = await Promise.all([
            prisma.user.findMany({
                select: {
                    userId: true,
                    email: true,
                    userRoles: {
                        select: {
                            role: {
                                select: {
                                    roleId: true,
                                    roleName: true,
                                    description: true
                                }
                            }
                        }
                    }
                },
                orderBy: { userId: "asc" },
                skip: parsed.pagination.skip,
                take: parsed.pagination.pageSize
            }),
            prisma.user.count()
        ]);

        return res.status(200).json({
            success: true,
            message: "Users and roles retrieved successfully",
            data: {
                total,
                users: users.map(({ userId, email, userRoles }) => ({
                    userId,
                    email,
                    roles: userRoles.map(({ role }) => role)
                })),
                pagination: {
                    page: parsed.pagination.page,
                    pageSize: parsed.pagination.pageSize,
                    totalPages: Math.ceil(total / parsed.pagination.pageSize)
                }
            }
        });
    } catch (error) {
        console.error("Get users with roles error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve users and roles",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

// Assign a role to a user
const assignUserRole = async (req, res) => {
    try {
        const userId = parsePositiveInteger(req.params.userId);
        const roleId = parsePositiveInteger(req.body && req.body.roleId);
        const actorUserId = getActorUserId(req);

        if (!userId || !roleId) {
            return res.status(400).json({
                success: false,
                message: "Valid userId and roleId are required",
                error: {
                    code: "INVALID_INPUT"
                }
            });
        }

        if (!actorUserId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user ID is required for audit logging",
                error: {
                    code: "INVALID_AUTHENTICATED_USER"
                }
            });
        }

        const userRole = await prisma.$transaction(async (transaction) => {
            const user = await transaction.user.findUnique({
                where: { userId },
                select: { userId: true }
            });
            if (!user) {
                throw createRequestError(404, "USER_NOT_FOUND", "User not found");
            }

            const role = await transaction.role.findUnique({
                where: { roleId },
                select: { roleId: true, roleName: true }
            });
            if (!role) {
                throw createRequestError(404, "ROLE_NOT_FOUND", "Role not found");
            }

            if (userId === actorUserId && role.roleName === "System Admin") {
                throw createRequestError(
                    403,
                    "SELF_PRIVILEGE_ESCALATION",
                    "Users cannot grant themselves the System Admin role"
                );
            }

            const existingAssignment = await transaction.userRole.findUnique({
                where: {
                    userId_roleId: {
                        userId,
                        roleId
                    }
                }
            });
            if (existingAssignment) {
                throw createRequestError(
                    409,
                    "ROLE_ALREADY_ASSIGNED",
                    "This role is already assigned to the user"
                );
            }

            const assignment = await transaction.userRole.create({
                data: {
                    userId,
                    roleId
                }
            });

            await transaction.roleChangeAudit.create({
                data: {
                    actorUserId,
                    targetUserId: userId,
                    action: "ASSIGN",
                    oldRoleId: null,
                    oldRoleName: null,
                    newRoleId: roleId,
                    newRoleName: role.roleName
                }
            });

            return assignment;
        }, { isolationLevel: "Serializable" });

        return res.status(201).json({
            success: true,
            message: "Role assigned successfully",
            data: userRole
        });
    } catch (error) {
        return sendControllerError(res, error, "Assign role");
    }
};

// Replace one assigned role without changing the user's other roles.
const updateUserRole = async (req, res) => {
    try {
        const userId = parsePositiveInteger(req.params.userId);
        const oldRoleId = parsePositiveInteger(req.params.roleId);
        const newRoleId = parsePositiveInteger(req.body && req.body.newRoleId);
        const actorUserId = getActorUserId(req);

        if (!userId || !oldRoleId || !newRoleId) {
            return res.status(400).json({
                success: false,
                message: "Valid userId, roleId, and newRoleId are required",
                error: {
                    code: "INVALID_INPUT"
                }
            });
        }

        if (oldRoleId === newRoleId) {
            return res.status(400).json({
                success: false,
                message: "The new role must be different from the current role",
                error: {
                    code: "UNCHANGED_ROLE"
                }
            });
        }

        if (!actorUserId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user ID is required for audit logging",
                error: {
                    code: "INVALID_AUTHENTICATED_USER"
                }
            });
        }

        const userRole = await prisma.$transaction(async (transaction) => {
            const user = await transaction.user.findUnique({
                where: { userId },
                select: { userId: true }
            });
            if (!user) {
                throw createRequestError(404, "USER_NOT_FOUND", "User not found");
            }

            const [oldRole, newRole] = await Promise.all([
                transaction.role.findUnique({
                    where: { roleId: oldRoleId },
                    select: { roleId: true, roleName: true }
                }),
                transaction.role.findUnique({
                    where: { roleId: newRoleId },
                    select: { roleId: true, roleName: true }
                })
            ]);
            if (!oldRole || !newRole) {
                throw createRequestError(404, "ROLE_NOT_FOUND", "Role not found");
            }

            if (userId === actorUserId && newRole.roleName === "System Admin") {
                throw createRequestError(
                    403,
                    "SELF_PRIVILEGE_ESCALATION",
                    "Users cannot grant themselves the System Admin role"
                );
            }

            const existingAssignment = await transaction.userRole.findUnique({
                where: {
                    userId_roleId: {
                        userId,
                        roleId: oldRoleId
                    }
                }
            });
            if (!existingAssignment) {
                throw createRequestError(
                    404,
                    "USER_ROLE_NOT_FOUND",
                    "User role not found"
                );
            }

            if (oldRole.roleName === "System Admin") {
                await ensureAnotherSystemAdminRemains(transaction, oldRoleId);
            }

            const duplicateAssignment = await transaction.userRole.findUnique({
                where: {
                    userId_roleId: {
                        userId,
                        roleId: newRoleId
                    }
                }
            });
            if (duplicateAssignment) {
                throw createRequestError(
                    409,
                    "ROLE_ALREADY_ASSIGNED",
                    "The new role is already assigned to the user"
                );
            }

            await transaction.userRole.delete({
                where: {
                    userId_roleId: {
                        userId,
                        roleId: oldRoleId
                    }
                }
            });

            const assignment = await transaction.userRole.create({
                data: {
                    userId,
                    roleId: newRoleId
                }
            });

            await transaction.roleChangeAudit.create({
                data: {
                    actorUserId,
                    targetUserId: userId,
                    action: "UPDATE",
                    oldRoleId,
                    oldRoleName: oldRole.roleName,
                    newRoleId,
                    newRoleName: newRole.roleName
                }
            });

            return assignment;
        }, { isolationLevel: "Serializable" });

        return res.status(200).json({
            success: true,
            message: "Role updated successfully",
            data: userRole
        });
    } catch (error) {
        return sendControllerError(res, error, "Update role");
    }
};

// Get roles assigned to a user
const getUserRoles = async (req, res) => {
    try {
        const userId = parsePositiveInteger(req.params.userId);
        const actorUserId = getActorUserId(req);

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "Valid userId is required",
                error: {
                    code: "INVALID_INPUT"
                }
            });
        }

        if (!actorUserId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user ID is required",
                error: {
                    code: "INVALID_AUTHENTICATED_USER"
                }
            });
        }

        if (userId !== actorUserId) {
            const isSystemAdmin = await prisma.userRole.findFirst({
                where: {
                    userId: actorUserId,
                    role: { roleName: { in: ["System Admin"] } }
                },
                select: { userId: true }
            });

            if (!isSystemAdmin) {
                return res.status(403).json({
                    success: false,
                    message: "You are not authorized to view this user's roles",
                    error: {
                        code: "FORBIDDEN"
                    }
                });
            }
        }

        const user = await prisma.user.findUnique({
            where: { userId },
            select: { userId: true }
        });
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
                error: {
                    code: "USER_NOT_FOUND"
                }
            });
        }

        const userRoles = await prisma.userRole.findMany({
            where: { userId },
            select: {
                userId: true,
                roleId: true,
                assignedAt: true,
                role: {
                    select: {
                        roleId: true,
                        roleName: true,
                        description: true
                    }
                }
            }
        });

        return res.status(200).json({
            success: true,
            message: "User roles retrieved successfully",
            data: userRoles
        });
    } catch (error) {
        console.error("Get user roles error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve user roles",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

// Remove a role from a user
const removeUserRole = async (req, res) => {
    try {
        const userId = parsePositiveInteger(req.params.userId);
        const roleId = parsePositiveInteger(req.params.roleId);
        const actorUserId = getActorUserId(req);

        if (!userId || !roleId) {
            return res.status(400).json({
                success: false,
                message: "Valid userId and roleId are required",
                error: {
                    code: "INVALID_INPUT"
                }
            });
        }

        if (!actorUserId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user ID is required for audit logging",
                error: {
                    code: "INVALID_AUTHENTICATED_USER"
                }
            });
        }

        await prisma.$transaction(async (transaction) => {
            const user = await transaction.user.findUnique({
                where: { userId },
                select: { userId: true }
            });
            if (!user) {
                throw createRequestError(404, "USER_NOT_FOUND", "User not found");
            }

            const userRole = await transaction.userRole.findUnique({
                where: {
                    userId_roleId: {
                        userId,
                        roleId
                    }
                },
                include: {
                    role: true
                }
            });
            if (!userRole) {
                throw createRequestError(
                    404,
                    "USER_ROLE_NOT_FOUND",
                    "User role not found"
                );
            }

            if (userRole.role.roleName === "System Admin") {
                await ensureAnotherSystemAdminRemains(transaction, roleId);
            }

            await transaction.roleChangeAudit.create({
                data: {
                    actorUserId,
                    targetUserId: userId,
                    action: "REMOVE",
                    oldRoleId: roleId,
                    oldRoleName: userRole.role.roleName,
                    newRoleId: null,
                    newRoleName: null
                }
            });

            await transaction.userRole.delete({
                where: {
                    userId_roleId: {
                        userId,
                        roleId
                    }
                }
            });
        }, { isolationLevel: "Serializable" });

        return res.status(200).json({
            success: true,
            message: "Role removed successfully"
        });
    } catch (error) {
        return sendControllerError(res, error, "Remove role");
    }
};

module.exports = {
    getAllRoles,
    getUsersWithRoles,
    assignUserRole,
    updateUserRole,
    getUserRoles,
    removeUserRole
};
