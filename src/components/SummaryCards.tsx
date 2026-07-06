import type { NodeReport } from "../lib/types";

interface Props {
  reports: NodeReport[];
}

export function SummaryCards({ reports }: Props) {
  const passCount = reports.filter((r) => r.qc_result.overall_status === "PASS").length;
  const warnCount = reports.filter((r) => r.qc_result.overall_status === "WARNING").length;
  const errorCount = reports.filter((r) => r.qc_result.overall_status === "ERROR").length;
  const totalSpell = reports.reduce((sum, r) => sum + r.qc_result.spell_errors.length, 0);
  const totalUtmIssues = reports.reduce((sum, r) => sum + r.qc_result.utm.issues.length, 0);

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 flex-1">
      <Card label="Total Nodes" value={reports.length} icon="📋" color="slate" />
      <Card label="Passed" value={passCount} icon="✅" color="emerald" />
      <Card label="Warnings" value={warnCount} icon="⚠️" color="amber" />
      <Card label="Errors" value={errorCount} icon="❌" color="red" />
      <Card label="Spell / UTM Issues" value={totalSpell + totalUtmIssues} icon="🔤" color="blue" />
    </div>
  );
}

function Card({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: number;
  icon: string;
  color: "slate" | "emerald" | "amber" | "red" | "blue";
}) {
  const styles = {
    slate: "bg-white border-slate-200 text-slate-900",
    emerald: "bg-emerald-50 border-emerald-200 text-emerald-700",
    amber: "bg-amber-50 border-amber-200 text-amber-700",
    red: "bg-red-50 border-red-200 text-red-700",
    blue: "bg-blue-50 border-blue-200 text-blue-700",
  };

  return (
    <div className={`rounded-xl border p-4 ${styles[color]} shadow-sm`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xl">{icon}</span>
      </div>
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs font-medium opacity-80">{label}</div>
    </div>
  );
}
