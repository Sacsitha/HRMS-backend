-- User-role joins are created by migration 0002_role_management.
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");
