CREATE TYPE "public"."asset_type" AS ENUM('real_property', 'vehicle');--> statement-breakpoint
CREATE TYPE "public"."employment_status" AS ENUM('active', 'former', 'unverified');--> statement-breakpoint
CREATE TYPE "public"."lien_type" AS ENUM('tax_lien', 'civil_judgment', 'mechanic_lien', 'child_support');--> statement-breakpoint
CREATE TYPE "public"."utility_type" AS ENUM('electric', 'gas', 'water', 'cable');--> statement-breakpoint
CREATE TABLE "employment_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"employer_name" varchar(255) NOT NULL,
	"industry" varchar(120),
	"position" varchar(120),
	"start_date" date,
	"end_date" date,
	"status" "employment_status" DEFAULT 'unverified' NOT NULL,
	"income_band" varchar(40),
	"source_provider" varchar(100),
	"confidence_score" numeric(4, 2) DEFAULT '0.00' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"lien_type" "lien_type" NOT NULL,
	"filing_date" date NOT NULL,
	"amount" numeric(12, 2),
	"court" varchar(255),
	"case_number" varchar(100),
	"status" varchar(40) DEFAULT 'open' NOT NULL,
	"source_provider" varchar(100),
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"asset_type" "asset_type" DEFAULT 'real_property' NOT NULL,
	"address" text NOT NULL,
	"parcel_id" varchar(60),
	"ownership_type" varchar(60),
	"assessed_value" numeric(12, 2),
	"purchase_date" date,
	"deed_type" varchar(60),
	"occupancy_status" varchar(40),
	"source_provider" varchar(100),
	"source_tier" "source_tier",
	"confidence_score" numeric(4, 2) DEFAULT '0.00' NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "utility_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debtor_id" uuid NOT NULL,
	"account_id" uuid,
	"utility_type" "utility_type" NOT NULL,
	"service_address" text NOT NULL,
	"connect_date" date,
	"disconnect_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"source_provider" varchar(100),
	"confidence_score" numeric(4, 2) DEFAULT '0.00' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employment_records" ADD CONSTRAINT "employment_records_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employment_records" ADD CONSTRAINT "employment_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_records" ADD CONSTRAINT "legal_records_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_records" ADD CONSTRAINT "legal_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_records" ADD CONSTRAINT "property_records_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_records" ADD CONSTRAINT "property_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utility_records" ADD CONSTRAINT "utility_records_debtor_id_debtors_id_fk" FOREIGN KEY ("debtor_id") REFERENCES "public"."debtors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utility_records" ADD CONSTRAINT "utility_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_employment_debtor" ON "employment_records" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_legal_debtor" ON "legal_records" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_property_debtor" ON "property_records" USING btree ("debtor_id");--> statement-breakpoint
CREATE INDEX "idx_utility_debtor" ON "utility_records" USING btree ("debtor_id");