ALTER TABLE "job_vacancies"
    ADD COLUMN "number_of_vacancies" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "environment_type" VARCHAR(30),
    ADD COLUMN "work_mode" VARCHAR(30),
    ADD COLUMN "location" VARCHAR(150),
    ADD COLUMN "experience" VARCHAR(150),
    ADD COLUMN "salary_range" VARCHAR(100),
    ADD COLUMN "application_deadline" DATE,
    ADD COLUMN "hiring_manager" VARCHAR(150);
