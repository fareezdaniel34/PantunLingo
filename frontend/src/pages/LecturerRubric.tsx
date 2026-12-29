import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { apiFetch, getUser } from "../auth";

const MARKS = [
  { key: "structure", label: "Structure", help: "All four lines are written." },
  { key: "rhyme", label: "ABAB rhyme", help: "Lines 1 and 3 rhyme, lines 2 and 4 rhyme." },
  { key: "syllable", label: "Syllables", help: "Each line is within the syllable range." },
] as const;

const RANGE = [
  { key: "minSyllables", label: "Minimum syllables" },
  { key: "maxSyllables", label: "Maximum syllables" },
] as const;

const STANDARD = { structure: "20", rhyme: "40", syllable: "40", minSyllables: "8", maxSyllables: "12" };

type Form = typeof STANDARD;

const inputClass =
  "w-28 rounded-xl border border-slate-200 px-4 py-2 text-right outline-none focus:border-violet-500";

function LecturerRubric() {
  const me = getUser();
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    async function loadRubric() {
      try {
        const response = await apiFetch("/api/rubric");
        const data = await response.json();
        if (!response.ok || !data.success) {
          setErrorMessage(data.message || "Unable to load your rubric.");
          return;
        }
        const { structure, rhyme, syllable, minSyllables, maxSyllables } = data.rubric;
        setForm({
          structure: String(structure),
          rhyme: String(rhyme),
          syllable: String(syllable),
          minSyllables: String(minSyllables),
          maxSyllables: String(maxSyllables),
        });
      } catch {
        setErrorMessage("Unable to load your rubric. Make sure the backend is running and was restarted.");
      }
    }

    loadRubric();
  }, []);

  function change(key: keyof Form, value: string) {
    if (form) setForm({ ...form, [key]: value });
    setMessage("");
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!form) return;

    setIsSaving(true);
    setMessage("");
    setErrorMessage("");

    try {
      const response = await apiFetch("/api/lecturer/rubric", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structure: Number(form.structure),
          rhyme: Number(form.rhyme),
          syllable: Number(form.syllable),
          minSyllables: Number(form.minSyllables),
          maxSyllables: Number(form.maxSyllables),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setErrorMessage(data.message || "Unable to save your rubric.");
        return;
      }
      setMessage(data.message);
    } catch {
      setErrorMessage("Unable to save your rubric. Make sure the backend is running.");
    } finally {
      setIsSaving(false);
    }
  }

  const total = form ? Number(form.structure) + Number(form.rhyme) + Number(form.syllable) : 0;

  return (
    <DashboardLayout
      role="Lecturer"
      name={me?.fullName ?? "Lecturer"}
      title="Rubric"
      description="Set how the automatic check scores pantun for students in your classes."
      activeMenu="Rubric"
    >
      {message && (
        <div role="status" className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
          {message}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorMessage}
        </div>
      )}

      {form ? (
        <form onSubmit={handleSave} className="max-w-2xl rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Marks</h2>
          <div className="mt-4 space-y-4">
            {MARKS.map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-4">
                <span>
                  <span className="block font-semibold text-slate-700">{item.label}</span>
                  <span className="text-sm text-slate-500">{item.help}</span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={form[item.key]}
                  onChange={(event) => change(item.key, event.target.value)}
                  className={inputClass}
                />
              </label>
            ))}
          </div>
          <p className={`mt-4 text-right font-bold ${total === 100 ? "text-emerald-700" : "text-red-700"}`}>
            Total: {total}/100
          </p>

          <h2 className="mt-6 text-lg font-bold text-slate-900">Syllables per line</h2>
          <div className="mt-4 space-y-4">
            {RANGE.map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-4">
                <span className="font-semibold text-slate-700">{item.label}</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={form[item.key]}
                  onChange={(event) => change(item.key, event.target.value)}
                  className={inputClass}
                />
              </label>
            ))}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setForm(STANDARD);
                setMessage("");
              }}
              className="rounded-xl border border-slate-200 px-5 py-3 font-semibold text-slate-600 hover:bg-slate-50"
            >
              Use standard marks
            </button>
            <button
              type="submit"
              disabled={isSaving || total !== 100}
              className="rounded-xl bg-violet-600 px-5 py-3 font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              {isSaving ? "Saving…" : "Save rubric"}
            </button>
          </div>
        </form>
      ) : (
        !errorMessage && <p className="text-slate-500">Loading…</p>
      )}
    </DashboardLayout>
  );
}

export default LecturerRubric;