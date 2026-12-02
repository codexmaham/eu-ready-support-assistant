-- Slice 4: ask history (redacted only), erasure requests, append-only audit log,
-- per-workspace ingest redaction, and document uploader lineage for erasure.

-- CreateEnum
CREATE TYPE "erasure_status" AS ENUM ('REQUESTED', 'RUNNING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "uploaded_by_id" UUID;

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN     "redact_documents_on_ingest" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ask_history" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "redacted_question" TEXT NOT NULL,
    "redaction_count" INTEGER NOT NULL DEFAULT 0,
    "known" BOOLEAN NOT NULL,
    "cited_document_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ask_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "erasure_requests" (
    "id" UUID NOT NULL,
    "subject_user_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "reassign_to_user_id" UUID,
    "status" "erasure_status" NOT NULL DEFAULT 'REQUESTED',
    "receipt" JSONB,
    "error_message" TEXT,
    "receipt_token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "erasure_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_type" TEXT NOT NULL,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "workspace_id" UUID,
    "request_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ask_history_user_id_idx" ON "ask_history"("user_id");

-- CreateIndex
CREATE INDEX "ask_history_workspace_id_idx" ON "ask_history"("workspace_id");

-- CreateIndex
CREATE INDEX "ask_history_created_at_idx" ON "ask_history"("created_at");

-- CreateIndex
CREATE INDEX "erasure_requests_subject_user_id_idx" ON "erasure_requests"("subject_user_id");

-- CreateIndex
CREATE INDEX "erasure_requests_workspace_id_idx" ON "erasure_requests"("workspace_id");

-- CreateIndex
CREATE INDEX "audit_events_workspace_id_id_idx" ON "audit_events"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "audit_events_actor_user_id_idx" ON "audit_events"("actor_user_id");

-- CreateIndex
CREATE INDEX "documents_uploaded_by_id_idx" ON "documents"("uploaded_by_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ask_history" ADD CONSTRAINT "ask_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ask_history" ADD CONSTRAINT "ask_history_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only audit log. The app only inserts; this trigger rejects any
-- UPDATE, DELETE, or TRUNCATE, including from a psql session with the app role.
-- A superuser can still disable the trigger. That limit is documented in the README.
CREATE FUNCTION "audit_events_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only (% rejected)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_events_no_update_delete"
  BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION "audit_events_append_only"();

CREATE TRIGGER "audit_events_no_truncate"
  BEFORE TRUNCATE ON "audit_events"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_events_append_only"();
