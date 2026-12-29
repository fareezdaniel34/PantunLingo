import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import DashboardLayout from "../components/DashboardLayout";
import PantunCheck, { rhymeEnding } from "../components/pantunCheck";
import { apiFetch, getUser } from "../auth";

type ActivityInfo = {
  id: number;
  title: string;
  theme: string;
  instructions: string | null;
  due_date: string | null;
  is_open: number;
};

// Keep these lists the same as in backend/server.js.
const THEMES = ["Alam", "Nasihat", "Budi", "Kasih Sayang", "Pendidikan", "Budaya", "Jenaka"];
const LEVELS = [
  { value: "Beginner", help: "Hints for every line and live feedback." },
  { value: "Intermediate", help: "Live feedback without hints." },
  { value: "Advanced", help: "Write on your own, then click Check Pantun." },
];

function getHint(index: number, endings: string[]) {
  if (index === 0) return "Set the scene with nature or daily life.";
  if (index === 1) return "Continue the scene. Use a different ending from line 1.";

  const target = endings[index - 2];
  const start = index === 2 ? "Start your message." : "Finish your message.";
  return target === "-"
    ? `${start} It must rhyme with line ${index - 1}.`
    : `${start} End with a word that rhymes with "-${target}", like line ${index - 1}.`;
}

function formatDue(value: string | null) {
  if (!value) return "No due date";
  return new Date(value + "T00:00:00").toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// Same ending = same letter. A new ending gets the next letter.
function getRhymeLabels(endings: string[]) {
  const seen: string[] = [];

  return endings.map((ending) => {
    if (ending === "-") return "";
    if (!seen.includes(ending)) seen.push(ending);
    return "ABCD"[seen.indexOf(ending)];
  });
}

function labelColor(label: string) {
  if (label === "A") return "bg-violet-100 text-violet-800";
  if (label === "B") return "bg-blue-100 text-blue-800";
  if (label === "C") return "bg-amber-100 text-amber-800";
  if (label === "D") return "bg-rose-100 text-rose-800";
  return "bg-slate-100 text-slate-500";
}

function StudentPantunEditor() {
  const me = getUser();
  const [searchParams, setSearchParams] = useSearchParams();
  const draftId = searchParams.get("draftId");
  const activityParam = searchParams.get("activity");

  const [title, setTitle] = useState("");
  const [lines, setLines] = useState(["", "", "", ""]);
  const [theme, setTheme] = useState("");
  const [level, setLevel] = useState("Beginner");
  const [isChecked, setIsChecked] = useState(false);
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingDraft, setIsLoadingDraft] = useState(Boolean(draftId));
  const [isLocked, setIsLocked] = useState(false);
  const [activity, setActivity] = useState<ActivityInfo | null>(null);

  const endings = lines.map((line) => rhymeEnding(line) || "-");
  const rhymeLabels = getRhymeLabels(endings);
  const allLinesCompleted = lines.every((line) => line.trim().length > 0);
  const followsAbabPattern = rhymeLabels.join("-") === "A-B-A-B";
  const showFeedback = level !== "Advanced" || isChecked || isLocked;

  // Plain "Write Pantun" always starts with a blank editor.
  useEffect(() => {
    if (draftId || activityParam) {
      return;
    }

    setTitle("");
    setLines(["", "", "", ""]);
    setTheme("");
    setLevel("Beginner");
    setIsChecked(false);
    setMessage("");
    setActivity(null);
    setIsLocked(false);
  }, [draftId, activityParam]);

  // Load an existing draft (?draftId=...).
  useEffect(() => {
    async function loadDraft() {
      if (!draftId) {
        return;
      }

      try {
        setIsLoadingDraft(true);
        setMessage("");

        const response = await apiFetch(`/api/drafts/${draftId}`);
        const data = await response.json();

        if (!response.ok) {
          setMessage(data.message || "Unable to load this draft.");
          return;
        }

        const draft = data.draft;

        setTitle(draft.title);
        setLines([draft.line_1, draft.line_2, draft.line_3, draft.line_4]);
        setTheme(draft.theme ?? "");
        setLevel(draft.level ?? "Beginner");

        if (draft.activity_id) {
          setActivity({
            id: draft.activity_id,
            title: draft.activity_title,
            theme: draft.activity_theme,
            instructions: null,
            due_date: draft.activity_due_date,
            is_open: draft.activity_is_open,
          });
        } else {
          setActivity(null);
        }

        if (draft.status !== "draft") {
          setIsLocked(true);
          setMessage(
            "This pantun has been submitted and can no longer be edited.",
          );
        } else if (draft.activity_id && draft.activity_is_open === 0) {
          setIsLocked(true);
          setMessage("This activity has been closed by the lecturer.");
        } else {
          setIsLocked(false);
        }
      } catch {
        setMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      } finally {
        setIsLoadingDraft(false);
      }
    }

    loadDraft();
  }, [draftId]);

  // Load the activity for a new pantun (?activity=...).
  useEffect(() => {
    async function loadActivity() {
      if (!activityParam || draftId) {
        return;
      }

      try {
        const response = await apiFetch("/api/student/activities");
        const data = await response.json();

        if (!response.ok || !data.success) {
          setMessage(data.message || "Unable to load the activity.");
          return;
        }

        const found = data.activities.find(
          (item: { id: number }) => item.id === Number(activityParam),
        );

        if (!found) {
          setIsLocked(true);
          setMessage(
            "This activity is not available. It may have been closed or removed.",
          );
          return;
        }

        // Already has a pantun for this activity.
        if (found.my_pantun_id) {
          if (found.my_status === "draft") {
            setSearchParams(
              { draftId: String(found.my_pantun_id) },
              { replace: true },
            );
          } else {
            setActivity(found);
            setIsLocked(true);
            setMessage(
              "You have already submitted a pantun for this activity.",
            );
          }
          return;
        }

        setActivity(found);

        if (!found.is_open) {
          setIsLocked(true);
          setMessage("This activity has been closed by the lecturer.");
        }
      } catch {
        setMessage(
          "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
        );
      }
    }

    loadActivity();
  }, [activityParam, draftId, setSearchParams]);

  function updateLine(index: number, value: string) {
    const updatedLines = [...lines];
    updatedLines[index] = value;
    setLines(updatedLines);
    setIsChecked(false);
    setMessage("");
  }

  function handleCheck() {
    if (!allLinesCompleted) {
      setMessage("Please complete all four pantun lines before checking.");
      return;
    }

    setMessage("");
    setIsChecked(true);
  }

  async function handleSaveDraft() {
    if (!title.trim()) {
      setMessage("Please enter a title for your pantun.");
      return;
    }

    if (!allLinesCompleted) {
      setMessage("Please complete all four pantun lines before saving.");
      return;
    }

    if (rhymeLabels.some((label) => !label)) {
      setMessage("Each pantun line must contain words.");
      return;
    }

    const rhymePattern = rhymeLabels.join("-");
    const isEditing = Boolean(draftId);

    try {
      setIsSaving(true);
      setMessage("");

      const response = await apiFetch(
        isEditing ? `/api/drafts/${draftId}` : "/api/drafts",
        {
          method: isEditing ? "PUT" : "POST",
          body: JSON.stringify({
            title,
            line1: lines[0],
            line2: lines[1],
            line3: lines[2],
            line4: lines[3],
            rhymePattern,
            theme: activity ? null : theme,
            level,
            ...(isEditing ? {} : { activityId: activity?.id ?? null }),
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Unable to save the draft.");
        return;
      }

      if (!isEditing) {
        // Switch to edit mode so the next save updates this draft.
        setSearchParams({ draftId: String(data.draft.id) }, { replace: true });
      }

      setMessage(
        isEditing
          ? `Draft "${data.draft.title}" updated successfully.`
          : `Draft "${data.draft.title}" saved successfully. Submit it from My Drafts when ready.`,
      );
    } catch {
      setMessage(
        "Unable to connect to the backend. Make sure the backend server is running on port 5000.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleClear() {
    setTitle("");
    setLines(["", "", "", ""]);
    setIsChecked(false);
    setMessage("");
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-600 focus:ring-4 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";

  return (
    <DashboardLayout
      role="Student"
      name={me?.fullName ?? "Student"}
      title={draftId ? "Edit Pantun Draft" : "Write Pantun"}
      description={
        draftId
          ? "Update your saved pantun draft and save the changes to the database."
          : "Write a four-line pantun and get feedback on its structure, rhyme and syllables."
      }
      activeMenu={activity ? "Activities" : "Write Pantun"}
    >
      {activity && (
        <section className="mb-6 rounded-2xl border border-violet-200 bg-violet-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-700">
                Activity · {activity.theme}
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                {activity.title}
              </h2>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                activity.is_open
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {activity.is_open
                ? `Due: ${formatDue(activity.due_date)}`
                : "Closed"}
            </span>
          </div>
          {activity.instructions && (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">
              {activity.instructions}
            </p>
          )}
          <Link
            to="/student/activities"
            className="mt-3 inline-block text-sm font-semibold text-violet-700 hover:underline"
          >
            ← Back to Activities
          </Link>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <section className="rounded-2xl bg-white p-6 shadow-sm xl:col-span-2 md:p-8">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Pantun Editor
              </h2>
              <p className="mt-2 leading-6 text-slate-600">
                Lines 1 and 2 are the pembayang. Lines 3 and 4 are the maksud.
              </p>
            </div>

            <span className="w-fit rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">
              4 lines required
            </span>
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            {!activity && (
              <div>
                <label
                  htmlFor="pantun-theme"
                  className="text-sm font-semibold text-slate-700"
                >
                  Theme
                </label>
                <select
                  id="pantun-theme"
                  value={theme}
                  disabled={isLocked}
                  onChange={(event) => {
                    setTheme(event.target.value);
                    setMessage("");
                  }}
                  className={inputClass}
                >
                  <option value="">No theme</option>
                  {THEMES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="pantun-level"
                className="text-sm font-semibold text-slate-700"
              >
                Learning Level
              </label>
              <select
                id="pantun-level"
                value={level}
                disabled={isLocked}
                aria-describedby="pantun-level-help"
                onChange={(event) => {
                  setLevel(event.target.value);
                  setIsChecked(false);
                  setMessage("");
                }}
                className={inputClass}
              >
                {LEVELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.value}
                  </option>
                ))}
              </select>
              <p id="pantun-level-help" className="mt-2 text-sm text-slate-500">
                {LEVELS.find((item) => item.value === level)?.help}
              </p>
            </div>
          </div>

          <div className="mt-7">
            <label
              htmlFor="pantun-title"
              className="text-sm font-semibold text-slate-700"
            >
              Pantun Title
            </label>

            <input
              id="pantun-title"
              type="text"
              value={title}
              disabled={isLocked}
              onChange={(event) => {
                setTitle(event.target.value);
                setMessage("");
              }}
              placeholder="Example: Pantun Alam Sekitar"
              className={inputClass}
            />
          </div>

          <div className="mt-7 space-y-5">
            {lines.map((line, index) => (
              <div key={index}>
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`pantun-line-${index}`}
                    className="text-sm font-semibold text-slate-700"
                  >
                    Line {index + 1}{" "}
                    <span className="font-normal text-slate-400">
                      ({index < 2 ? "pembayang" : "maksud"})
                    </span>
                  </label>

                  {showFeedback && (
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${labelColor(rhymeLabels[index])}`}
                      >
                        Rhyme: {rhymeLabels[index] || "-"}
                      </span>

                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                        Ending: {endings[index]}
                      </span>
                    </div>
                  )}
                </div>

                {level === "Beginner" && !isLocked && (
                  <p className="mt-1 text-sm text-violet-700">
                    {getHint(index, endings)}
                  </p>
                )}

                <textarea
                  id={`pantun-line-${index}`}
                  value={line}
                  disabled={isLocked}
                  onChange={(event) => updateLine(index, event.target.value)}
                  rows={2}
                  placeholder={`Write pantun line ${index + 1}...`}
                  className={`${inputClass} resize-none`}
                />
              </div>
            ))}
          </div>

          {message && (
            <p className="mt-6 rounded-xl bg-violet-50 p-4 text-sm font-semibold text-violet-800">
              {message}
            </p>
          )}

          <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={handleClear}
              disabled={isLocked}
              className="rounded-xl border border-slate-300 px-5 py-3 font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Clear
            </button>

            {!showFeedback && (
              <button
                type="button"
                onClick={handleCheck}
                className="rounded-xl border border-violet-300 px-5 py-3 font-bold text-violet-700 transition hover:bg-violet-50"
              >
                Check Pantun
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSaving || isLoadingDraft || isLocked}
              className="rounded-xl bg-violet-700 px-5 py-3 font-bold text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving
                ? "Saving..."
                : isLoadingDraft
                  ? "Loading Draft..."
                  : draftId
                    ? "Update Draft"
                    : "Save Draft"}
            </button>
          </div>
        </section>

        <aside className="space-y-6">
          {showFeedback ? (
            <>
              <section className="rounded-2xl bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Rhyme Pattern</h2>

                <div className="mt-4 flex flex-wrap gap-2">
                  {rhymeLabels.map((label, index) => (
                    <span
                      key={index}
                      className={`rounded-lg px-3 py-2 text-sm font-bold ${labelColor(label)}`}
                    >
                      Line {index + 1}: {label || "-"}
                    </span>
                  ))}
                </div>

                <p
                  className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
                    !allLinesCompleted
                      ? "bg-slate-50 text-slate-600"
                      : followsAbabPattern
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {!allLinesCompleted
                    ? "Write all four lines to check the pattern."
                    : followsAbabPattern
                      ? "A-B-A-B pattern detected."
                      : "Not A-B-A-B yet. See the tips below."}
                </p>
              </section>

              <PantunCheck lines={lines} />
            </>
          ) : (
            <section className="rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Pantun Check</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Feedback is hidden at Advanced level. Finish all four lines, then
                click Check Pantun.
              </p>
            </section>
          )}

          {draftId && (
            <Link
              to={`/student/drafts/${draftId}/history`}
              className="block rounded-2xl bg-white p-4 text-center text-sm font-bold text-violet-700 shadow-sm hover:bg-violet-50"
            >
              View draft history →
            </Link>
          )}

          <section className="rounded-2xl bg-violet-800 p-6 text-white">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-violet-200">
              Reminder
            </p>

            <p className="mt-3 text-lg font-bold">
              System feedback is only a guide.
            </p>

            <p className="mt-3 text-sm leading-6 text-violet-100">
              Your lecturer will still evaluate meaning, language quality,
              creativity and the overall suitability of your pantun.
            </p>
          </section>
        </aside>
      </div>
    </DashboardLayout>
  );
}

export default StudentPantunEditor;