"use client";

import { use, useEffect, useState } from "react";
import { Printer, Loader2, ShieldAlert } from "lucide-react";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="text-[11px] font-black uppercase tracking-widest text-slate-500 border-b border-slate-300 pb-1 mb-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function CaseReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`/api/accounts/${id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setData(await r.json());
      })
      .catch(() => setError(true));
  }, [id]);

  if (error) {
    return (
      <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center">
        <p className="text-sm">Unable to load case file.</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  const a = data.account;
  const properties = data.properties ?? [];
  const legal = data.legal ?? [];
  const employments = data.employments ?? [];
  const utilities = data.utilities ?? [];
  const latest = data.results?.[0];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <style>{`@media print { .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; } }`}</style>

      <div className="no-print sticky top-0 bg-slate-900 text-white px-6 py-3 flex items-center justify-between">
        <span className="text-xs font-semibold">Case File Report — print or save as PDF</span>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold"
        >
          <Printer className="w-3.5 h-3.5" /> Print / PDF
        </button>
      </div>

      <div className="max-w-3xl mx-auto p-8 text-[13px] leading-relaxed">
        <header className="border-b-2 border-slate-800 pb-4 mb-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-black tracking-tight">SKIP TRACE CASE FILE</h1>
              <p className="text-slate-600 mt-1">
                {a.debtorFirstName} {a.debtorMiddleName ?? ""} {a.debtorLastName}
                {a.debtorAliases ? ` (aka ${a.debtorAliases})` : ""}
              </p>
              <p className="text-slate-500 text-xs mt-1">
                Account {a.accountNumber} · {a.bankName} · Balance $
                {Number(a.balance).toLocaleString()}
              </p>
            </div>
            <div className="text-right text-xs text-slate-500">
              <p>Generated {new Date().toLocaleString()}</p>
              <p className="font-bold text-slate-700 capitalize">{a.skipTraceStatus.replace("_", " ")}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[10px] text-amber-700 bg-amber-50 border border-amber-300 rounded px-2 py-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            CONFIDENTIAL — FCRA §604(a)(3)(A) permissible purpose. Contains GLBA nonpublic personal information.
          </div>
        </header>

        <Section title="Subject Identity">
          <table className="w-full text-xs">
            <tbody>
              <tr><td className="py-1 text-slate-500 w-40">Name</td><td className="font-semibold">{a.debtorFirstName} {a.debtorLastName}</td></tr>
              <tr><td className="py-1 text-slate-500">DOB</td><td>{a.debtorDob ?? "—"}</td></tr>
              <tr><td className="py-1 text-slate-500">SSN</td><td>***-**-{a.debtorSsnLast4 ?? "****"}</td></tr>
              <tr><td className="py-1 text-slate-500">Last trace</td><td>{a.lastTraceDate ? new Date(a.lastTraceDate).toLocaleString() : "—"}</td></tr>
            </tbody>
          </table>
        </Section>

        {latest && (
          <Section title="Best Current Locate">
            <table className="w-full text-xs">
              <tbody>
                <tr><td className="py-1 text-slate-500 w-40">Result</td><td className="font-semibold capitalize">{latest.resultStatus.replace("_", " ")}{latest.confidenceScore ? ` (confidence ${(Number(latest.confidenceScore) * 100).toFixed(0)}%)` : ""}</td></tr>
                {latest.bestAddress && <tr><td className="py-1 text-slate-500">Address</td><td className="font-semibold">{latest.bestAddress}</td></tr>}
                {latest.bestPhone && <tr><td className="py-1 text-slate-500">Phone</td><td className="font-semibold">{latest.bestPhone}</td></tr>}
                {latest.bestEmail && <tr><td className="py-1 text-slate-500">Email</td><td className="font-semibold">{latest.bestEmail}</td></tr>}
              </tbody>
            </table>
          </Section>
        )}

        <Section title={`Contact Records (${data.contacts.length})`}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-2 border-b border-slate-200">Type</th>
                <th className="py-1 pr-2 border-b border-slate-200">Value</th>
                <th className="py-1 pr-2 border-b border-slate-200">Conf</th>
                <th className="py-1 pr-2 border-b border-slate-200">X-Ver</th>
                <th className="py-1 pr-2 border-b border-slate-200">Cur</th>
                <th className="py-1 pr-2 border-b border-slate-200">Source</th>
              </tr>
            </thead>
            <tbody>
              {data.contacts.map((c: any) => (
                <tr key={c.id}>
                  <td className="py-1 pr-2 border-b border-slate-100 capitalize">{c.contactType}</td>
                  <td className="py-1 pr-2 border-b border-slate-100">{c.value}</td>
                  <td className="py-1 pr-2 border-b border-slate-100">{Number(c.confidenceScore).toFixed(2)}</td>
                  <td className="py-1 pr-2 border-b border-slate-100">{c.crossVerified ? "✔" : ""}</td>
                  <td className="py-1 pr-2 border-b border-slate-100">{c.isCurrent ? "✔" : ""}</td>
                  <td className="py-1 pr-2 border-b border-slate-100 text-slate-500">{c.sourceProvider ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title={`Relatives & Associates (${data.network.length})`}>
          <ul className="text-xs space-y-1">
            {data.network.map((n: any) => (
              <li key={n.id}>
                <span className="font-semibold">{n.name}</span>
                <span className="text-slate-500"> — {n.relationshipType}</span>
                {n.phone && <span className="text-slate-600"> · {n.phone}</span>}
                {n.address && <span className="text-slate-500"> · {n.address}</span>}
              </li>
            ))}
          </ul>
        </Section>

        {(properties.length > 0 || legal.length > 0 || employments.length > 0 || utilities.length > 0) && (
          <Section title="Deep Profile">
            {properties.length > 0 && (
              <div className="mb-3">
                <h3 className="text-xs font-bold text-slate-700 mb-1">Property</h3>
                <ul className="text-xs space-y-1">
                  {properties.map((p: any) => (
                    <li key={p.id}>
                      {p.address} {p.assessedValue && `— assessed $${Number(p.assessedValue).toLocaleString()}`}
                      {p.ownershipType && ` · ${p.ownershipType}`} {p.parcelId && ` · parcel ${p.parcelId}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {legal.length > 0 && (
              <div className="mb-3">
                <h3 className="text-xs font-bold text-slate-700 mb-1">Liens & Judgments</h3>
                <ul className="text-xs space-y-1">
                  {legal.map((l: any) => (
                    <li key={l.id}>
                      <span className="capitalize">{l.lienType.replace(/_/g, " ")}</span>
                      {l.amount && ` — $${Number(l.amount).toLocaleString()}`} · filed {l.filingDate}
                      {l.court && ` · ${l.court}`} {l.caseNumber && ` · ${l.caseNumber}`}
                      <span className="font-semibold"> [{l.status}]</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {employments.length > 0 && (
              <div className="mb-3">
                <h3 className="text-xs font-bold text-slate-700 mb-1">Employment</h3>
                <ul className="text-xs space-y-1">
                  {employments.map((e: any) => (
                    <li key={e.id}>
                      {e.employerName} {e.position && `— ${e.position}`} {e.industry && `(${e.industry})`} ·{" "}
                      {e.startDate} → {e.endDate ?? "present"} <span className="font-semibold">[{e.status}]</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {utilities.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-700 mb-1">Utility Connects</h3>
                <ul className="text-xs space-y-1">
                  {utilities.map((u: any) => (
                    <li key={u.id} className="capitalize">
                      {u.utilityType} — {u.serviceAddress} {u.isActive ? "(active)" : "(inactive)"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>
        )}

        {data.flags.length > 0 && (
          <Section title={`Compliance Flags (${data.flags.length})`}>
            <ul className="text-xs space-y-1">
              {data.flags.map((f: any) => (
                <li key={f.id}>
                  <span className="font-bold capitalize">{f.flagType.replace(/_/g, " ")}</span> —{" "}
                  {f.notes} <span className="text-slate-500">({f.isActive ? "ACTIVE" : "resolved"} · {f.flagDate})</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={`FCRA Audit Trail (${data.auditLogs.length} entries)`}>
          <ul className="text-[11px] space-y-1 text-slate-600">
            {data.auditLogs.map((log: any) => (
              <li key={log.id}>
                {new Date(log.searchTimestamp).toLocaleString()} — {log.dataSource} by{" "}
                {log.agentFirstName} {log.agentLastName} · {log.permissiblePurpose}
              </li>
            ))}
          </ul>
        </Section>

        <footer className="mt-8 pt-4 border-t border-slate-300 text-[10px] text-slate-400">
          SkipTrace Pro case file · All searches logged under FCRA §604 permissible purpose ·
          Distribution restricted.
        </footer>
      </div>
    </div>
  );
}
