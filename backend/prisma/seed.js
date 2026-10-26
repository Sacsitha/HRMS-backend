const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const roles = [
    { roleName: "System Admin", description: "Manages accounts and permissions" },
    { roleName: "HR Manager", description: "Manages HR operations" },
    { roleName: "HR Officer", description: "Maintains employee records" },
    { roleName: "Department Manager", description: "Reviews department requests" },
    { roleName: "Recruiter", description: "Manages recruitment" },
    { roleName: "Employee", description: "Employee self-service" }
];

async function seedRoles() {
    for (const role of roles) {
        const existingRole = await prisma.role.findFirst({
            where: { roleName: role.roleName }
        });

        if (!existingRole) {
            await prisma.role.create({ data: role });
        }
    }
}

seedRoles()
    .catch((error) => {
        console.error("Unable to seed roles:", error.message);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());