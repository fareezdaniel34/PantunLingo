import { useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type Backup = { name: string; size: number; created_at: string };

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function AdminBackups() {
  const me = getUser();
  const [backups, setBackups] = useState<Backup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Backup | null>(null);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  }

  async function loadBackups() {
    try {
      const response = await apiFetch("/api/admin/backups");
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load backups.");
        return;
      }

      setBackups(data.backups);
      setErrorMessage("");
    } catch {
      setErrorMessage("Unable to connect to the backend. Make sure the backend server is running on port 5000.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadBackups();
  }, []);

  async function createBackup() {
    setIsCreating(true);
    setErrorMessage("");

    try {
      const response = await apiFetch("/api/admin/backups", { method: "POST" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Backup failed.");
        return;
      }

      setBackups(data.backups);
      flash(data.message);
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setIsCreating(false);
    }
  }

  async function downloadBackup(backup: Backup) {
    try {
      const response = await apiFetch(`/api/admin/backups/${backup.name}/download`);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setErrorMessage(data.message || "Download failed.");
        return;
      }

      // The token is sent in a header, so download through a blob instead of a plain link.
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backup.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      const response = await apiFetch(`/api/admin/backups/${deleteTarget.name}`, { method: "DELETE" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Delete failed.");
      } else {
        setBackups(data.backups);
        flash(data.message);
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setDeleteTarget(null);
    }
  }

  const totalSize = backups.reduce((sum, item) => sum + item.size, 0);

  return (
    <DashboardLayout
      role="Administrator"
      name={me?.fullName ?? "Administrator"}
      title="Backups"
      description="Create, download and remove copies of the PantunLingo database."
      activeMenu="Backups"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div>
      )}
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      <div className="mb-6 rounded-2xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">
        Backup files contain all accounts and pantun. Keep downloaded copies private and never upload them to GitHub.
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {backups.length} backup{backups.length === 1 ? "" : "s"} · {formatSize(totalSize)} total
        </p>
        <button
          onClick={createBackup}
          disabled={isCreating}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700 disabled:opacity-50"
        >
          {isCreating ? "Creating…" : "+ Create Backup"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">File</th>
              <th className="px-5 py-3">Created</th>
              <th className="px-5 py-3">Size</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-500">Loading…</td>
              </tr>
            ) : backups.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                  No backups yet. Click "Create Backup" to make the first one.
                </td>
              </tr>
            ) : (
              backups.map((backup) => (
                <tr key={backup.name} className="border-b border-slate-50 last:border-0">
                  <td className="px-5 py-3 font-mono text-xs text-slate-800">{backup.name}</td>
                  <td className="px-5 py-3 text-slate-600">{new Date(backup.created_at).toLocaleString("en-MY")}</td>
                  <td className="px-5 py-3 text-slate-600">{formatSize(backup.size)}</td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => downloadBackup(backup)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Download
                      </button>
                      <button
                        onClick={() => setDeleteTarget(backup)}
                        className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="mb-2 text-lg font-bold text-slate-900">Delete backup?</h2>
            <p className="mb-6 break-all text-sm text-slate-600">
              <b>{deleteTarget.name}</b> will be removed permanently.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="rounded-xl bg-red-500 px-5 py-2 text-sm font-bold text-white hover:bg-red-600"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export default AdminBackups;