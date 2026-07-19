CREATE TYPE "public"."batch_record_status" AS ENUM('queued', 'processing', 'located', 'partial', 'not_found', 'flagged', 'error');--> statement-breakpoint
CREATE TYPE "public"."batch_status" AS ENUM('queued', 'processing', 'complete', 'failed');--> statement-breakpoint
CREATE TYPE "public"."compliance_flag_type" AS ENUM('bankruptcy', 'deceased', 'attorney_rep', 'do_not_contact', 'minor');--> statement-breakpoint
CREATE TYPE "public"."contact_type" AS ENUM('address', 'phone', 'email');--> statement-breakpoint
CREATE TYPE "public"."phone_type" AS ENUM('mobile', 'landline', 'voip', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."provider_query_status" AS ENUM('hit', 'no_hit', 'error');--> statement-breakpoint
CREATE TYPE "public"."result_status" AS ENUM('located', 'partial', 'not_found');--> statement-breakpoint
CREATE TYPE "public"."skip_trace_status" AS ENUM('pending', 'in_progress', 'located', 'unresolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."source_tier" AS ENUM('internal', 'credit_bureau', 'ncoa_usps', 'utility_record', 'public_record', 'social_media', 'manual');--> statement-breakpoint
CREATE TYPE "public"."trace_phase" AS ENUM('internal_audit', 'api_waterfall', 'batch_enrichment', 'network_tracing', 'manual_investigation');--> statement-breakpoint
CREATE TYPE "public"."trace_type" AS ENUM('individual', 'batch', 'retrace');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('skip_trace_agent', 'senior_analyst', 'batch_manager', 'compliance_officer', 'bank_client', 'system_admin');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_client_id" uuid NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_number" varchar(100) NOT NULL,
	"balance" numeric(12, 2) NOT NULL,
	"open_date" date,
	"charge_off_date" date,
	"last_payment_date" date,
	"skip_trace_status" "skip_trace_status" DEFAULT 'pending' NOT NULL,
	"assigned_agent_id" uuid,
	"failed_call_attempts" integer DEFAULT 0 NOT NULL,
	"mail_returned" boolean DEFAULT false NOT NULL,
	"email_bounced" boolean DEFAULT false NOT NULL,
	"days_no_contact" integer DEFAULT 0 NOT NULL,
	"last_trace_date" timestamp,
	"next_retrace_due" timestamp,
	"priority" integer DEFAULT 5 NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"code" varchar(50) NOT NULL,
	"contact_name" varchar(255),
	"contact_email" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bank_clients_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "batch_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_client_id" uuid NOT NULL,
	"submitted_by" uuid NOT NULL,
	"file_name" varchar(255),
	"status" "batch_status" DEFAULT 'queued' NOT NULL,
	"total_records" integer DEFAULT 0 NOT NULL,
	"processed_records" integer DEFAULT 0 NOT NULL,
	"located_high" integer DEFAULT 0 NOT NULL,
	"located_med" integer DEFAULT 0 NOT NULL,
	"not_found" integer DEFAULT 0 NOT NULL,
	"compliance_flags_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "batch_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_job_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"input_full_name" varchar(255),
	"input_ssn_last4" varchar(4),
	"input_dob" varchar(20),
	"input_last_known_address" text,
	"input_account_number" varchar(100),
	"account_id" uuid,
	"status" "batch_record_status" DEFAULT 'queued' NOT NULL,
	"best_address" text,
	"best_phone" varchar(30),
	"best_email" varchar(255),
	"confidence_score" numeric(4, 2),
	"compliance_flag" varchar(60),
	"error_message" text,
	"processed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"flag_type" "compliance_flag_type" NOT NULL,
	"flag_date" date NOT NULL,
	"source" varchar(100),
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"contact_type" "contact_type" NOT NULL,
	"value" text NOT NULL,
	"phone_type" "phone_type",
	"confidence_score" numeric(4, 2) DEFAULT '0.00' NOT NULL,
	"source_tier" "source_tier",
	"source_provider" varchar(100),
	"first_seen" date,
	"last_seen" date,
	"is_current" boolean DEFAULT true NOT NULL,
	"tcpa_flagged" boolean DEFAULT false NOT NULL,
	"dnc_status" boolean DEFAULT false NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"cross_verified" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "debtor_networks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"relationship_type" varchar(100) NOT NULL,
	"name" varchar(255) NOT NULL,
	"phone" varchar(30),
	"address" text,
	"source_provider" varchar(100),
	"fdcpa_contact_attempts" integer DEFAULT 0 NOT NULL,
	"last_contact_attempt" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "debtors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" varchar(100) NOT NULL,
	"last_name" varchar(100) NOT NULL,
	"middle_name" varchar(100),
	"aliases" text,
	"ssn_encrypted" varchar(255),
	"ssn_last4" varchar(4),
	"dob" date,
	"gender" varchar(20),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kpi_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"snapshot_date" date NOT NULL,
	"total_accounts_active" integer DEFAULT 0 NOT NULL,
	"located_today" integer DEFAULT 0 NOT NULL,
	"pending_today" integer DEFAULT 0 NOT NULL,
	"in_progress_today" integer DEFAULT 0 NOT NULL,
	"locate_rate" numeric(5, 2),
	"avg_days_to_locate" numeric(6, 2),
	"bankruptcy_flags" integer DEFAULT 0 NOT NULL,
	"deceased_flags" integer DEFAULT 0 NOT NULL,
	"high_confidence_locates" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_queries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"agent_id" uuid,
	"batch_job_id" uuid,
	"provider_code" varchar(60) NOT NULL,
	"provider_name" varchar(120) NOT NULL,
	"tier" integer NOT NULL,
	"status" "provider_query_status" NOT NULL,
	"mode" varchar(12) DEFAULT 'sandbox' NOT NULL,
	"confidence" numeric(4, 2),
	"latency_ms" integer,
	"trace_phase" "trace_phase",
	"result_payload" jsonb,
	"error_message" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid,
	"agent_id" uuid NOT NULL,
	"data_source" varchar(100) NOT NULL,
	"permissible_purpose" varchar(255) NOT NULL,
	"query_input" jsonb,
	"result_summary" jsonb,
	"search_timestamp" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp NOT NULL,
	"ip_address" varchar(64),
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "skip_trace_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"result_status" "result_status" NOT NULL,
	"trace_type" "trace_type" DEFAULT 'individual' NOT NULL,
	"current_phase" "trace_phase",
	"best_address" text,
	"best_phone" varchar(30),
	"best_email" varchar(255),
	"confidence_score" numeric(4, 2),
	"sources_queried" jsonb,
	"notes" text,
	"completed_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" varchar(100) NOT NULL,
	"last_name" varchar(100) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255),
	"role" "user_role" DEFAULT 'skip_trace_agent' NOT NULL,
	"bank_client_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_bank_client_id_bank_clients_id_fk" FOREIGN KEY ("bank_client_id") REFERENCES "public"."bank_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_assigned_agent_id_users_id_fk" FOREIGN KEY ("assigned_agent_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_jobs" ADD CONSTRAINT "batch_jobs_bank_client_id_bank_clients_id_fk" FOREIGN KEY ("bank_client_id") REFERENCES "public"."bank_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_jobs" ADD CONSTRAINT "batch_jobs_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_records" ADD CONSTRAINT "batch_records_batch_job_id_batch_jobs_id_fk" FOREIGN KEY ("batch_job_id") REFERENCES "public"."batch_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_records" ADD CONSTRAINT "batch_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_notes" ADD CONSTRAINT "case_notes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_notes" ADD CONSTRAINT "case_notes_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_flags" ADD CONSTRAINT "compliance_flags_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_flags" ADD CONSTRAINT "compliance_flags_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_records" ADD CONSTRAINT "contact_records_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_records" ADD CONSTRAINT "contact_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debtor_networks" ADD CONSTRAINT "debtor_networks_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_queries" ADD CONSTRAINT "provider_queries_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_queries" ADD CONSTRAINT "provider_queries_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_queries" ADD CONSTRAINT "provider_queries_batch_job_id_batch_jobs_id_fk" FOREIGN KEY ("batch_job_id") REFERENCES "public"."batch_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_audit_log" ADD CONSTRAINT "search_audit_log_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_audit_log" ADD CONSTRAINT "search_audit_log_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skip_trace_results" ADD CONSTRAINT "skip_trace_results_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skip_trace_results" ADD CONSTRAINT "skip_trace_results_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_bank_client_id_bank_clients_id_fk" FOREIGN KEY ("bank_client_id") REFERENCES "public"."bank_clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_accounts_debtor" ON "accounts" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_accounts_status" ON "accounts" USING btree ("skip_trace_status");--> statement-breakpoint
CREATE INDEX "idx_accounts_bank" ON "accounts" USING btree ("bank_client_id");--> statement-breakpoint
CREATE INDEX "idx_batch_records_job" ON "batch_records" USING btree ("batch_job_id");--> statement-breakpoint
CREATE INDEX "idx_batch_records_status" ON "batch_records" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_flags_debtor" ON "compliance_flags" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_flags_type" ON "compliance_flags" USING btree ("flag_type");--> statement-breakpoint
CREATE INDEX "idx_contacts_debtor" ON "contact_records" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_contacts_type" ON "contact_records" USING btree ("contact_type");--> statement-breakpoint
CREATE INDEX "idx_debtors_name" ON "debtors" USING btree ("last_name","first_name");--> statement-breakpoint
CREATE INDEX "idx_pq_account" ON "provider_queries" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "idx_pq_batch" ON "provider_queries" USING btree ("batch_job_id");--> statement-breakpoint
CREATE INDEX "idx_audit_account" ON "search_audit_log" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "idx_audit_agent" ON "search_audit_log" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "idx_audit_timestamp" ON "search_audit_log" USING btree ("search_timestamp");--> statement-breakpoint
CREATE INDEX "idx_sessions_user" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_results_account" ON "skip_trace_results" USING btree ("account_id");