import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import { checkPantun, useRubric } from "../components/pantunCheck";
import { apiFetch, getUser } from "../auth";

type Version = {
  id: number;
  title: string;
  line_1: string;
  line_2: string;
  line_3: string;
  line_4: string;
  created_at: string;
};

function getLines(version: Version) {
  return [version.line_1, version.line_2, version.line_3, version.line_4];
}

// SQLite time is UTC without "Z".
function formatDateTime(value: string) {
  return new Date(value.replace(" ", "T") + "Z").toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Highlights words that are not in the same line of the other version.
function ChangedText({ text, other, color }: { text: string; other: string; color: string }) {
  const otherWords = other.split(/\s+/);

  return (
    <>
      {text.split(/\s+/).map((word, index) => (
        <span key={index}>
          {otherWords.includes(word) ? word : <mark className={`rounded px-1 ${color}`}>{word}</mark>}{" "}
        </span>
      ))}
    </>
  );
}

function StudentDraftHistory() {
  const me = getUser();
  const { draftId } = useParams(); const rubric = useRubric();  const [versions, setVersions] = useState<Version[]>([]);
  const [draftTitle, setDraftTitle] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [leftIndex, setLeftIndex] = useState(0);
  const [rightIndex, setRightIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadVersions() {
      try {
        const response = await apiFetch(`/api/drafts/${draftId}/versions`);
        const data = await response.json();

        if (!response.ok || !data.success) {
          setErrorMessage(data.message || "Unable to load draft history.");
          return;
        }

        const last = data.versions.length - 1;
        setVersions(data.versions);
        setDraftTitle(data.draft.title);
        setIsDraft(data.draft.status === "draft");
        setLeftIndex(Math.max(last - 1, 0));
        setRightIndex(Math.max(last, 0));
        setErrorMessage("");
      } catch {
        setErrorMessage("Unable to load draft history. Make sure the backend is running and was restarted.");
      } finally {
        setIsLoading(false);
      }
    }

    loadVersions();
  }, [draftId]);

  const left = versions[leftIndex];
  const right = versions[rightIndex];

  function renderSide(
    version: Version,
    other: Version,
    index: number,
    setIndex: (value: number) => void,
    label: string,
    color: string,
  ) {
    const otherLines = getLines(other);

    return (
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <label className="text-sm font-semibold text-slate-700">
            {label}
            <select
              value={index}
              onChange={(event) => setIndex(Number(event.target.value))}
              className="ml-3 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500"
            >
              {versions.map((item, i) => (
                <option key={item.id} value={i}>
                  Version {i + 1}
                </option>
              ))}
            </select>
          </label>
          <span className="text-xl font-bold text-violet-700">{checkPantun(getLines(version), rubric).total}/100</span>
        </div>

        <p className="mt-2 text-xs text-slate-400">{formatDateTime(version.created_at)}</p>
        <h2 className="mt-4 text-lg font-bold text-slate-900">
          <ChangedText text={version.title} other={other.title} color={color} />
        </h2>

        <div className="mt-3 space-y-2">
          {getLines(version).map((line, i) => (
            <p key={i} className="rounded-xl bg-slate-50 p-3 text-slate-700">
              <span className="mr-2 text-xs font-bold text-slate-400">{i + 1}</span>
              <ChangedText text={line} other={otherLines[i]} color={color} />
            </p>
          ))}
        </div>
      </section>
    );
  }

  return (
    <DashboardLayout
      role="Student"
      name={me?.fullName ?? "Student"}
      title="Draft History"
      description="Compare versions of your pantun and see how your practice score changed."
      activeMenu="My Drafts"
    >
      {errorMessage && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorMessage}</div>
      )}

      {isLoading ? (
        <p className="text-slate-500">Loading…</p>
      ) : left && right ? (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold text-slate-700">
              {draftTitle} · {versions.length} version{versions.length === 1 ? "" : "s"}
            </p>
            <Link
              to={isDraft ? `/student/write-pantun?draftId=${draftId}` : "/student/submissions"}
              className="text-sm font-semibold text-violet-700 hover:underline"
            >
              {isDraft ? "← Back to editor" : "← Back to Submissions"}
            </Link>
          </div>

          {versions.length === 1 ? (
            <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
              <p className="text-lg font-bold text-slate-900">Only one version so far</p>
              <p className="mt-2 text-slate-500">Edit and update your draft, then come back to compare.</p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {renderSide(left, right, leftIndex, setLeftIndex, "Before", "bg-red-100 text-red-800")}
              {renderSide(right, left, rightIndex, setRightIndex, "After", "bg-emerald-100 text-emerald-800")}
            </div>
          )}
        </>
      ) : null}
    </DashboardLayout>
  );
}

export default StudentDraftHistory;