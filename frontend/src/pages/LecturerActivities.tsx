import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { Link } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type Activity = {
  id: number;
  title: string;
  theme: string;
  instructions: string | null;
  due_date: string | null;
  is_open: number;
  class_names: string | null;
  class_ids: string | null;
  target_students: number;
  in_progress: number | null;
  awaiting: number | null;
  reviewed: number | null;
  total_pantun: number;
};

type ClassOption = { id: number; name: string; student_count: number };

type ActivityStudent = {
  id: number;
  full_name: string;
  email: string;
  is_active: number;
  class_name: string;
  pantun_id: number | null;
  pantun_title: string | null;
  status: "draft" | "submitted" | "reviewed" | null;
  score: number | null;
  submitted_at: string | null;
  is_late: number;
};

type StudentFilter = "all" | "not" | "awaiting" | "reviewed";
type StatusFilter = "all" | "ongoing" | "due" | "closed";

type Form = { title: string; theme: string; instructions: string; dueDate: string; classIds: number[] };

const emptyForm: Form = { title: "", theme: "", instructions: "", dueDate: "", classIds: [] };

function formatDue(value: string | null) {
  if (!value) return "No due date";
  return new Date(value + "T00:00:00").toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// SQLite time is UTC without "Z".
function formatDateTime(value: string | null) {
  if (!value) return "";
  return new Date(value.replace(" ", "T") + "Z").toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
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

function parseClassIds(value: string | null) {
  if (!value) return [];
  return value
    .split(",")
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
}

// Ongoing = open and not past due. Past due = open but due date passed. Closed = closed by lecturer.
function activityStatus(activity: Activity): Exclude<StatusFilter, "all"> {
  if (!activity.is_open) return "closed";
  return isOverdue(activity.due_date) ? "due" : "ongoing";
}

function matchesFilter(student: ActivityStudent, filter: StudentFilter) {
  if (filter === "not") return student.status === null || student.status === "draft";
  if (filter === "awaiting") return student.status === "submitted";
  if (filter === "reviewed") return student.status === "reviewed";
  return true;
}

function StatusPill({ student }: { student: ActivityStudent }) {
  if (student.status === "reviewed") {
    return (
      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
        Reviewed · {student.score}/100
      </span>
    );
  }
  if (student.status === "submitted") {
    return (
      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
        Submitted · Awaiting review
      </span>
    );
  }
  if (student.status === "draft") {
    return (
      <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700">
        Writing · not submitted
      </span>
    );
  }
  return <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-bold text-slate-600">Not submitted</span>;
}

function LecturerActivities() {
  const me = getUser();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  // Page filters
  const [classFilter, setClassFilter] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);

  // Student progress modal
  const [viewActivity, setViewActivity] = useState<Activity | null>(null);
  const [students, setStudents] = useState<ActivityStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentFilter, setStudentFilter] = useState<StudentFilter>("all");

  async function loadAll() {
    try {
      const [activityResponse, classResponse] = await Promise.all([
        apiFetch("/api/lecturer/activities"),
        apiFetch("/api/lecturer/classes"),
      ]);
      const activityData = await activityResponse.json();
      const classData = await classResponse.json();

      if (!activityResponse.ok || !activityData.success) {
        setErrorMessage(activityData.message || "Unable to load activities.");
        return;
      }

      setActivities(activityData.activities);
      setClasses(classData.success ? classData.classes : []);
      setErrorMessage("");
    } catch {
      setErrorMessage("Unable to connect to the backend. Make sure the backend server is running on port 5000.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  }

  async function openStudents(activity: Activity) {
    setViewActivity(activity);
    setStudents([]);
    setStudentFilter("all");
    setIsLoadingStudents(true);

    try {
      const response = await apiFetch(`/api/lecturer/activities/${activity.id}/students`);
      const data = await response.json();

      if (response.ok && data.success) {
        setStudents(data.students);
      } else {
        setErrorMessage(data.message || "Unable to load students.");
        setViewActivity(null);
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
      setViewActivity(null);
    } finally {
      setIsLoadingStudents(false);
    }
  }

  // Buttons inside the card should not open the student list.
  function stop(event: MouseEvent, action: () => void) {
    event.stopPropagation();
    action();
  }

  function openCreate() {
    setEditId(null);
    setForm({ ...emptyForm, classIds: classes.length === 1 ? [classes[0].id] : [] });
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
      classIds: parseClassIds(activity.class_ids),
    });
    setFormError("");
    setShowForm(true);
  }

  function toggleClass(classId: number) {
    setForm((current) => ({
      ...current,
      classIds: current.classIds.includes(classId)
        ? current.classIds.filter((id) => id !== classId)
        : [...current.classIds, classId],
    }));
  }

  async function saveActivity(event: FormEvent) {
    event.preventDefault();

    if (form.classIds.length === 0) {
      setFormError("Please choose at least one class.");
      return;
    }

    setIsSaving(true);
    setFormError("");

    try {
      const response = await apiFetch(editId ? `/api/lecturer/activities/${editId}` : "/api/lecturer/activities", {
        method: editId ? "PUT" : "POST",
        body: JSON.stringify(form),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setFormError(data.message || "Failed to save activity.");
        return;
      }

      setShowForm(false);
      flash(data.message);
      loadAll();
    } catch {
      setFormError("Unable to connect to the backend.");
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleOpen(activity: Activity) {
    try {
      const response = await apiFetch(`/api/lecturer/activities/${activity.id}/status`, { method: "PATCH" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to update activity.");
        return;
      }

      flash(data.message);
      loadAll();
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      const response = await apiFetch(`/api/lecturer/activities/${deleteTarget.id}`, { method: "DELETE" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Failed to delete activity.");
      } else {
        flash(data.message);
        loadAll();
      }
    } catch {
      setErrorMessage("Unable to connect to the backend.");
    } finally {
      setDeleteTarget(null);
    }
  }

  // ----- Page filters -----
  const byClass = activities.filter(
    (activity) => classFilter === "all" || parseClassIds(activity.class_ids).includes(classFilter),
  );
  const statusCounts = {
    all: byClass.length,
    ongoing: byClass.filter((a) => activityStatus(a) === "ongoing").length,
    due: byClass.filter((a) => activityStatus(a) === "due").length,
    closed: byClass.filter((a) => activityStatus(a) === "closed").length,
  };
  const visibleActivities = byClass.filter(
    (activity) => statusFilter === "all" || activityStatus(activity) === statusFilter,
  );

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "ongoing", label: "Ongoing" },
    { key: "due", label: "Past due" },
    { key: "closed", label: "Closed" },
  ];

  // ----- Student modal filters -----
  const counts = {
    all: students.length,
    not: students.filter((s) => matchesFilter(s, "not")).length,
    awaiting: students.filter((s) => matchesFilter(s, "awaiting")).length,
    reviewed: students.filter((s) => matchesFilter(s, "reviewed")).length,
  };
  const filteredStudents = students.filter((s) => matchesFilter(s, studentFilter));

  const filterTabs: { key: StudentFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "not", label: "Not submitted" },
    { key: "awaiting", label: "Awaiting review" },
    { key: "reviewed", label: "Reviewed" },
  ];

  return (
    <DashboardLayout
      role="Lecturer"
      name={me?.fullName ?? "Lecturer"}
      title="Activities"
      description="Create pantun tasks for your classes, set a theme and due date, and track progress."
      activeMenu="Activities"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div>
      )}
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      {!isLoading && classes.length === 0 && (
        <div className="mb-6 rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">
          You have no classes yet.{" "}
          <Link to="/lecturer/classes" className="underline">
            Create a class
          </Link>{" "}
          first, then assign activities to it.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Showing {visibleActivities.length} of {activities.length} activit{activities.length === 1 ? "y" : "ies"} ·
          click a card to see who has submitted
        </p>
        <button
          onClick={openCreate}
          disabled={classes.length === 0}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + New Activity
        </button>
      </div>

      {activities.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <label className="text-sm font-semibold text-slate-700">Class</label>
          <select
            value={classFilter}
            onChange={(event) =>
              setClassFilter(event.target.value === "all" ? "all" : Number(event.target.value))
            }
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500"
          >
            <option value="all">All classes</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

          <div className="flex flex-wrap gap-2">
            {statusTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === tab.key
                    ? tab.key === "due"
                      ? "bg-red-500 text-white"
                      : "bg-violet-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label} ({statusCounts[tab.key]})
              </button>
            ))}
          </div>

          {(classFilter !== "all" || statusFilter !== "all") && (
            <button
              onClick={() => {
                setClassFilter("all");
                setStatusFilter("all");
              }}
              className="ml-auto text-xs font-semibold text-violet-700 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : activities.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No activities yet</p>
          <p className="mt-2 text-slate-500">Create the first pantun task for your students.</p>
        </div>
      ) : visibleActivities.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No activities match these filters</p>
          <p className="mt-2 text-slate-500">Try another class or status.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {visibleActivities.map((activity) => {
            const submitted = (activity.awaiting ?? 0) + (activity.reviewed ?? 0);
            const target = activity.target_students ?? 0;
            const percent = target ? Math.round((submitted / target) * 100) : 0;
            const status = activityStatus(activity);

            return (
              <article
                key={activity.id}
                onClick={() => openStudents(activity)}
                className={`flex cursor-pointer flex-col rounded-2xl bg-white p-6 shadow-sm ring-violet-300 transition hover:shadow-md hover:ring-2 ${
                  activity.is_open ? "" : "opacity-70"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">{activity.theme}</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">{activity.title}</h2>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      status === "ongoing"
                        ? "bg-emerald-100 text-emerald-700"
                        : status === "due"
                          ? "bg-red-100 text-red-700"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {status === "ongoing" ? "Ongoing" : status === "due" ? "Past due" : "Closed"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {activity.class_names ? (
                    activity.class_names.split(", ").map((name) => (
                      <span key={name} className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">
                        {name}
                      </span>
                    ))
                  ) : (
                    <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
                      No class assigned. Click Edit to choose one.
                    </span>
                  )}
                </div>

                {activity.instructions && (
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{activity.instructions}</p>
                )}

                <p className={`mt-3 text-sm font-semibold ${status === "due" ? "text-red-600" : "text-slate-500"}`}>
                  Due: {formatDue(activity.due_date)}
                </p>

                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs font-semibold text-slate-500">
                    <span>
                      {submitted}/{target} submitted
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

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <span className="text-xs font-semibold text-violet-700">View students →</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={(event) => stop(event, () => openEdit(activity))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      onClick={(event) => stop(event, () => toggleOpen(activity))}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                        activity.is_open ? "bg-amber-500 hover:bg-amber-600" : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      {activity.is_open ? "Close" : "Reopen"}
                    </button>
                    {activity.total_pantun === 0 && (
                      <button
                        onClick={(event) => stop(event, () => setDeleteTarget(activity))}
                        className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {viewActivity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setViewActivity(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">{viewActivity.theme}</p>
                <h2 className="text-xl font-bold text-slate-900">{viewActivity.title}</h2>
                <p className="text-sm text-slate-500">
                  {viewActivity.class_names ?? "No class"} · Due {formatDue(viewActivity.due_date)}
                </p>
              </div>
              <button
                onClick={() => setViewActivity(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStudentFilter(tab.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    studentFilter === tab.key
                      ? "bg-violet-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label} ({counts[tab.key]})
                </button>
              ))}
            </div>

            <div className="overflow-y-auto">
              {isLoadingStudents ? (
                <p className="py-8 text-center text-slate-500">Loading…</p>
              ) : students.length === 0 ? (
                <p className="py-8 text-center text-slate-500">No students in the assigned classes yet.</p>
              ) : filteredStudents.length === 0 ? (
                <p className="py-8 text-center text-slate-500">No students in this filter.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filteredStudents.map((student) => (
                    <li key={student.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {student.full_name}
                          {student.is_active === 0 && (
                            <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                              Inactive
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          {student.class_name} · {student.email}
                        </p>
                        {student.submitted_at && (
                          <p className="text-xs text-slate-400">
                            Submitted {formatDateTime(student.submitted_at)}
                            {student.is_late === 1 && <span className="font-bold text-red-600"> · Late</span>}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <StatusPill student={student} />
                        {student.status === "submitted" && (
                          <Link
                            to="/lecturer/review"
                            className="rounded-lg bg-violet-600 px-3 py-1 text-xs font-bold text-white hover:bg-violet-700"
                          >
                            Review
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={saveActivity}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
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

            <label className="mb-1 block text-sm font-semibold text-slate-700">Classes</label>
            <div className="mb-3 space-y-2 rounded-xl border border-slate-200 p-3">
              {classes.map((item) => (
                <label key={item.id} className="flex cursor-pointer items-center gap-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.classIds.includes(item.id)}
                    onChange={() => toggleClass(item.id)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  <span className="font-semibold">{item.name}</span>
                  <span className="text-slate-400">
                    ({item.student_count} student{item.student_count === 1 ? "" : "s"})
                  </span>
                </label>
              ))}
            </div>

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