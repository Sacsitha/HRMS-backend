require("dotenv").config();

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

const trainingCourses = [
    {
        title: "Advanced Excel & Reporting",
        description: "Create insightful reports using pivot tables, lookups, and charts.",
        category: "Digital skills",
        trainer: "Mr. Perera",
        durationDays: 2,
        level: "Intermediate"
    },
    {
        title: "Leadership Foundations",
        description: "Develop the skills to support, motivate, and guide a team.",
        category: "Leadership",
        trainer: "Ms. Fernando",
        durationDays: 3,
        level: "Intermediate"
    },
    {
        title: "Fire Safety & Evacuation",
        description: "Understand fire prevention and your role in an emergency evacuation.",
        category: "Health & safety",
        trainer: "Mr. Silva",
        durationDays: 1,
        level: "All levels"
    },
    {
        title: "Giving and Receiving Feedback",
        description: "Have constructive conversations that help people do their best work.",
        category: "Professional skills",
        trainer: "Ms. Perera",
        durationDays: 1,
        level: "All levels"
    },
    {
        title: "Inclusive Workplace",
        description: "Build awareness and contribute to a welcoming workplace for everyone.",
        category: "Workplace culture",
        trainer: "Mr. Jayasuriya",
        durationDays: 2,
        level: "All levels"
    },
    {
        title: "Presentation Skills",
        description: "Structure and deliver engaging presentations with confidence.",
        category: "Professional skills",
        trainer: "Ms. Silva",
        durationDays: 2,
        level: "Beginner"
    },
    {
        title: "Data Protection in Practice",
        description: "Apply privacy principles to day-to-day work and data handling.",
        category: "Compliance",
        trainer: "Mr. Fernando",
        durationDays: 1,
        level: "All levels"
    },
    {
        title: "Wellbeing at Work",
        description: "Explore practical ways to support wellbeing and manage work stress.",
        category: "Health & wellbeing",
        trainer: "Ms. Perera",
        durationDays: 1,
        level: "All levels"
    }
];

async function seedRoles() {
    for (const role of roles) {
        await prisma.role.upsert({
            where: { roleName: role.roleName },
            create: role,
            update: { description: role.description }
        });
    }
}

async function seedTrainingCourses() {
    for (const course of trainingCourses) {
        await prisma.trainingCourse.upsert({
            where: { title: course.title },
            create: course,
            update: {}
        });
    }
}

Promise.all([seedRoles(), seedTrainingCourses()])
    .catch((error) => {
        console.error("Unable to seed HRMS reference data:", error.message);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());