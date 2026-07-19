"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Upload,
  CheckCircle2,
  Loader2,
  Clock,
  XCircle,
  Download,
  RefreshCw,
  FileText,
  X,
  ChevronLeft,
} from "lucide-react";
import { clsx } from "clsx";
import { formatPhone } from "@/lib/format";

type BatchJob = {
  id: string;
  fileName: string | null;
  status: "queued" | "processing" | "complete" | "failed";
  totalRecords: number;
  processedRecords: number;
  locatedHigh: number;
  locatedMed: number;
  notFound: number;
  complianceFlags: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  bankName: string | null;
  bankCode: string | null;
  submitterFirst: string | null;
  submitterLast: string | null;
};

type BatchRecord = {
  id: string;
  rowNumber: number;
  inputFullName: string | null;
  inputSsnLast4: string | null;
  inputDob: string | null;
  inputAccountNumber: string | null;
  accountId: string | null;
  status: string;
  bestAddress: string | null;
  bestPhone: string | null;
  bestEmail: string | null;
  confidenceScore: string | null;
  complianceFlag: string | null;
  processedAt: string | null;
};

const STATUS_ICONS = {
  queued: Clock,
  processing: Loader2,
  complete: CheckCircle2,
  failed: XCircle,
};

const STATUS_COLORS = {
  queued: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  processing: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  complete: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  failed: "text-red-400 bg-red-500/10 border-red-500/20",
};

const RECORD_STYLE: Record<string, string> = {
  located: "text-emerald-400",
  partial: "text-amber-400",
  not_found: "text-red-400",
  flagged: "text-purple-400",
  error: "text-red-400",
  queued: "text-slate-500",
  processing: "text-blue-400",
};

const TEMPLATE_CSV = `full_name,ssn_last4,dob,account_number,last_known_address
John Smith,4521,1978-03-12,FNB-4490,"123 Oak St, Dallas TX 75201"
Mary Jones,8834,1985-07-22,FNB-4491,"2201 Riverside Dr, Chicago IL 60601"
Robert Williams,2291,1971-11-05,FNB-4492,"4400 Market St, Philadelphia PA 19104"
Patricia Brown,6612,1990-04-18,HCU-8821,"77 Sunset Blvd, Tampa FL 33602"
Michael Davis,3347,1983-09-30,HCU-8823,"12 Hill Rd, Phoenix AZ 85001"`;

function downloadTemplate() {
  const blob = new Blob([TEMPLATE_CSV], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "batch_template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function JobDetail({ job, onClose }: { job: BatchJob; onClose: () => void }) {
  const [records, setRecords] = useState<BatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");

  const fetchRecords = useCallback(async () => {
    const params = new URLSearchParams({ limit: "200" });
    if (statusFilter !== "all") params.set("status", statusFilter);
    const res = await fetch(`/api/batch/${job.id}?${params}`);
    if (res.ok) {
      const data = await res.json();
      setRecords(data.records ?? []);
    }
    setLoading(false);
  }, [job.id, statusFilter]);

  useEffect(() => {
    const t0 = setTimeout(() => void fetchRecords(), 0);
    let t: ReturnType<typeof setInterval> | undefined;
    if (job.status === "processing" || job.status === "queued") {
      t = setInterval(fetchRecords, 2500);
    }
    return () => {
      clearTimeout(t0);
      if (t) clearInterval(t);
    };
  }, [fetchRecords, job.status]);

  return (
    <div className="glass rounded-2xl p-5 space-y-4 border border-white/10">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="text-sm font-bold text-white">{job.fileName}</div>
            <div className="text-[10px] text-slate-500">
              {job.processedRecords}/{job.totalRecords} processed ·{" "}
              {job.bankName}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-lg text-xs text-white px-2 py-1.5"
          >
            <option value="all">All records</option>
            <option value="located">Located</option>
            <option value="partial">Partial</option>
            <option value="not_found">Not found</option>
            <option value="flagged">Flagged</option>
          </select>
          {job.status === "complete" && (
            <a
              href={`/api/export/batch/${job.id}`}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-400 text-xs font-semibold transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading records…
        </div>
      ) : records.length === 0 ? (
        <div className="text-center py-10 text-slate-500 text-xs">
          {job.status === "queued" || job.status === "processing"
            ? "Records will appear here as the batch processes…"
            : "No records match this filter."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-white/8">
                <th className="py-2 pr-3 font-semibold">#</th>
                <th className="py-2 pr-3 font-semibold">Input</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 pr-3 font-semibold">Conf</th>
                <th className="py-2 pr-3 font-semibold">Best Address</th>
                <th className="py-2 pr-3 font-semibold">Best Phone</th>
                <th className="py-2 pr-3 font-semibold">Flag</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} className="border-b border-white/5 hover:bg-white/2">
                  <td className="py-2 pr-3 text-slate-500">{r.rowNumber}</td>
                  <td className="py-2 pr-3">
                    <div className="text-white font-medium">{r.inputFullName ?? "—"}</div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {[
                        r.inputSsnLast4 ? `***${r.inputSsnLast4}` : null,
                        r.inputDob,
                        r.inputAccountNumber,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <span className={clsx("font-semibold capitalize", RECORD_STYLE[r.status])}>
                      {r.status.replace("_", " ")}
                    </span>
                    {r.accountId && (
                      <a
                        href={`/accounts/${r.accountId}`}
                        className="block text-[10px] text-blue-400 hover:underline"
                      >
                        View case →
                      </a>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-slate-300">
                    {r.confidenceScore ? Number(r.confidenceScore).toFixed(2) : "—"}
                  </td>
                  <td className="py-2 pr-3 text-slate-300 max-w-[240px] truncate">
                    {r.bestAddress ?? "—"}
                  </td>
                  <td className="py-2 pr-3 text-slate-300 font-mono">
                    {r.bestPhone ? formatPhone(r.bestPhone) : "—"}
                  </td>
                  <td className="py-2 pr-3">
                    {r.complianceFlag ? (
                      <span className="text-purple-400 font-semibold capitalize">
                        {r.complianceFlag.replace("_", " ")}
                      </span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function BatchPage() {
  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState("all");
  const [detailJob, setDetailJob] = useState<BatchJob | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchJobs = useCallback(async () => {
    const res = await fetch("/api/batch");
    if (res.ok) {
      const data = await res.json();
      setJobs(data.jobs ?? []);
      setDetailJob((prev) => {
        if (!prev) return prev;
        return (data.jobs ?? []).find((j: BatchJob) => j.id === prev.id) ?? prev;
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t0 = setTimeout(() => void fetchJobs(), 0);
    const interval = setInterval(fetchJobs, 3000);
    return () => {
      clearTimeout(t0);
      clearInterval(interval);
    };
  }, [fetchJobs]);

  const submitBatch = async () => {
    if (!uploadFile) return;
    setSubmitting(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      const res = await fetch("/api/batch", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadError(data.error ?? "Upload failed");
        return;
      }
      setShowUpload(false);
      setUploadFile(null);
      await fetchJobs();
      setDetailJob(data.job ?? null);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredJobs =
    filterStatus === "all" ? jobs : jobs.filter((j) => j.status === filterStatus);

  const stats = {
    total: jobs.reduce((s, j) => s + j.totalRecords, 0),
    located: jobs.reduce((s, j) => s + j.locatedHigh + j.locatedMed, 0),
    flags: jobs.reduce((s, j) => s + j.complianceFlags, 0),
    running: jobs.filter((j) => j.status === "processing").length,
  };

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Batch Processing</h1>
          <p className="text-sm text-slate-400 mt-1">
            High-volume skip trace job manager
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchJobs}
            className="p-2 rounded-xl hover:bg-white/5 text-slate-400 hover:text-white transition-all"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowUpload(!showUpload)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 transition-colors text-sm font-semibold text-white"
          >
            <Upload className="w-4 h-4" />
            New Batch
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: "Total Records Processed", value: stats.total.toLocaleString(), color: "text-white" },
          { label: "Total Located", value: stats.located.toLocaleString(), color: "text-emerald-400" },
          { label: "Compliance Flags", value: stats.flags.toLocaleString(), color: "text-amber-400" },
          { label: "Active Batches", value: stats.running, color: "text-blue-400" },
        ].map((stat) => (
          <div key={stat.label} className="glass rounded-2xl p-4 text-center">
            <div className={clsx("text-2xl font-bold", stat.color)}>{stat.value}</div>
            <div className="text-[11px] text-slate-500 mt-1">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Upload Panel */}
      {showUpload && (
        <div className="glass rounded-2xl p-5 border border-blue-500/20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-400" />
              Upload Batch CSV
            </h2>
            <button onClick={() => setShowUpload(false)} className="text-slate-500 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className={clsx(
              "border-2 border-dashed rounded-xl p-8 text-center transition-all mb-4 cursor-pointer",
              dragOver
                ? "border-blue-500 bg-blue-500/10"
                : "border-white/15 hover:border-white/25"
            )}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files[0];
              if (file) setUploadFile(file);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
            />
            {uploadFile ? (
              <div className="flex items-center justify-center gap-3">
                <FileText className="w-6 h-6 text-emerald-400" />
                <div className="text-left">
                  <div className="text-sm font-semibold text-white">{uploadFile.name}</div>
                  <div className="text-[10px] text-slate-500">
                    {(uploadFile.size / 1024).toFixed(1)} KB · ready to submit
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setUploadFile(null);
                  }}
                  className="text-slate-500 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div>
                <Upload className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <div className="text-sm text-slate-400">
                  Drag & drop a CSV file, or click to browse
                </div>
                <div className="text-[10px] text-slate-600 mt-1">
                  Columns: full_name, ssn_last4, dob, account_number, last_known_address · max 2MB
                </div>
              </div>
            )}
          </div>

          {uploadError && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-xs flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              {uploadError}
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              onClick={downloadTemplate}
              className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Download template CSV
            </button>
            <button
              onClick={submitBatch}
              disabled={!uploadFile || submitting}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-semibold text-white"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? "Uploading…" : "Submit Batch"}
            </button>
          </div>
        </div>
      )}

      {/* Job detail drawer */}
      {detailJob && <JobDetail job={detailJob} onClose={() => setDetailJob(null)} />}

      {/* Filter tabs */}
      <div className="flex items-center gap-2">
        {["all", "processing", "complete", "failed"].map((f) => (
          <button
            key={f}
            onClick={() => setFilterStatus(f)}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all capitalize",
              filterStatus === f
                ? "bg-blue-500/20 border-blue-500/30 text-blue-300"
                : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Jobs list */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading jobs…
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center text-slate-500 text-sm">
          No batch jobs found. Upload your first CSV to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredJobs.map((job) => {
            const Icon = STATUS_ICONS[job.status];
            const isProcessing = job.status === "processing";
            const pct =
              job.totalRecords > 0
                ? Math.round((job.processedRecords / job.totalRecords) * 100)
                : 0;
            const locateRate =
              job.totalRecords > 0
                ? ((job.locatedHigh + job.locatedMed) / job.totalRecords) * 100
                : 0;
            return (
              <div
                key={job.id}
                className="glass rounded-2xl p-5 cursor-pointer hover:border-white/20 border border-transparent transition-all"
                onClick={() => setDetailJob(job)}
              >
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <span
                        className={clsx(
                          "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border",
                          STATUS_COLORS[job.status]
                        )}
                      >
                        <Icon className={clsx("w-3 h-3", isProcessing && "animate-spin")} />
                        {job.status.charAt(0).toUpperCase() + job.status.slice(1)}
                      </span>
                      {job.bankName && (
                        <span className="text-[11px] text-slate-500 font-mono">{job.bankName}</span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-white truncate">
                      {job.fileName ?? "batch_file.csv"}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Submitted by {job.submitterFirst} {job.submitterLast} ·{" "}
                      {new Date(job.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                {(isProcessing || job.status === "queued") && (
                  <div className="mb-4">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] text-slate-400">
                        {job.processedRecords.toLocaleString()} / {job.totalRecords.toLocaleString()} records
                      </span>
                      <span className="text-[11px] font-bold text-blue-400">{pct}%</span>
                    </div>
                    <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-4 gap-3">
                  {[
                    { label: "High Conf", value: job.locatedHigh, color: "text-emerald-400" },
                    { label: "Med Conf", value: job.locatedMed, color: "text-teal-400" },
                    { label: "Not Found", value: job.notFound, color: "text-red-400" },
                    { label: "Flags", value: job.complianceFlags, color: "text-amber-400" },
                  ].map((s) => (
                    <div key={s.label} className="text-center p-2 rounded-xl bg-white/3">
                      <div className={clsx("text-lg font-bold", s.color)}>
                        {s.value.toLocaleString()}
                      </div>
                      <div className="text-[9px] text-slate-500 uppercase tracking-wide">
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>

                {job.status === "complete" && (
                  <div className="mt-3 pt-3 border-t border-white/8 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Locate rate:{" "}
                      <span className="font-bold text-emerald-400">{locateRate.toFixed(1)}%</span>
                    </span>
                    <a
                      href={`/api/export/batch/${job.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5 text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export results
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
