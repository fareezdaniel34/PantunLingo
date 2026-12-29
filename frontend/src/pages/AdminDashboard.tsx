import { useEffect, useState } from "react";
import { Link } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type Stats = {
  students: number;
  lecturers: number;
  admins: number;
  inactive: number;
  pantun: number;
  awaiting: number;
  reviewed: number;
};

type Usage = {
  activeUsers: number;
  logins: number;
  drafts: number;
  submissions: number;
  reviews: number;
};

type Report = {
  days: number;
  totals: Usage;
  daily: (Usage & { day: string })[];
};

const USAGE_COLUMNS = [
  { key: "activeUsers", label: "Active users" },
  { key: "logins", label: "Logins" },
  { key: "drafts", label: "Drafts created" },
  { key: "submissions", label: "Submissions" },
  { key: "reviews", label: "Reviews saved" },
] as const;

function downloadCsv(report: Report) {
  const rows = [
    ["Date", ...USAGE_COLUMNS.map((column) => column.label)],
    ...report.daily.map((row) => [row.day, ...USAGE_COLUMNS.map((column) => row[column.key])]),
    [`Total (${report.days} days)`, ...USAGE_COLUMNS.map((column) => report.totals[column.key])],
  ];
  const url = URL.createObjectURL(
    new Blob([rows.map((row) => row.join(",")).join("\n")], { type: "text/csv" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `pantunlingo-usage-${report.days}-days.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function AdminDashboard() {
  const me = getUser();
  const [stats, setStats] = useState<Stats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [days, setDays] = useState(7);
  const [report, setReport] = useState<Report | null>(null);
  const [reportError, setReportError] = useState("");

  useEffect(() => {
    async function loadStats() {
      try {
        const response = await apiFetch("/api/admin/stats");
        const data = await response.json();

        if (!response.ok) {
          setErrorMessage(data.message || "Unable to load the dashboard.");
          return;
        }

        setStats(data.stats);
      } catch {
        setErrorMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadStats();
  }, []);

  useEffect(() => {
    let ignore = false; // skip a slow reply for a period no longer selected

    async function loadReport() {
      try {
        const response = await apiFetch(`/api/admin/usage?days=${days}`);
        const data = await response.json();
        if (ignore) return;

        if (!response.ok) {
          setReportError(data.message || "Unable to load the usage report.");
          return;
        }

        setReport({ days, totals: data.totals, daily: data.daily });
        setReportError("");
      } catch {
        if (!ignore) {
          setReportError("Unable to load the usage report. Make sure the backend was restarted.");
        }
      }
    }

    loadReport();
    return () => {
      ignore = true;
    };
  }, [days]);

  const current = report?.days === days ? report : null;

  const userCards = [
    { label: "Students", value: stats?.students, color: "text-slate-900" },
    { label: "Lecturers", value: stats?.lecturers, color: "text-violet-700" },
    { label: "Administrators", value: stats?.admins, color: "text-slate-900" },
    { label: "Deactivated", value: stats?.inactive, color: "text-red-600" },
  ];

  const pantunCards = [
    { label: "Total pantun", value: stats?.pantun, color: "text-slate-900" },
    { label: "Awaiting review", value: stats?.awaiting, color: "text-amber-600" },
    { label: "Reviewed", value: stats?.reviewed, color: "text-emerald-600" },
  ];

  return (
    <DashboardLayout
      role="Administrator"
      name={me?.fullName ?? "Administrator"}
      title="Dashboard"
      description="Overview of accounts and pantun activity in PantunLingo."
      activeMenu="Dashboard"
    >
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      <h2 className="mb-3 text-lg font-bold text-slate-900">Accounts</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {userCards.map((card) => (
          <Link
            key={card.label}
            to="/admin/users"
            className="rounded-2xl bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <p className="text-sm font-semibold text-slate-500">{card.label}</p>
            <p className={`mt-2 text-3xl font-bold ${card.color}`}>
              {isLoading ? "…" : card.value ?? 0}
            </p>
          </Link>
        ))}
      </div>

      <h2 className="mb-3 mt-8 text-lg font-bold text-slate-900">Pantun</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {pantunCards.map((card) => (
          <div key={card.label} className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">{card.label}</p>
            <p className={`mt-2 text-3xl font-bold ${card.color}`}>
              {isLoading ? "…" : card.value ?? 0}
            </p>
          </div>
        ))}
      </div>

      <section className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Usage report</h2>
            <p className="mt-1 text-sm text-slate-500">
              Counted from the audit logs. Days with no activity are not listed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Usage report period"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-violet-500"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <button
              type="button"
              disabled={!current}
              onClick={() => current && downloadCsv(current)}
              className="rounded-xl bg-violet-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-violet-800 disabled:opacity-50"
            >
              Download CSV
            </button>
          </div>
        </div>

        {reportError ? (
          <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{reportError}</p>
        ) : !current ? (
          <p className="py-8 text-center text-slate-500">Loading…</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th scope="col" className="py-3 pr-4 text-left">Date</th>
                  {USAGE_COLUMNS.map((column) => (
                    <th key={column.key} scope="col" className="px-4 py-3 text-right">{column.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200 bg-violet-50 font-bold text-slate-900">
                  <th scope="row" className="py-3 pr-4 text-left">Total</th>
                  {USAGE_COLUMNS.map((column) => (
                    <td key={column.key} className="px-4 py-3 text-right">{current.totals[column.key]}</td>
                  ))}
                </tr>
                {current.daily.map((row) => (
                  <tr key={row.day} className="border-b border-slate-100 text-slate-700">
                    <th scope="row" className="whitespace-nowrap py-3 pr-4 text-left font-semibold">{row.day}</th>
                    {USAGE_COLUMNS.map((column) => (
                      <td key={column.key} className="px-4 py-3 text-right">{row[column.key]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-400">
              Total active users counts each person once, so it can be lower than the daily numbers added up.
            </p>
          </div>
        )}
      </section>

      <section className="mt-8 flex flex-col gap-4 rounded-2xl bg-violet-800 p-6 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-lg font-bold">Manage user accounts</p>
          <p className="mt-1 text-sm text-violet-100">
            Add students and lecturers, reset passwords or deactivate accounts.
          </p>
        </div>
        <Link
          to="/admin/users"
          className="w-fit rounded-xl bg-white px-5 py-3 font-bold text-violet-800 transition hover:bg-violet-50"
        >
          Open Users
        </Link>
      </section>
    </DashboardLayout>
  );
}

export default AdminDashboard;