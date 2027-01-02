ALTER TABLE "employees"
    ADD COLUMN "full_name" VARCHAR(150),
    ADD COLUMN "email" VARCHAR(150),
    ADD COLUMN "phone" VARCHAR(20),
    ADD COLUMN "user_id" INTEGER;

ALTER TABLE "users"
    ADD COLUMN "email" VARCHAR(150),
    ADD COLUMN "password_hash" TEXT;

CREATE UNIQUE INDEX "employees_email_key" ON "employees"("email");
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

ALTER TABLE "employees"
    ADD CONSTRAINT "employees_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
    ON DELETE SET NULL ON UPDATE CASCADE;
