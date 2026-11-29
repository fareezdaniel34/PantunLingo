import { useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type AuditLog = {
  id: number;
  user_id: number | null;
  user_name: string | null;
  user_role: string | null;
  action: string;
  details: string | null;
  created_at: string;
};

const actionColor: Record<string, string> = {
  LOGIN: "bg-sky-100 text-sky-700",
  LOGIN_FAILED: "bg-red-100 text-red-700",
  LOGIN_BLOCKED: "bg-red-100 text-red-700",
  DRAFT_CREATE: "bg-slate-100 text-slate-700",
  DRAFT_UPDATE: "bg-slate-100 text-slate-700",
  DRAFT_DELETE: "bg-slate-200 text-slate-700",
  PANTUN_SUBMIT: "bg-amber-100 text-amber-700",
  PANTUN_REVIEW: "bg-emerald-100 text-emerald-700",
  USER_CREATE: "bg-violet-100 text-violet-700",
  USER_UPDATE: "bg-violet-100 text-violet-700",
  USER_PASSWORD_RESET: "bg-violet-100 text-violet-700",
  USER_ACTIVATE: "bg-emerald-100 text-emerald-700",
  USER_DEACTIVATE: "bg-orange-100 text-orange-700",
  USER_DELETE: "bg-red-100 text-red-700",
};

// SQLite stores UTC like "2026-11-29 03:15:00". Show it in local (Malaysia) time.
function formatTime(value: string) {
  const date = new Date(value.replace(" ", "T") + "Z");
  return date.toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function AdminAuditLogs() {
  const me = getUser();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  async function loadLogs(action = actionFilter, query = search) {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (action) params.set("action", action);
      if (query.trim()) params.set("search", query.trim());

      const response = await apiFetch(`/api/admin/audit-logs?${params.toString()}`);
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load audit logs.");
        return;
      }

      setLogs(data.logs);
      setActions(data.actions);
      setErrorMessage("");
    } catch {
      setErrorMessage(
        "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  // Search after the admin stops typing for 400 ms.
  useEffect(() => {
    const timer = setTimeout(() => loadLogs(actionFilter, search), 400);
    return () => clearTimeout(timer);
  }, [search, actionFilter]);

  return (
    <DashboardLayout
      role="Administrator"
      name={me?.fullName ?? "Administrator"}
      title="Audit Logs"
      description="A record of logins, pantun activity and account changes."
      activeMenu="Audit Logs"
    >
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search user or details..."
            className="w-64 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500"
          />
          <select
            value={actionFilter}
            onChange={(event) => setActionFilter(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500"
          >
            <option value="">All actions</option>
            {actions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => loadLogs()}
          className="rounded-xl border border-slate-200 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Time</th>
              <th className="px-5 py-3 font-semibold">User</th>
              <th className="px-5 py-3 font-semibold">Action</th>
              <th className="px-5 py-3 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                  Loading…
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                  No activity recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="border-t border-slate-100 text-slate-800">
                  <td className="whitespace-nowrap px-5 py-3 text-slate-500">{formatTime(log.created_at)}</td>
                  <td className="whitespace-nowrap px-5 py-3">
                    {log.user_name ? (
                      <>
                        <span className="font-semibold">{log.user_name}</span>
                        <span className="ml-1 text-xs capitalize text-slate-400">({log.user_role})</span>
                      </>
                    ) : (
                      <span className="text-slate-400">Unknown</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        actionColor[log.action] ?? "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-600">{log.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-slate-400">Showing the latest {logs.length} entries (max 200).</p>
    </DashboardLayout>
  );
}

export default AdminAuditLogs;