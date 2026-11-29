import { useEffect, useState, type FormEvent } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type ClassItem = {
  id: number;
  name: string;
  join_code: string;
  created_at: string;
  student_count: number;
  activity_count: number;
};

type ClassStudent = {
  id: number;
  full_name: string;
  email: string;
  is_active: number;
};

function LecturerClasses() {
  const me = getUser();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  // Create / rename modal
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [className, setClassName] = useState("");
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Students modal
  const [viewClass, setViewClass] = useState<ClassItem | null>(null);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ClassItem | null>(null);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  }

  async function loadClasses() {
    try {
      const response = await apiFetch("/api/lecturer/classes");
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load classes.");
        return;
      }

      setClasses(data.classes);
      setErrorMessage("");
    } catch {
      setErrorMessage("Unable to connect to the backend. Make sure the backend server is running on port 5000.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadClasses();
  }, []);

  function openCreate() {
    setEditId(null);
    setClassName("");
    setFormError("");
    setShowForm(true);
  }

  function openRename(item: ClassItem) {
    setEditId(item.id);
    setClassName(item.name);
    setFormError("");
    setShowForm(true);
  }

  async function saveClass(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setFormError("");

    try {
      const response = await apiFetch(editId ? `/api/lecturer/classes/${editId}` : "/api/lecturer/classes", {
        method: editId ? "PUT" : "POST",
        body: JSON.stringify({ name: className }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setFormError(data.message || "Failed to save class.");
        return;
      }

      setShowForm(false);
      flash(data.message);
      loadClasses();
    } catch {
      setFormError("Unable to connect to the backend.");
    } finally {
      setIsSaving(false);
    }
  }

  async function newCode(item: ClassItem) {
    try {
      const response = await apiFetch(`/api/lecturer/classes/${item.id}/code`, { method: "PATCH" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to generate a new code.");
        return;
      }

      flash(`New code for ${item.name}: ${data.class.join_code}`);
      loadClasses();
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      flash(`Code ${code} copied.`);
    } catch {
      flash(`Code: ${code}`);
    }
  }

  async function openStudents(item: ClassItem) {
    setViewClass(item);
    setStudents([]);
    setIsLoadingStudents(true);

    try {
      const response = await apiFetch(`/api/lecturer/classes/${item.id}/students`);
      const data = await response.json();

      if (response.ok && data.success) {
        setStudents(data.students);
      } else {
        setErrorMessage(data.message || "Unable to load students.");
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setIsLoadingStudents(false);
    }
  }

  async function removeStudent(student: ClassStudent) {
    if (!viewClass) return;
    if (!window.confirm(`Remove ${student.full_name} from ${viewClass.name}?`)) return;

    try {
      const response = await apiFetch(`/api/lecturer/classes/${viewClass.id}/students/${student.id}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to remove student.");
        return;
      }

      setStudents((list) => list.filter((item) => item.id !== student.id));
      flash(data.message);
      loadClasses();
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      const response = await apiFetch(`/api/lecturer/classes/${deleteTarget.id}`, { method: "DELETE" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to delete class.");
      } else {
        flash(data.message);
        loadClasses();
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
      title="Classes"
      description="Create a class, share its join code with students, and manage who is in it."
      activeMenu="Classes"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div>
      )}
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {classes.length} class{classes.length === 1 ? "" : "es"} ·{" "}
          {classes.reduce((sum, item) => sum + item.student_count, 0)} students
        </p>
        <button
          onClick={openCreate}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700"
        >
          + New Class
        </button>
      </div>

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : classes.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No classes yet</p>
          <p className="mt-2 text-slate-500">
            Create a class, then give the join code to your students. They enter it on their Activities page.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((item) => (
            <article key={item.id} className="flex flex-col rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold text-slate-900">{item.name}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {item.student_count} student{item.student_count === 1 ? "" : "s"} · {item.activity_count} activit
                {item.activity_count === 1 ? "y" : "ies"}
              </p>

              <div className="mt-5 rounded-xl bg-violet-50 p-4 text-center">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">Join code</p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] text-violet-900">{item.join_code}</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={() => copyCode(item.join_code)}
                    className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                  >
                    Copy
                  </button>
                  <button
                    onClick={() => newCode(item)}
                    title="Old code will stop working. Students already in the class stay."
                    className="rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                  >
                    New code
                  </button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  onClick={() => openStudents(item)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Students
                </button>
                <button
                  onClick={() => openRename(item)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Rename
                </button>
                {item.student_count === 0 && (
                  <button
                    onClick={() => setDeleteTarget(item)}
                    className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                  >
                    Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={saveClass} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="mb-4 text-xl font-bold text-slate-900">{editId ? "Rename Class" : "New Class"}</h2>

            {formError && (
              <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{formError}</div>
            )}

            <label className="mb-1 block text-sm font-semibold text-slate-700">Class name</label>
            <input
              value={className}
              onChange={(event) => setClassName(event.target.value)}
              placeholder="e.g. CS2305A"
              maxLength={60}
              className="mb-6 w-full rounded-xl border border-slate-200 px-4 py-2 outline-none focus:border-violet-500"
              required
              autoFocus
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

      {viewClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{viewClass.name}</h2>
                <p className="text-sm text-slate-500">Join code: {viewClass.join_code}</p>
              </div>
              <button
                onClick={() => setViewClass(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="overflow-y-auto">
              {isLoadingStudents ? (
                <p className="py-6 text-center text-slate-500">Loading…</p>
              ) : students.length === 0 ? (
                <p className="py-6 text-center text-slate-500">No students yet. Share the join code.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {students.map((student) => (
                    <li key={student.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {student.full_name}
                          {student.is_active === 0 && (
                            <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                              Inactive
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-slate-500">{student.email}</p>
                      </div>
                      <button
                        onClick={() => removeStudent(student)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="mb-2 text-lg font-bold text-slate-900">Delete class?</h2>
            <p className="mb-6 text-sm text-slate-600">
              <b>{deleteTarget.name}</b> will be removed and unlinked from its activities.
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

export default LecturerClasses;