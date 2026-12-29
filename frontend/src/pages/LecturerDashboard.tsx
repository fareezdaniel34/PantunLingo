import { useEffect, useState } from "react";
import { Link } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { checkPantun, useRubric } from "../components/pantunCheck";
import type { Rubric } from "../components/pantunCheck";
import { apiFetch, getUser } from "../auth";

type Stats = {
  awaiting: number;
  reviewed: number;
  students: number;
  averageScore: number | null;
};

type AwaitingItem = {
  id: number;
  title: string;
  rhyme_pattern: string;
  submitted_at: string | null;
  updated_at: string;
  student_name: string;
};

type Submission = {
  id: number;
  line_1: string;
  line_2: string;
  line_3: string;
  line_4: string;
  class_name: string | null;
};

const MISTAKES = [
  "Lines 1 and 3 do not rhyme",
  "Lines 2 and 4 do not rhyme",
  "Same rhyme on all lines (AAAA)",
  "Has a line that is too short",
  "Has a line that is too long",
];

// One true/false per item in MISTAKES, in the same order.
function findMistakes(item: Submission, rubric: Rubric) {
  const { endings, syllables } = checkPantun(
    [item.line_1, item.line_2, item.line_3, item.line_4],
    rubric,
  );
  const aMatch = endings[0] === endings[2];
  const bMatch = endings[1] === endings[3];

  return [
    !aMatch,
    !bMatch,
    aMatch && bMatch && endings[0] === endings[1],
    syllables.some((count) => count < rubric.minSyllables),
    syllables.some((count) => count > rubric.maxSyllables),
  ];
}

function formatDate(dateValue: string | null) {
  if (!dateValue) {
    return "-";
  }

  const date = new Date(`${dateValue.replace(" ", "T")}Z`);

  if (Number.isNaN(date.getTime())) {
    return dateValue;
  }

  return new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function LecturerDashboard() {
  const me = getUser();
  const rubric = useRubric();
  const [stats, setStats] = useState<Stats | null>(null);
  const [awaitingList, setAwaitingList] = useState<AwaitingItem[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [className, setClassName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      try {
        setIsLoading(true);
        setErrorMessage("");

        const [statsResponse, submissionsResponse] = await Promise.all([
          apiFetch("/api/lecturer/stats"),
          apiFetch("/api/lecturer/submissions"),
        ]);
        const statsData = await statsResponse.json();
        const submissionsData = await submissionsResponse.json();

        if (!statsResponse.ok || !submissionsResponse.ok) {
          setErrorMessage(
            statsData.message || submissionsData.message || "Unable to load the dashboard.",
          );
          return;
        }

        setStats(statsData.stats);
        setAwaitingList(statsData.awaitingList);
        setSubmissions(submissionsData.submissions);
      } catch {
        setErrorMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadDashboard();
  }, []);

  const cards = [
    { label: "Awaiting review", value: stats?.awaiting ?? 0, color: "text-amber-600" },
    { label: "Reviewed", value: stats?.reviewed ?? 0, color: "text-emerald-600" },
    { label: "Students", value: stats?.students ?? 0, color: "text-slate-900" },
    {
      label: "Average score",
      value: stats?.averageScore !== null && stats?.averageScore !== undefined ? `${stats.averageScore}` : "-",
      color: "text-violet-700",
    },
  ];

  const classNames = Array.from(
    new Set(submissions.flatMap((item) => (item.class_name ? [item.class_name] : []))),
  ).sort();
  const results = submissions
    .filter((item) => !className || item.class_name === className)
    .map((item) => findMistakes(item, rubric));
  const total = results.length;
  const noMistakes = results.filter((result) => !result.includes(true)).length;
  const bars = MISTAKES.map((label, index) => {
    const count = results.filter((result) => result[index]).length;
    return { label, count, percent: total ? Math.round((count / total) * 100) : 0 };
  }).sort((a, b) => b.count - a.count);

  return (
    <DashboardLayout
      role="Lecturer"
      name={me?.fullName ?? "Lecturer"}
      title="Dashboard"
      description="Overview of student submissions and your review progress."
      activeMenu="Dashboard"
    >
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">{card.label}</p>
            <p className={`mt-2 text-3xl font-bold ${card.color}`}>
              {isLoading ? "…" : card.value}
            </p>
          </div>
        ))}
      </div>

      {!isLoading && !errorMessage && (
        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Common mistakes</h2>
              <p className="mt-1 text-sm text-slate-500">
                Submitted pantun with each mistake. One pantun can have more than one.
              </p>
            </div>
            <select
              aria-label="Filter common mistakes by class"
              value={className}
              onChange={(event) => setClassName(event.target.value)}
              className="w-fit rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-violet-500"
            >
              <option value="">All classes</option>
              {classNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {total === 0 ? (
            <p className="py-10 text-center text-slate-600">No submitted pantun yet.</p>
          ) : (
            <>
              <ul className="mt-5 space-y-4">
                {bars.map((bar) => (
                  <li key={bar.label} title={`${bar.label}: ${bar.count} of ${total} pantun`}>
                    <div className="flex justify-between gap-4 text-sm">
                      <span className="font-semibold text-slate-700">{bar.label}</span>
                      <span className="text-slate-600">
                        {bar.count} of {total} ({bar.percent}%)
                      </span>
                    </div>
                    <div className="mt-1 h-3 rounded-r bg-slate-100">
                      <div className="h-3 rounded-r bg-violet-600" style={{ width: `${bar.percent}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm text-slate-600">
                {noMistakes} of {total} pantun have none of these mistakes.
              </p>
            </>
          )}
        </section>
      )}

      <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Waiting for your review
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Oldest submissions first.
            </p>
          </div>
          <Link
            to="/lecturer/review"
            className="w-fit rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-violet-800"
          >
            Open Review Submissions
          </Link>
        </div>

        {!isLoading && !errorMessage && awaitingList.length === 0 && (
          <p className="py-10 text-center text-slate-600">
            All caught up. No pantun is waiting for review.
          </p>
        )}

        <ul className="divide-y divide-slate-100">
          {awaitingList.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-semibold text-slate-900">{item.title}</p>
                <p className="text-sm text-slate-500">
                  {item.student_name} · {formatDate(item.submitted_at ?? item.updated_at)}
                </p>
              </div>
              <span className="w-fit rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">
                {item.rhyme_pattern}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </DashboardLayout>
  );
}

export default LecturerDashboard;