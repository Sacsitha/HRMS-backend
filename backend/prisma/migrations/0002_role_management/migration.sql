CREATE TABLE "user_roles" (
    "user_id" INTEGER NOT NULL,
    "role_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "role_id")
);

ALTER TABLE "user_roles"
ADD CONSTRAINT "user_roles_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_roles"
ADD CONSTRAINT "user_roles_role_id_fkey"
FOREIGN KEY ("role_id") REFERENCES "roles"("role_id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TYPE "RoleChangeAction" AS ENUM ('ASSIGN', 'UPDATE', 'REMOVE');

CREATE TABLE "role_change_audits" (
    "audit_id" SERIAL NOT NULL,
    "actor_user_id" INTEGER NOT NULL,
    "target_user_id" INTEGER NOT NULL,
    "action" "RoleChangeAction" NOT NULL,
    "old_role_id" INTEGER,
    "old_role_name" VARCHAR(100),
    "new_role_id" INTEGER,
    "new_role_name" VARCHAR(100),
    "changed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_change_audits_pkey" PRIMARY KEY ("audit_id")
);

CREATE INDEX "role_change_audits_target_user_id_changed_at_idx"
ON "role_change_audits"("target_user_id", "changed_at");

CREATE INDEX "role_change_audits_actor_user_id_changed_at_idx"
ON "role_change_audits"("actor_user_id", "changed_at");
