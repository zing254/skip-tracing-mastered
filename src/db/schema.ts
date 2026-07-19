import {
  pgTable,
  uuid,
  varchar,
  text,
  decimal,
  boolean,
  timestamp,
  date,
  integer,
  jsonb,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ─── ENUMS ──────────────────────────────────────────────────────────────────

export const skipTraceStatusEnum = pgEnum("skip_trace_status", [
  "pending",
  "in_progress",
  "located",
  "unresolved",
  "closed",
]);

export const contactTypeEnum = pgEnum("contact_type", [
  "address",
  "phone",
  "email",
]);

export const phoneTypeEnum = pgEnum("phone_type", [
  "mobile",
  "landline",
  "voip",
  "unknown",
]);

export const resultStatusEnum = pgEnum("result_status", [
  "located",
  "partial",
  "not_found",
]);

export const complianceFlagTypeEnum = pgEnum("compliance_flag_type", [
  "bankruptcy",
  "deceased",
  "attorney_rep",
  "do_not_contact",
  "minor",
]);

export const assetTypeEnum = pgEnum("asset_type", [
  "real_property",
  "vehicle",
]);

export const lienTypeEnum = pgEnum("lien_type", [
  "tax_lien",
  "civil_judgment",
  "mechanic_lien",
  "child_support",
]);

export const employmentStatusEnum = pgEnum("employment_status", [
  "active",
  "former",
  "unverified",
]);

export const utilityTypeEnum = pgEnum("utility_type", [
  "electric",
  "gas",
  "water",
  "cable",
]);

export const userRoleEnum = pgEnum("user_role", [
  "skip_trace_agent",
  "senior_analyst",
  "batch_manager",
  "compliance_officer",
  "bank_client",
  "system_admin",
]);

export const batchStatusEnum = pgEnum("batch_status", [
  "queued",
  "processing",
  "complete",
  "failed",
]);

export const batchRecordStatusEnum = pgEnum("batch_record_status", [
  "queued",
  "processing",
  "located",
  "partial",
  "not_found",
  "flagged",
  "error",
]);

export const providerQueryStatusEnum = pgEnum("provider_query_status", [
  "hit",
  "no_hit",
  "error",
]);

export const traceTypeEnum = pgEnum("trace_type", [
  "individual",
  "batch",
  "retrace",
]);

export const tracePhaseEnum = pgEnum("trace_phase", [
  "internal_audit",
  "api_waterfall",
  "batch_enrichment",
  "network_tracing",
  "manual_investigation",
]);

export const sourceTierEnum = pgEnum("source_tier", [
  "internal",
  "credit_bureau",
  "ncoa_usps",
  "utility_record",
  "public_record",
  "social_media",
  "manual",
]);

// ─── BANK CLIENTS ────────────────────────────────────────────────────────────

export const bankClients = pgTable("bank_clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  contactName: varchar("contact_name", { length: 255 }),
  contactEmail: varchar("contact_email", { length: 255 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─── USERS (AGENTS) ───────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  firstName: varchar("first_name", { length: 100 }).notNull(),
  lastName: varchar("last_name", { length: 100 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  role: userRoleEnum("role").notNull().default("skip_trace_agent"),
  bankClientId: uuid("bank_client_id").references(() => bankClients.id),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── SESSIONS (cookie auth) ───────────────────────────────────────────────────

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    revokedAt: timestamp("revoked_at"),
  },
  (t) => [index("idx_sessions_user").on(t.userId)]
);

// ─── DEBTORS ──────────────────────────────────────────────────────────────────

export const debtors = pgTable(
  "debtors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 100 }).notNull(),
    middleName: varchar("middle_name", { length: 100 }),
    aliases: text("aliases"), // comma-separated AKAs
    ssnEncrypted: varchar("ssn_encrypted", { length: 255 }), // encrypted at rest
    ssnLast4: varchar("ssn_last4", { length: 4 }),
    dob: date("dob"),
    gender: varchar("gender", { length: 20 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("idx_debtors_name").on(t.lastName, t.firstName)]
);

// ─── ACCOUNTS ─────────────────────────────────────────────────────────────────

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bankClientId: uuid("bank_client_id")
      .notNull()
      .references(() => bankClients.id),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountNumber: varchar("account_number", { length: 100 }).notNull(),
    balance: decimal("balance", { precision: 12, scale: 2 }).notNull(),
    openDate: date("open_date"),
    chargeOffDate: date("charge_off_date"),
    lastPaymentDate: date("last_payment_date"),
    skipTraceStatus: skipTraceStatusEnum("skip_trace_status")
      .notNull()
      .default("pending"),
    assignedAgentId: uuid("assigned_agent_id").references(() => users.id),
    failedCallAttempts: integer("failed_call_attempts").notNull().default(0),
    mailReturned: boolean("mail_returned").notNull().default(false),
    emailBounced: boolean("email_bounced").notNull().default(false),
    daysNoContact: integer("days_no_contact").notNull().default(0),
    lastTraceDate: timestamp("last_trace_date"),
    nextRetraceDue: timestamp("next_retrace_due"),
    priority: integer("priority").notNull().default(5), // 1=highest, 10=lowest
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_accounts_debtor").on(t.debtorId),
    index("idx_accounts_status").on(t.skipTraceStatus),
    index("idx_accounts_bank").on(t.bankClientId),
  ]
);

// ─── CONTACT RECORDS ──────────────────────────────────────────────────────────

export const contactRecords = pgTable(
  "contact_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    contactType: contactTypeEnum("contact_type").notNull(),
    value: text("value").notNull(),
    phoneType: phoneTypeEnum("phone_type"),
    confidenceScore: decimal("confidence_score", {
      precision: 4,
      scale: 2,
    }).notNull().default("0.00"),
    sourceTier: sourceTierEnum("source_tier"),
    sourceProvider: varchar("source_provider", { length: 100 }),
    firstSeen: date("first_seen"),
    lastSeen: date("last_seen"),
    isCurrent: boolean("is_current").notNull().default(true),
    tcpaFlagged: boolean("tcpa_flagged").notNull().default(false),
    dncStatus: boolean("dnc_status").notNull().default(false),
    verified: boolean("verified").notNull().default(false),
    crossVerified: boolean("cross_verified").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_contacts_debtor").on(t.debtorId),
    index("idx_contacts_type").on(t.contactType),
  ]
);

// ─── PROPERTY RECORDS (assets) ──────────────────────────────────────────────

export const propertyRecords = pgTable(
  "property_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    assetType: assetTypeEnum("asset_type").notNull().default("real_property"),
    address: text("address").notNull(),
    parcelId: varchar("parcel_id", { length: 60 }),
    ownershipType: varchar("ownership_type", { length: 60 }), // sole, joint, trust
    assessedValue: decimal("assessed_value", { precision: 12, scale: 2 }),
    purchaseDate: date("purchase_date"),
    deedType: varchar("deed_type", { length: 60 }),
    occupancyStatus: varchar("occupancy_status", { length: 40 }), // owner_occupied, tenant, vacant
    sourceProvider: varchar("source_provider", { length: 100 }),
    sourceTier: sourceTierEnum("source_tier"),
    confidenceScore: decimal("confidence_score", { precision: 4, scale: 2 })
      .notNull()
      .default("0.00"),
    isCurrent: boolean("is_current").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_property_debtor").on(t.debtorId)]
);

// ─── LEGAL RECORDS (liens & civil judgments) ────────────────────────────────

export const legalRecords = pgTable(
  "legal_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    lienType: lienTypeEnum("lien_type").notNull(),
    filingDate: date("filing_date").notNull(),
    amount: decimal("amount", { precision: 12, scale: 2 }),
    court: varchar("court", { length: 255 }),
    caseNumber: varchar("case_number", { length: 100 }),
    status: varchar("status", { length: 40 }).notNull().default("open"), // open, satisfied, released
    sourceProvider: varchar("source_provider", { length: 100 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_legal_debtor").on(t.debtorId)]
);

// ─── EMPLOYMENT RECORDS ─────────────────────────────────────────────────────

export const employmentRecords = pgTable(
  "employment_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    employerName: varchar("employer_name", { length: 255 }).notNull(),
    industry: varchar("industry", { length: 120 }),
    position: varchar("position", { length: 120 }),
    startDate: date("start_date"),
    endDate: date("end_date"),
    status: employmentStatusEnum("status").notNull().default("unverified"),
    incomeBand: varchar("income_band", { length: 40 }), // banded, never exact dollars
    sourceProvider: varchar("source_provider", { length: 100 }),
    confidenceScore: decimal("confidence_score", { precision: 4, scale: 2 })
      .notNull()
      .default("0.00"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_employment_debtor").on(t.debtorId)]
);

// ─── UTILITY CONNECT RECORDS ────────────────────────────────────────────────

export const utilityRecords = pgTable(
  "utility_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    utilityType: utilityTypeEnum("utility_type").notNull(),
    serviceAddress: text("service_address").notNull(),
    connectDate: date("connect_date"),
    disconnectDate: date("disconnect_date"),
    isActive: boolean("is_active").notNull().default(true),
    sourceProvider: varchar("source_provider", { length: 100 }),
    confidenceScore: decimal("confidence_score", { precision: 4, scale: 2 })
      .notNull()
      .default("0.00"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_utility_debtor").on(t.debtorId)]
);

// ─── RELATIVES / ASSOCIATES ───────────────────────────────────────────────────

export const debtorNetworks = pgTable("debtor_networks", {
  id: uuid("id").primaryKey().defaultRandom(),
  debtorId: uuid("debtor_id")
    .notNull()
    .references(() => debtors.id),
  relationshipType: varchar("relationship_type", { length: 100 }).notNull(), // spouse, sibling, neighbor, employer, etc.
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 30 }),
  address: text("address"),
  sourceProvider: varchar("source_provider", { length: 100 }),
  fdcpaContactAttempts: integer("fdcpa_contact_attempts").notNull().default(0),
  lastContactAttempt: timestamp("last_contact_attempt"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── COMPLIANCE FLAGS ─────────────────────────────────────────────────────────

export const complianceFlags = pgTable(
  "compliance_flags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtorId: uuid("debtor_id")
      .notNull()
      .references(() => debtors.id),
    accountId: uuid("account_id").references(() => accounts.id),
    flagType: complianceFlagTypeEnum("flag_type").notNull(),
    flagDate: date("flag_date").notNull(),
    source: varchar("source", { length: 100 }),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_flags_debtor").on(t.debtorId),
    index("idx_flags_type").on(t.flagType),
  ]
);

// ─── SEARCH AUDIT LOG (IMMUTABLE) ─────────────────────────────────────────────

export const searchAuditLog = pgTable(
  "search_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").references(() => accounts.id),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id),
    dataSource: varchar("data_source", { length: 100 }).notNull(),
    permissiblePurpose: varchar("permissible_purpose", { length: 255 }).notNull(),
    queryInput: jsonb("query_input"),
    resultSummary: jsonb("result_summary"),
    searchTimestamp: timestamp("search_timestamp").notNull().defaultNow(),
  },
  (t) => [
    index("idx_audit_account").on(t.accountId),
    index("idx_audit_agent").on(t.agentId),
    index("idx_audit_timestamp").on(t.searchTimestamp),
  ]
);

// ─── PROVIDER QUERIES (per-waterfall-step detail, persisted) ─────────────────

export const providerQueries = pgTable(
  "provider_queries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    agentId: uuid("agent_id").references(() => users.id),
    batchJobId: uuid("batch_job_id").references(() => batchJobs.id),
    providerCode: varchar("provider_code", { length: 60 }).notNull(),
    providerName: varchar("provider_name", { length: 120 }).notNull(),
    tier: integer("tier").notNull(),
    status: providerQueryStatusEnum("status").notNull(),
    mode: varchar("mode", { length: 12 }).notNull().default("sandbox"), // sandbox | live
    confidence: decimal("confidence", { precision: 4, scale: 2 }),
    latencyMs: integer("latency_ms"),
    tracePhase: tracePhaseEnum("trace_phase"),
    resultPayload: jsonb("result_payload"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_pq_account").on(t.accountId),
    index("idx_pq_batch").on(t.batchJobId),
  ]
);

// ─── SKIP TRACE RESULTS ───────────────────────────────────────────────────────

export const skipTraceResults = pgTable(
  "skip_trace_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id),
    resultStatus: resultStatusEnum("result_status").notNull(),
    traceType: traceTypeEnum("trace_type").notNull().default("individual"),
    currentPhase: tracePhaseEnum("current_phase"),
    bestAddress: text("best_address"),
    bestPhone: varchar("best_phone", { length: 30 }),
    bestEmail: varchar("best_email", { length: 255 }),
    confidenceScore: decimal("confidence_score", { precision: 4, scale: 2 }),
    sourcesQueried: jsonb("sources_queried"),
    notes: text("notes"),
    completedAt: timestamp("completed_at").defaultNow(),
  },
  (t) => [index("idx_results_account").on(t.accountId)]
);

// ─── BATCH RECORDS (per-row outcomes of a batch job) ─────────────────────────

export const batchRecords = pgTable(
  "batch_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchJobId: uuid("batch_job_id")
      .notNull()
      .references(() => batchJobs.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    // Input row (as supplied in the upload)
    inputFullName: varchar("input_full_name", { length: 255 }),
    inputSsnLast4: varchar("input_ssn_last4", { length: 4 }),
    inputDob: varchar("input_dob", { length: 20 }),
    inputLastKnownAddress: text("input_last_known_address"),
    inputAccountNumber: varchar("input_account_number", { length: 100 }),
    // Matched account (if any)
    accountId: uuid("account_id").references(() => accounts.id),
    // Outcome
    status: batchRecordStatusEnum("status").notNull().default("queued"),
    bestAddress: text("best_address"),
    bestPhone: varchar("best_phone", { length: 30 }),
    bestEmail: varchar("best_email", { length: 255 }),
    confidenceScore: decimal("confidence_score", { precision: 4, scale: 2 }),
    complianceFlag: varchar("compliance_flag", { length: 60 }),
    errorMessage: text("error_message"),
    processedAt: timestamp("processed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_batch_records_job").on(t.batchJobId),
    index("idx_batch_records_status").on(t.status),
  ]
);

// ─── CASE NOTES ───────────────────────────────────────────────────────────────

export const caseNotes = pgTable("case_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id),
  agentId: uuid("agent_id")
    .notNull()
    .references(() => users.id),
  note: text("note").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── BATCH JOBS ───────────────────────────────────────────────────────────────

export const batchJobs = pgTable("batch_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  bankClientId: uuid("bank_client_id")
    .notNull()
    .references(() => bankClients.id),
  submittedBy: uuid("submitted_by")
    .notNull()
    .references(() => users.id),
  fileName: varchar("file_name", { length: 255 }),
  status: batchStatusEnum("status").notNull().default("queued"),
  totalRecords: integer("total_records").notNull().default(0),
  processedRecords: integer("processed_records").notNull().default(0),
  locatedHigh: integer("located_high").notNull().default(0),
  locatedMed: integer("located_med").notNull().default(0),
  notFound: integer("not_found").notNull().default(0),
  complianceFlags: integer("compliance_flags_count").notNull().default(0),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── KPI SNAPSHOTS (for reporting) ───────────────────────────────────────────

export const kpiSnapshots = pgTable("kpi_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  snapshotDate: date("snapshot_date").notNull(),
  totalAccountsActive: integer("total_accounts_active").notNull().default(0),
  locatedToday: integer("located_today").notNull().default(0),
  pendingToday: integer("pending_today").notNull().default(0),
  inProgressToday: integer("in_progress_today").notNull().default(0),
  locateRate: decimal("locate_rate", { precision: 5, scale: 2 }),
  avgDaysToLocate: decimal("avg_days_to_locate", { precision: 6, scale: 2 }),
  bankruptcyFlags: integer("bankruptcy_flags").notNull().default(0),
  deceasedFlags: integer("deceased_flags").notNull().default(0),
  highConfidenceLocates: integer("high_confidence_locates").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── RELATIONS ────────────────────────────────────────────────────────────────

export const bankClientsRelations = relations(bankClients, ({ many }) => ({
  accounts: many(accounts),
  users: many(users),
  batchJobs: many(batchJobs),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  bankClient: one(bankClients, {
    fields: [users.bankClientId],
    references: [bankClients.id],
  }),
  assignedAccounts: many(accounts),
  auditLogs: many(searchAuditLog),
  caseNotes: many(caseNotes),
  sessions: many(sessions),
  providerQueries: many(providerQueries),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const providerQueriesRelations = relations(providerQueries, ({ one }) => ({
  account: one(accounts, {
    fields: [providerQueries.accountId],
    references: [accounts.id],
  }),
  agent: one(users, {
    fields: [providerQueries.agentId],
    references: [users.id],
  }),
  batchJob: one(batchJobs, {
    fields: [providerQueries.batchJobId],
    references: [batchJobs.id],
  }),
}));

export const batchRecordsRelations = relations(batchRecords, ({ one }) => ({
  batchJob: one(batchJobs, {
    fields: [batchRecords.batchJobId],
    references: [batchJobs.id],
  }),
  account: one(accounts, {
    fields: [batchRecords.accountId],
    references: [accounts.id],
  }),
}));

export const debtorsRelations = relations(debtors, ({ many }) => ({
  accounts: many(accounts),
  contactRecords: many(contactRecords),
  complianceFlags: many(complianceFlags),
  networks: many(debtorNetworks),
}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  bankClient: one(bankClients, {
    fields: [accounts.bankClientId],
    references: [bankClients.id],
  }),
  debtor: one(debtors, {
    fields: [accounts.debtorId],
    references: [debtors.id],
  }),
  assignedAgent: one(users, {
    fields: [accounts.assignedAgentId],
    references: [users.id],
  }),
  contactRecords: many(contactRecords),
  complianceFlags: many(complianceFlags),
  auditLogs: many(searchAuditLog),
  skipTraceResults: many(skipTraceResults),
  caseNotes: many(caseNotes),
  providerQueries: many(providerQueries),
  batchRecords: many(batchRecords),
}));

export const contactRecordsRelations = relations(contactRecords, ({ one }) => ({
  debtor: one(debtors, {
    fields: [contactRecords.debtorId],
    references: [debtors.id],
  }),
  account: one(accounts, {
    fields: [contactRecords.accountId],
    references: [accounts.id],
  }),
}));

export const complianceFlagsRelations = relations(complianceFlags, ({ one }) => ({
  debtor: one(debtors, {
    fields: [complianceFlags.debtorId],
    references: [debtors.id],
  }),
  account: one(accounts, {
    fields: [complianceFlags.accountId],
    references: [accounts.id],
  }),
}));

export const searchAuditLogRelations = relations(searchAuditLog, ({ one }) => ({
  account: one(accounts, {
    fields: [searchAuditLog.accountId],
    references: [accounts.id],
  }),
  agent: one(users, {
    fields: [searchAuditLog.agentId],
    references: [users.id],
  }),
}));

export const skipTraceResultsRelations = relations(skipTraceResults, ({ one }) => ({
  account: one(accounts, {
    fields: [skipTraceResults.accountId],
    references: [accounts.id],
  }),
  agent: one(users, {
    fields: [skipTraceResults.agentId],
    references: [users.id],
  }),
}));

export const caseNotesRelations = relations(caseNotes, ({ one }) => ({
  account: one(accounts, {
    fields: [caseNotes.accountId],
    references: [accounts.id],
  }),
  agent: one(users, {
    fields: [caseNotes.agentId],
    references: [users.id],
  }),
}));

export const batchJobsRelations = relations(batchJobs, ({ one, many }) => ({
  bankClient: one(bankClients, {
    fields: [batchJobs.bankClientId],
    references: [bankClients.id],
  }),
  submitter: one(users, {
    fields: [batchJobs.submittedBy],
    references: [users.id],
  }),
  records: many(batchRecords),
  providerQueries: many(providerQueries),
}));

export const debtorNetworksRelations = relations(debtorNetworks, ({ one }) => ({
  debtor: one(debtors, {
    fields: [debtorNetworks.debtorId],
    references: [debtors.id],
  }),
}));

// ─── INFERRED TYPES ───────────────────────────────────────────────────────────

export type BankClient = typeof bankClients.$inferSelect;
export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Debtor = typeof debtors.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type ContactRecord = typeof contactRecords.$inferSelect;
export type DebtorNetwork = typeof debtorNetworks.$inferSelect;
export type ComplianceFlag = typeof complianceFlags.$inferSelect;
export type SearchAuditEntry = typeof searchAuditLog.$inferSelect;
export type SkipTraceResult = typeof skipTraceResults.$inferSelect;
export type CaseNote = typeof caseNotes.$inferSelect;
export type BatchJob = typeof batchJobs.$inferSelect;
export type BatchRecord = typeof batchRecords.$inferSelect;
export type KpiSnapshot = typeof kpiSnapshots.$inferSelect;
export type ProviderQuery = typeof providerQueries.$inferSelect;

export const propertyRecordsRelations = relations(propertyRecords, ({ one }) => ({
  debtor: one(debtors, { fields: [propertyRecords.debtorId], references: [debtors.id] }),
  account: one(accounts, { fields: [propertyRecords.accountId], references: [accounts.id] }),
}));

export const legalRecordsRelations = relations(legalRecords, ({ one }) => ({
  debtor: one(debtors, { fields: [legalRecords.debtorId], references: [debtors.id] }),
  account: one(accounts, { fields: [legalRecords.accountId], references: [accounts.id] }),
}));

export const employmentRecordsRelations = relations(employmentRecords, ({ one }) => ({
  debtor: one(debtors, { fields: [employmentRecords.debtorId], references: [debtors.id] }),
  account: one(accounts, { fields: [employmentRecords.accountId], references: [accounts.id] }),
}));

export const utilityRecordsRelations = relations(utilityRecords, ({ one }) => ({
  debtor: one(debtors, { fields: [utilityRecords.debtorId], references: [debtors.id] }),
  account: one(accounts, { fields: [utilityRecords.accountId], references: [accounts.id] }),
}));

export type PropertyRecord = typeof propertyRecords.$inferSelect;
export type LegalRecord = typeof legalRecords.$inferSelect;
export type EmploymentRecord = typeof employmentRecords.$inferSelect;
export type UtilityRecord = typeof utilityRecords.$inferSelect;
