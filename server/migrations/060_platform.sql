-- 060 enquiries / notifications / admin (platform module).
-- NFR-022: the audit log is append-only. The application has no update or delete path; these triggers enforce it.
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE INDEX IF NOT EXISTS idx_enquiries_created_by ON enquiries(created_by);
CREATE INDEX IF NOT EXISTS idx_enquiries_assignee ON enquiries(assignee_id);
CREATE INDEX IF NOT EXISTS idx_enquiry_reads_user ON enquiry_reads(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
