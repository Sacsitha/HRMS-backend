require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../src/utils/password");

const prisma = new PrismaClient();

async function seedTestUser() {
    const email = process.env.HRMS_TEST_EMAIL?.trim().toLowerCase();
    const password = process.env.HRMS_TEST_PASSWORD;
    const phone = process.env.HRMS_TEST_PHONE?.trim();

    if (
        !email
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || typeof password !== "string"
        || password.length < 8
        || password.length > 128
        || !phone
        || !/^\+[1-9]\d{7,14}$/.test(phone)
    ) {
        throw new Error(
            "Set HRMS_TEST_EMAIL, an 8-128 character HRMS_TEST_PASSWORD, and an E.164 HRMS_TEST_PHONE in backend/.env."
        );
    }

    const role = await prisma.role.findUnique({ where: { roleName: "HR Manager" } });
    if (!role) {
        throw new Error("HR Manager role is missing. Run `npm run db:seed` first.");
    }

    const existingUser = await prisma.user.findUnique({
        where: { email },
        select: { userId: true }
    });
    const existingEmployee = await prisma.employee.findFirst({
        where: {
            OR: [
                { email },
                ...(existingUser ? [{ userId: existingUser.userId }] : [])
            ]
        },
        select: { employeeId: true, userId: true }
    });

    if (existingEmployee?.userId && existingEmployee.userId !== existingUser?.userId) {
        throw new Error("The test email or employee profile is already linked to another user.");
    }

    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async (transaction) => {
        const user = existingUser
            ? await transaction.user.update({
                where: { userId: existingUser.userId },
                data: { passwordHash, loginFailedAttempts: 0, loginLockedUntil: null }
            })
            : await transaction.user.create({ data: { email, passwordHash } });

        if (existingEmployee) {
            await transaction.employee.update({
                where: { employeeId: existingEmployee.employeeId },
                data: {
                    userId: user.userId,
                    fullName: "HRMS Test User",
                    email,
                    phone,
                    isActive: true
                }
            });
        } else {
            await transaction.employee.create({
                data: {
                    userId: user.userId,
                    fullName: "HRMS Test User",
                    email,
                    phone,
                    isActive: true
                }
            });
        }

        await transaction.userRole.upsert({
            where: { userId_roleId: { userId: user.userId, roleId: role.roleId } },
            create: { userId: user.userId, roleId: role.roleId },
            update: {}
        });
    });

    console.info(`Seeded HRMS local test account for ${email} with the HR Manager role.`);
}

seedTestUser()
    .catch((error) => {
        console.error("Unable to seed the HRMS test user:", error.message);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
