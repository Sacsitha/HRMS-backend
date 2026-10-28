const prisma = require("../config/prisma");
const { hashPassword } = require("../utils/password");

function validateRegistration(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Request body must be a JSON object." };
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body.password;
    const phone = body.phone === undefined || body.phone === null
        ? null
        : typeof body.phone === "string" ? body.phone.trim() : undefined;

    if (!fullName || fullName.length > 150) {
        return { error: "fullName is required and must be 150 characters or fewer." };
    }

    if (
        !email
        || email.length > 150
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return { error: "A valid email address of 150 characters or fewer is required." };
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return { error: "password is required and must be between 8 and 128 characters." };
    }

    if (phone === undefined || (phone !== null && phone.length > 20)) {
        return { error: "phone must be a string of 20 characters or fewer." };
    }

    return { value: { fullName, email, password, phone } };
}

async function registerEmployee(req, res) {
    const validation = validateRegistration(req.body);

    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    const { fullName, email, password, phone } = validation.value;

    try {
        const [existingUser, existingEmployee] = await Promise.all([
            prisma.user.findUnique({ where: { email } }),
            prisma.employee.findUnique({ where: { email } })
        ]);

        if (existingUser || existingEmployee) {
            return res.status(409).json({ error: "An employee account with this email already exists." });
        }

        const passwordHash = await hashPassword(password);
        const employee = await prisma.employee.create({
            data: {
                fullName,
                email,
                phone,
                user: {
                    create: { email, passwordHash }
                }
            },
            select: {
                employeeId: true,
                fullName: true,
                email: true,
                phone: true,
                user: {
                    select: {
                        userId: true,
                        email: true
                    }
                }
            }
        });

        return res.status(201).json({
            message: "Employee registered successfully.",
            employee: {
                employeeId: employee.employeeId,
                fullName: employee.fullName,
                email: employee.email,
                phone: employee.phone
            },
            account: employee.user
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "An employee account with this email already exists." });
        }

        console.error(
            "Unable to register employee:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to register employee." });
    }
}

async function getOwnProfile(req, res) {
    try {
        const employee = await prisma.employee.findUnique({
            where: { userId: req.auth.userId },
            select: {
                employeeId: true,
                fullName: true,
                email: true,
                phone: true
            }
        });

        if (!employee) {
            return res.status(404).json({ error: "Employee profile not found." });
        }

        return res.status(200).json({ employee });
    } catch (error) {
        console.error(
            "Unable to retrieve employee profile:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to retrieve employee profile." });
    }
}

module.exports = { getOwnProfile, registerEmployee, validateRegistration };
