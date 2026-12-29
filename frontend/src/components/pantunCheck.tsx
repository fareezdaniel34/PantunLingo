import { useEffect, useState } from "react";
import { apiFetch } from "../auth";

export type Rubric = {
  structure: number;
  rhyme: number;
  syllable: number;
  minSyllables: number;
  maxSyllables: number;
  lecturerName: string | null;
};

export const DEFAULT_RUBRIC: Rubric = {
  structure: 20,
  rhyme: 40,
  syllable: 40,
  minSyllables: 8,
  maxSyllables: 12,
  lecturerName: null,
};

// Falls back to the standard rubric if it cannot be loaded.
export function useRubric() {
  const [rubric, setRubric] = useState<Rubric>(DEFAULT_RUBRIC);

  useEffect(() => {
    async function loadRubric() {
      try {
        const response = await apiFetch("/api/rubric");
        const data = await response.json();
        if (response.ok && data.success) setRubric(data.rubric);
      } catch {
        console.error("Unable to load the rubric. Using the standard rubric.");
      }
    }

    loadRubric();
  }, []);

  return rubric;
}

function words(line: string): string[] {
  return line.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]+/g) ?? [];
}

// ai, au, oi at the end of a word count as one syllable.
function countWord(word: string) {
  const text = word.replace(/(ai|au|oi)(?=$|(?:nya|lah|kah)$)/, "a");
  return Math.max(1, (text.match(/[aeiou]/g) ?? []).length);
}

function countSyllables(line: string) {
  return words(line).reduce((total, word) => total + countWord(word), 0);
}

export function rhymeEnding(line: string) {
  const list = words(line);
  const last = list[list.length - 1] ?? "";
  return last.match(/(ai|au|oi|[aeiou])[^aeiou]*$/)?.[0] ?? last;
}

export function checkPantun(lines: string[], rubric: Rubric = DEFAULT_RUBRIC) {
  const { minSyllables: min, maxSyllables: max } = rubric;
  const filled = lines.map((line) => words(line).length > 0);
  const syllables = lines.map(countSyllables);
  const endings = lines.map(rhymeEnding);
  const aMatch = filled[0] && filled[2] && endings[0] === endings[2];
  const bMatch = filled[1] && filled[3] && endings[1] === endings[3];
  const allSame = aMatch && bMatch && endings[0] === endings[1];

  const filledLines = filled.filter(Boolean).length;
  const rhymePairs = allSame ? 1 : Number(aMatch) + Number(bMatch); // AAAA earns half
  const goodLines = syllables.filter((n, i) => filled[i] && n >= min && n <= max).length;

  const structure = Math.round((rubric.structure * filledLines) / 4);
  const rhyme = Math.round((rubric.rhyme * rhymePairs) / 2);
  const syllable = Math.round((rubric.syllable * goodLines) / 4);

  const tips: string[] = [];
  filled.forEach((ok, i) => {
    if (!ok) tips.push(`Line ${i + 1} is empty.`);
    else if (syllables[i] < min) tips.push(`Line ${i + 1} is short. Aim for ${min} to ${max} syllables.`);
    else if (syllables[i] > max) tips.push(`Line ${i + 1} is long. Aim for ${min} to ${max} syllables.`);
  });
  if (filled[0] && filled[2] && !aMatch) tips.push(`Lines 1 and 3 do not rhyme (-${endings[0]} / -${endings[2]}).`);
  if (filled[1] && filled[3] && !bMatch) tips.push(`Lines 2 and 4 do not rhyme (-${endings[1]} / -${endings[3]}).`);
  if (allSame) tips.push("All lines share one rhyme (AAAA). Use two different rhymes for ABAB.");

  return { filled, syllables, endings, structure, rhyme, syllable, total: structure + rhyme + syllable, tips };
}

function PantunCheck({ lines }: { lines: string[] }) {
  const rubric = useRubric();
  const result = checkPantun(lines, rubric);
  const scores = [
    { label: "Structure", value: result.structure, max: rubric.structure },
    { label: "ABAB rhyme", value: result.rhyme, max: rubric.rhyme },
    { label: "Syllables", value: result.syllable, max: rubric.syllable },
  ].filter((item) => item.max > 0);

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Pantun Check</h2>
        <span className="text-2xl font-bold text-violet-700">{result.total}/100</span>
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {rubric.lecturerName ? `Rubric by ${rubric.lecturerName}` : "Standard rubric"}
      </p>

      <div className="mt-4 space-y-3">
        {scores.map((item) => (
          <div key={item.label}>
            <div className="flex justify-between text-sm font-semibold text-slate-600">
              <span>{item.label}</span>
              <span>{item.value}/{item.max}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-violet-600" style={{ width: `${(item.value / item.max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>

      <ul className="mt-4 space-y-1 text-sm text-slate-600">
        {result.syllables.map((count, i) => (
          <li key={i}>
            Line {i + 1} ({i < 2 ? "pembayang" : "maksud"}): {count} syllables
            {result.filled[i] && `, ending -${result.endings[i]}`}
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-xl bg-violet-50 p-4 text-sm text-violet-900">
        {result.tips.length === 0
          ? "Structure, rhyme and syllables look good. Now check that your maksud is clear."
          : result.tips.map((tip) => <p key={tip}>{tip}</p>)}
      </div>
      <p className="mt-3 text-xs text-slate-400">Practice score only. Your lecturer gives the final score.</p>
    </section>
  );
}

export default PantunCheck;