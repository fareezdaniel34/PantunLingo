import { useEffect, useState } from "react";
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
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadActivities() {
      try {
        const response = await apiFetch("/api/student/activities");
        const data = await response.json();

        if (!response.ok || !data.success) {
          setErrorMessage(data.message || "Unable to load activities.");
          return;
        }

        setActivities(data.activities);
      } catch {
        setErrorMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadActivities();
  }, []);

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
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : activities.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-lg font-bold text-slate-900">No activities right now</p>
          <p className="mt-2 text-slate-500">
            Your lecturer hasn't posted any tasks yet. You can still write freely in{" "}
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
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
                    {activity.instructions}
                  </p>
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