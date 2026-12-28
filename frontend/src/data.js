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

export const initialEmployees = [
  {
    id: "EMP-001",
    fullName: "Nimal Perera",
    email: "nimal.perera@hrms.lk",
    departmentId: 1,
    jobTitle: "Software Engineer",
    joined: "2023-02-12",
    status: "Active",
    phone: "+94 77 123 4567",
  },
  {
    id: "EMP-012",
    fullName: "Kamal Sharma",
    email: "kamal.sharma@hrms.lk",
    departmentId: 2,
    jobTitle: "Assistant Designer",
    joined: "2023-03-18",
    status: "Active",
    phone: "+94 71 234 5678",
  },
  {
    id: "EMP-021",
    fullName: "Vimal Perera",
    email: "vimal.perera@hrms.lk",
    departmentId: 5,
    jobTitle: "Accountant",
    joined: "2023-04-02",
    status: "Active",
    phone: "+94 76 345 6789",
  },
  {
    id: "EMP-031",
    fullName: "Nimal Kulavan",
    email: "nimal.kulavan@hrms.lk",
    departmentId: 5,
    jobTitle: "Accountant",
    joined: "2023-05-09",
    status: "Active",
    phone: "+94 75 456 7890",
  },
];
