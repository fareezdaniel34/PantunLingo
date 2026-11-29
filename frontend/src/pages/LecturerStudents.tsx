import { useEffect, useState } from "react";
import { Link } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

type StudentRow = {
  id: number;
  full_name: string;
  email: string;
  is_active: number;
  drafts: number;
  awaiting: number;
  reviewed: number;
  average_score: number | null;
  last_activity: string | null;
};

type StudentPantun = {
  id: number;
  title: string;
  line_1: string;
  line_2: string;
  line_3: string;
  line_4: string;
  rhyme_pattern: string;
  status: "submitted" | "reviewed";
  score: number | null;
  feedback: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
};

// SQLite stores UTC like "2026-11-29 03:15:00". Show local date.
function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value.replace(" ", "T") + "Z").toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function scoreColor(score: number | null) {
  if (score === null) return "text-slate-400";
  if (score >= 80) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-600";
}

function LecturerStudents() {
  const me = getUser();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [selected, setSelected] = useState<StudentRow | null>(null);
  const [pantun, setPantun] = useState<StudentPantun[]>([]);
  const [isLoadingPantun, setIsLoadingPantun] = useState(false);
  const [pantunError, setPantunError] = useState("");

  useEffect(() => {
    async function loadStudents() {
      try {
        const response = await apiFetch("/api/lecturer/students");
        const data = await response.json();

        if (!response.ok || !data.success) {
          setErrorMessage(data.message || "Unable to load students.");
          return;
        }

        setStudents(data.students);
      } catch {
        setErrorMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadStudents();
  }, []);

  async function openStudent(student: StudentRow) {
    setSelected(student);
    setPantun([]);
    setPantunError("");
    setIsLoadingPantun(true);

    try {
      const response = await apiFetch(`/api/lecturer/students/${student.id}/pantun`);
      const data = await response.json();

      if (!response.ok || !data.success) {
        setPantunError(data.message || "Unable to load this student's pantun.");
        return;
      }

      setPantun(data.pantun);
    } catch {
      setPantunError("Unable to connect to the backend.");
    } finally {
      setIsLoadingPantun(false);
    }
  }

  const filtered = students.filter((student) => {
    const query = search.toLowerCase();
    return (
      student.full_name.toLowerCase().includes(query) ||
      student.email.toLowerCase().includes(query)
    );
  });

  return (
    <DashboardLayout
      role="Lecturer"
      name={me?.fullName ?? "Lecturer"}
      title="Students"
      description="See each student's progress and read their submitted pantun."
      activeMenu="Students"
    >
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or email..."
          className="w-64 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500"
        />
        <p className="text-sm text-slate-500">
          {students.length} student{students.length === 1 ? "" : "s"}
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Student</th>
              <th className="px-5 py-3 text-center font-semibold">Drafts</th>
              <th className="px-5 py-3 text-center font-semibold">Awaiting</th>
              <th className="px-5 py-3 text-center font-semibold">Reviewed</th>
              <th className="px-5 py-3 text-center font-semibold">Avg score</th>
              <th className="px-5 py-3 font-semibold">Last activity</th>
              <th className="px-5 py-3 text-right font-semibold">Pantun</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                  Loading…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                  No students found.
                </td>
              </tr>
            ) : (
              filtered.map((student) => (
                <tr
                  key={student.id}
                  className={`border-t border-slate-100 ${student.is_active ? "text-slate-800" : "text-slate-400"}`}
                >
                  <td className="px-5 py-3">
                    <p className="font-semibold">
                      {student.full_name}
                      {!student.is_active && (
                        <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-600">
                          Inactive
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{student.email}</p>
                  </td>
                  <td className="px-5 py-3 text-center">{student.drafts}</td>
                  <td className="px-5 py-3 text-center">
                    {student.awaiting > 0 ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                        {student.awaiting}
                      </span>
                    ) : (
                      0
                    )}
                  </td>
                  <td className="px-5 py-3 text-center">{student.reviewed}</td>
                  <td className={`px-5 py-3 text-center font-bold ${scoreColor(student.average_score)}`}>
                    {student.average_score ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                    {formatDate(student.last_activity)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => openStudent(student)}
                      disabled={student.awaiting + student.reviewed === 0}
                      className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-slate-400">
        Drafts are counted but stay private until the student submits them.
      </p>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setSelected(null)}
        >
          <section
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 p-6">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.18em] text-violet-700">Student</p>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">{selected.full_name}</h2>
                <p className="text-sm text-slate-500">{selected.email}</p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-100"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {isLoadingPantun && <p className="text-slate-500">Loading…</p>}

              {pantunError && (
                <div className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{pantunError}</div>
              )}

              {!isLoadingPantun && !pantunError && pantun.length === 0 && (
                <p className="text-slate-500">No submitted pantun yet.</p>
              )}

              {pantun.map((item) => (
                <article key={item.id} className="rounded-xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{item.title}</h3>
                      <p className="text-xs text-slate-500">
                        Rhyme {item.rhyme_pattern} · Submitted {formatDate(item.submitted_at)}
                      </p>
                    </div>
                    {item.status === "reviewed" ? (
                      <span className={`text-2xl font-bold ${scoreColor(item.score)}`}>{item.score}/100</span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                        Awaiting review
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-0.5 italic leading-7 text-slate-700">
                    <p>{item.line_1}</p>
                    <p>{item.line_2}</p>
                    <p>{item.line_3}</p>
                    <p>{item.line_4}</p>
                  </div>

                  {item.status === "reviewed" && item.feedback && (
                    <div className="mt-3 rounded-lg bg-violet-50 p-3 text-sm text-slate-700">
                      <span className="font-semibold text-violet-700">Feedback: </span>
                      {item.feedback}
                    </div>
                  )}

                  {item.status === "submitted" && (
                    <Link
                      to="/lecturer/review"
                      className="mt-3 inline-block text-sm font-semibold text-violet-700 hover:underline"
                    >
                      Go to Review Submissions →
                    </Link>
                  )}
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}

export default LecturerStudents;