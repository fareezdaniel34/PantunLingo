import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type StudentActivity = {
  id: number;
  title: string;
  theme: string;
  instructions: string | null;
  due_date: string | null;
  is_open: number;
  lecturer_name: string;
  my_pantun_id: number | null;
  my_status: "draft" | "submitted" | "reviewed" | null;
  my_score: number | null;
  is_late: number;
};

type MyClass = { id: number; name: string; lecturer_name: string } | null;

function formatDue(value: string | null) {
  if (!value) return "No due date";
  return new Date(value + "T00:00:00").toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function daysLeft(value: string | null) {
  if (!value) return null;
  const due = new Date(value + "T23:59:59");
  return Math.ceil((due.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

function StudentActivities() {
  const me = getUser();
  const [activities, setActivities] = useState<StudentActivity[]>([]);
  const [myClass, setMyClass] = useState<MyClass>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [isJoining, setIsJoining] = useState(false);

  async function loadActivities() {
    try {
      const response = await apiFetch("/api/student/activities");
      const data = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to load activities.");
        return;
      }

      setActivities(data.activities);
      setMyClass(data.myClass);
      setErrorMessage("");
    } catch {
      setErrorMessage("Unable to connect to the backend. Make sure the backend server is running on port 5000.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadActivities();
  }, []);

  async function joinClass(event: FormEvent) {
    event.preventDefault();
    setIsJoining(true);
    setJoinError("");

    try {
      const response = await apiFetch("/api/student/class/join", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setJoinError(data.message || "Unable to join class.");
        return;
      }

      setCode("");
      setNotice(data.message);
      setTimeout(() => setNotice(""), 3000);
      loadActivities();
    } catch {
      setJoinError("Unable to connect to the backend.");
    } finally {
      setIsJoining(false);
    }
  }

  function renderAction(activity: StudentActivity) {
    if (activity.my_status === "reviewed") {
      return (
        <Link
          to="/student/submissions"
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
        >
          Score {activity.my_score}/100 · View feedback
        </Link>
      );
    }

    if (activity.my_status === "submitted") {
      return (
        <Link
          to="/student/submissions"
          className="rounded-xl bg-amber-100 px-4 py-2 text-sm font-bold text-amber-700 hover:bg-amber-200"
        >
          Submitted · Awaiting review
        </Link>
      );
    }

    if (activity.my_status === "draft") {
      return activity.is_open ? (
        <Link
          to="/student/drafts"
          className="rounded-xl bg-violet-100 px-4 py-2 text-sm font-bold text-violet-700 hover:bg-violet-200"
        >
          Continue in My Drafts
        </Link>
      ) : (
        <span className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-500">
          Closed before you submitted
        </span>
      );
    }

    return activity.is_open ? (
      <Link
        to={`/student/write-pantun?activity=${activity.id}`}
        className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700"
      >
        Write pantun
      </Link>
    ) : null;
  }

  return (
    <DashboardLayout
      role="Student"
      name={me?.fullName ?? "Student"}
      title="Activities"
      description="Pantun tasks from your lecturer. Write one pantun for each activity."
      activeMenu="Activities"
    >
      {notice && (
        <div className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div>
      )}
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      {!isLoading &&
        (myClass ? (
          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
            <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-violet-800">
              My class
            </span>
            <p className="font-bold text-slate-900">{myClass.name}</p>
            <p className="text-sm text-slate-500">Lecturer: {myClass.lecturer_name}</p>
          </div>
        ) : (
          <form onSubmit={joinClass} className="mb-6 rounded-2xl border-2 border-dashed border-violet-300 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">Join your class</h2>
            <p className="mt-1 text-sm text-slate-600">
              Enter the 6-character code from your lecturer to see your class activities.
            </p>

            {joinError && (
              <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{joinError}</div>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                placeholder="e.g. K7M2QD"
                maxLength={6}
                className="w-48 rounded-xl border border-slate-300 px-4 py-2 font-mono text-lg tracking-[0.3em] outline-none focus:border-violet-500"
                required
              />
              <button
                type="submit"
                disabled={isJoining || code.length !== 6}
                className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {isJoining ? "Joining…" : "Join class"}
              </button>
            </div>
          </form>
        ))}

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : activities.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No activities right now</p>
          <p className="mt-2 text-slate-500">
            {myClass ? "Your lecturer hasn't posted any tasks yet." : "Join a class to see its activities."} You can
            still write freely in{" "}
            <Link to="/student/write-pantun" className="font-semibold text-violet-700 hover:underline">
              Write Pantun
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {activities.map((activity) => {
            const left = daysLeft(activity.due_date);
            const notSubmitted = activity.my_status === null || activity.my_status === "draft";

            let dueColor = "text-slate-500";
            if (activity.is_open && notSubmitted && left !== null) {
              if (left < 0) dueColor = "text-red-600";
              else if (left <= 2) dueColor = "text-amber-600";
            }

            return (
              <article
                key={activity.id}
                className={`flex flex-col rounded-2xl bg-white p-6 shadow-sm ${activity.is_open ? "" : "opacity-70"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">{activity.theme}</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">{activity.title}</h2>
                    <p className="text-xs text-slate-400">by {activity.lecturer_name}</p>
                  </div>
                  {!activity.is_open && (
                    <span className="shrink-0 rounded-full bg-slate-200 px-3 py-1 text-xs font-bold text-slate-600">
                      Closed
                    </span>
                  )}
                </div>

                {activity.instructions && (
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{activity.instructions}</p>
                )}

                <p className={`mt-3 text-sm font-semibold ${dueColor}`}>
                  Due: {formatDue(activity.due_date)}
                  {activity.is_open && notSubmitted && left !== null && (
                    <>
                      {left < 0 && " · past due (late submissions are flagged)"}
                      {left === 0 && " · due today"}
                      {left > 0 && ` · ${left} day${left === 1 ? "" : "s"} left`}
                    </>
                  )}
                  {activity.is_late === 1 && <span className="ml-2 text-red-600">· submitted late</span>}
                </p>

                <div className="mt-auto flex justify-end pt-5">{renderAction(activity)}</div>
              </article>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}

export default StudentActivities;