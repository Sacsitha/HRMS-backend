export const initialDepartments = [
  {
    id: 1,
    name: "Engineering",
    description: "Software development, quality assurance and infrastructure.",
    employees: 44,
  },
  {
    id: 2,
    name: "Product & Design",
    description: "Product strategy, user research and experience design.",
    employees: 20,
  },
  {
    id: 3,
    name: "Operations",
    description: "Business operations, facilities and customer delivery.",
    employees: 18,
  },
  {
    id: 4,
    name: "Sales & Marketing",
    description: "Revenue growth, brand and customer acquisition.",
    employees: 16,
  },
  {
    id: 5,
    name: "Finance",
    description: "Accounting, financial planning and compliance.",
    employees: 14,
  },
  {
    id: 6,
    name: "Human Resources",
    description: "People operations, talent acquisition and employee relations.",
    employees: 12,
  },
];

export const initialPositions = [
  {
    id: 1,
    name: "Software Engineer",
    departmentId: 1,
    description: "Build and maintain secure, reliable software.",
  },
  {
    id: 2,
    name: "QA Engineer",
    departmentId: 1,
    description: "Test releases and maintain product quality.",
  },
  {
    id: 3,
    name: "Product Designer",
    departmentId: 2,
    description: "Design accessible, user-centered experiences.",
  },
  {
    id: 4,
    name: "Operations Executive",
    departmentId: 3,
    description: "Coordinate daily business operations.",
  },
  {
    id: 5,
    name: "Sales Executive",
    departmentId: 4,
    description: "Manage leads and develop client relationships.",
  },
  {
    id: 6,
    name: "Accountant",
    departmentId: 5,
    description: "Maintain accounts and financial reporting.",
  },
  {
    id: 7,
    name: "HR Executive",
    departmentId: 6,
    description: "Support people operations and recruitment.",
  },
];

export const initialVacancies = [
  {
    id: 1,
    title: "Software Engineer",
    department: "Engineering",
    postedDate: "2026-10-01",
    applications: 12,
    status: "Open",
    applicants: [
      { name: "Alex Morgan", email: "alex.morgan@example.com", stage: "Review" },
      { name: "Sam Taylor", email: "sam.taylor@example.com", stage: "Interview" },
    ],
  },
  {
    id: 2,
    title: "UI/UX Designer",
    department: "Design",
    postedDate: "2026-10-15",
    applications: 25,
    status: "Open",
    applicants: [
      { name: "Jamie Chen", email: "jamie.chen@example.com", stage: "Review" },
      { name: "Riley Patel", email: "riley.patel@example.com", stage: "Interview" },
    ],
  },
  {
    id: 3,
    title: "HR Executive",
    department: "HR",
    postedDate: "2026-11-10",
    applications: 15,
    status: "Closed",
    applicants: [
      { name: "Morgan Lee", email: "morgan.lee@example.com", stage: "Review" },
    ],
  },
  {
    id: 4,
    title: "Accountant",
    department: "Finance",
    postedDate: "2026-04-11",
    applications: 42,
    status: "Open",
    applicants: [
      { name: "Casey Rivera", email: "casey.rivera@example.com", stage: "Review" },
      { name: "Jordan Kim", email: "jordan.kim@example.com", stage: "Interview" },
    ],
  },
  {
    id: 5,
    title: "QA Engineer",
    department: "Engineering",
    postedDate: "2026-09-23",
    applications: 22,
    status: "Open",
    applicants: [
      { name: "Taylor Brooks", email: "taylor.brooks@example.com", stage: "Review" },
      { name: "Avery Singh", email: "avery.singh@example.com", stage: "Interview" },
    ],
  },
];
