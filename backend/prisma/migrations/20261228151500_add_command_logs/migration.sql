-- CreateEnum
CREATE TYPE "CommandEngine" AS ENUM ('GEMINI', 'LOCAL_FALLBACK');

-- CreateEnum
CREATE TYPE "CommandStatus" AS ENUM ('EXECUTED', 'PENDING_CONFIRMATION', 'NEEDS_CLARIFICATION', 'CANCELLED', 'REJECTED', 'FAILED');

-- CreateTable
CREATE TABLE "command_logs" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "user_role" TEXT NOT NULL,
    "prompt_text" TEXT NOT NULL,
    "engine" "CommandEngine" NOT NULL,
    "intent" TEXT,
    "tool_name" TEXT,
    "extracted_args" JSONB,
    "pending_payload" JSONB,
    "result_summary" TEXT,
    "status" "CommandStatus" NOT NULL DEFAULT 'EXECUTED',
    "error_code" TEXT,
    "latency_ms" INTEGER,
    "expires_at" TIMESTAMP(3),
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "command_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "command_logs_user_id_created_at_idx" ON "command_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "command_logs_status_created_at_idx" ON "command_logs"("status", "created_at");

-- CreateIndex
CREATE INDEX "command_logs_tool_name_idx" ON "command_logs"("tool_name");

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

