CREATE UNIQUE INDEX "roles_role_name_key" ON "roles"("role_name");

CREATE INDEX "job_vacancies_department_id_idx" ON "job_vacancies"("department_id");
CREATE INDEX "job_vacancies_position_id_idx" ON "job_vacancies"("position_id");
CREATE INDEX "candidates_email_idx" ON "candidates"("email");
CREATE INDEX "job_applications_candidate_id_idx" ON "job_applications"("candidate_id");
CREATE INDEX "job_applications_vacancy_id_idx" ON "job_applications"("vacancy_id");
CREATE INDEX "interviews_application_id_idx" ON "interviews"("application_id");
CREATE INDEX "interviews_interviewer_employee_id_idx" ON "interviews"("interviewer_employee_id");
CREATE INDEX "resume_screenings_application_id_idx" ON "resume_screenings"("application_id");
CREATE INDEX "screening_reviews_screening_id_idx" ON "screening_reviews"("screening_id");
CREATE INDEX "screening_reviews_reviewer_employee_id_idx" ON "screening_reviews"("reviewer_employee_id");
CREATE INDEX "chat_conversations_user_id_idx" ON "chat_conversations"("user_id");
CREATE INDEX "chat_messages_conversation_id_idx" ON "chat_messages"("conversation_id");
CREATE INDEX "chat_message_policy_refs_policy_id_idx" ON "chat_message_policy_refs"("policy_id");
