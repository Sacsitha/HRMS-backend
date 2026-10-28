CREATE TABLE "employee_profile_audits" (
    "audit_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "actor_user_id" INTEGER NOT NULL,
    "changed_fields" JSONB NOT NULL,
    "old_values" JSONB NOT NULL,
    "new_values" JSONB NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_profile_audits_pkey" PRIMARY KEY ("audit_id")
);

CREATE INDEX "employee_profile_audits_employee_id_created_at_idx"
    ON "employee_profile_audits"("employee_id", "created_at");
CREATE INDEX "employee_profile_audits_actor_user_id_created_at_idx"
    ON "employee_profile_audits"("actor_user_id", "created_at");

ALTER TABLE "employee_profile_audits"
    ADD CONSTRAINT "employee_profile_audits_employee_id_fkey"
    FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_profile_audits"
    ADD CONSTRAINT "employee_profile_audits_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("user_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
