import { useEffect, useState, type FormEvent } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type Activity = {
  id: number;
  title: string;
  theme: string;
  instructions: string | null;
  due_date: string | null;
  is_open: number;
  lecturer_name: string;
  in_progress: number | null;
  awaiting: number | null;
  reviewed: number | null;
  total_pantun: number;
};

type Form = { title: string; theme: string; instructions: string; dueDate: string };

const emptyForm: Form = { title: "", theme: "", instructions: "", dueDate: "" };

function formatDue(value: string | null) {
  if (!value) return "No due date";
  return new Date(value + "T00:00:00").toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function isOverdue(value: string | null) {
  if (!value) return false;
  const today = new Date();
  const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate(),
  ).padStart(2, "0")}`;
  return value < todayText;
}

function LecturerActivities() {
  const me = getUser();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);

  async function loadActivities() {
    try {
      const response = await apiFetch("/api/lecturer/activities");
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load activities.");
        return;
      }

      setActivities(data.activities);
      setTotalStudents(data.totalStudents);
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
    loadActivities();
  }, []);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  }

  function openCreate() {
    setEditId(null);
    setForm(emptyForm);
    setFormError("");
    setShowForm(true);
  }

  function openEdit(activity: Activity) {
    setEditId(activity.id);
    setForm({
      title: activity.title,
      theme: activity.theme,
      instructions: activity.instructions ?? "",
      dueDate: activity.due_date ?? "",
    });
    setFormError("");
    setShowForm(true);
  }

  async function saveActivity(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setFormError("");

    try {
      const response = await apiFetch(
        editId ? `/api/lecturer/activities/${editId}` : "/api/lecturer/activities",
        {
          method: editId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      const data = await response.json();

      if (!response.ok || !data.success) {
        setFormError(data.message || "Failed to save activity.");
        return;
      }

      setShowForm(false);
      flash(data.message);
      loadActivities();
    } catch {
      setFormError("Unable to connect to the backend.");
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleOpen(activity: Activity) {
    try {
      const response = await apiFetch(`/api/lecturer/activities/${activity.id}/status`, {
        method: "PATCH",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to update activity.");
        return;
      }

      flash(data.message);
      loadActivities();
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      const response = await apiFetch(`/api/lecturer/activities/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to delete activity.");
      } else {
        flash(data.message);
        loadActivities();
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setDeleteTarget(null);
    }
  }

  return (
    <DashboardLayout
      role="Lecturer"
      name={me?.fullName ?? "Lecturer"}
      title="Activities"
      description="Create pantun tasks for students, set a theme and due date, and track progress."
      activeMenu="Activities"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div>
      )}

      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {activities.length} activit{activities.length === 1 ? "y" : "ies"} · {totalStudents} active student
          {totalStudents === 1 ? "" : "s"}
        </p>
        <button
          onClick={openCreate}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700"
        >
          + New Activity
        </button>
      </div>

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : activities.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No activities yet</p>
          <p className="mt-2 text-slate-500">Create the first pantun task for your students.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {activities.map((activity) => {
            const submitted = (activity.awaiting ?? 0) + (activity.reviewed ?? 0);
            const percent = totalStudents ? Math.round((submitted / totalStudents) * 100) : 0;
            const overdue = activity.is_open === 1 && isOverdue(activity.due_date);

            return (
              <article
                key={activity.id}
                className={`flex flex-col rounded-2xl bg-white p-6 shadow-sm ${activity.is_open ? "" : "opacity-70"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">
                      {activity.theme}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">{activity.title}</h2>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      activity.is_open ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {activity.is_open ? "Open" : "Closed"}
                  </span>
                </div>

                {activity.instructions && (
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
                    {activity.instructions}
                  </p>
                )}

                <p className={`mt-3 text-sm font-semibold ${overdue ? "text-red-600" : "text-slate-500"}`}>
                  Due: {formatDue(activity.due_date)}
                  {overdue && " (past due)"}
                </p>

                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs font-semibold text-slate-500">
                    <span>
                      {submitted}/{totalStudents} submitted
                    </span>
                    <span>{percent}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-violet-600" style={{ width: `${Math.min(percent, 100)}%` }} />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                  <div className="rounded-xl bg-slate-50 p-2">
                    <p className="text-lg font-bold text-slate-900">{activity.in_progress ?? 0}</p>
                    <p className="text-xs text-slate-500">Writing</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-2">
                    <p className="text-lg font-bold text-amber-600">{activity.awaiting ?? 0}</p>
                    <p className="text-xs text-slate-500">To review</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-2">
                    <p className="text-lg font-bold text-emerald-600">{activity.reviewed ?? 0}</p>
                    <p className="text-xs text-slate-500">Reviewed</p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    onClick={() => openEdit(activity)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => toggleOpen(activity)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                      activity.is_open ? "bg-amber-500 hover:bg-amber-600" : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {activity.is_open ? "Close" : "Reopen"}
                  </button>
                  {activity.total_pantun === 0 && (
                    <button
                      onClick={() => setDeleteTarget(activity)}
                      className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={saveActivity} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="mb-4 text-xl font-bold text-slate-900">{editId ? "Edit Activity" : "New Activity"}</h2>

            {formError && (
              <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{formError}</div>
            )}

            <label className="mb-1 block text-sm font-semibold text-slate-700">Title</label>
            <input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="e.g. Pantun Budi Week 3"
              maxLength={120}
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required
            />

            <label className="mb-1 block text-sm font-semibold text-slate-700">Theme</label>
            <input
              value={form.theme}
              onChange={(event) => setForm({ ...form, theme: event.target.value })}
              placeholder="e.g. Budi bahasa, Alam, Kasih sayang"
              maxLength={120}
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required
            />

            <label className="mb-1 block text-sm font-semibold text-slate-700">
              Instructions <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              value={form.instructions}
              onChange={(event) => setForm({ ...form, instructions: event.target.value })}
              rows={4}
              placeholder="What should students focus on?"
              className="mb-3 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
            />

            <label className="mb-1 block text-sm font-semibold text-slate-700">
              Due date <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="date"
              value={form.dueDate}
              onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
              className="mb-6 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {isSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="mb-2 text-lg font-bold text-slate-900">Delete activity?</h2>
            <p className="mb-6 text-sm text-slate-600">
              <b>{deleteTarget.title}</b> will be removed permanently.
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

export default LecturerActivities;