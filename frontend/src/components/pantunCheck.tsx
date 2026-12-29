const MIN = 8;
const MAX = 12;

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

export function checkPantun(lines: string[]) {
  const filled = lines.map((line) => words(line).length > 0);
  const syllables = lines.map(countSyllables);
  const endings = lines.map(rhymeEnding);
  const aMatch = filled[0] && filled[2] && endings[0] === endings[2];
  const bMatch = filled[1] && filled[3] && endings[1] === endings[3];
  const allSame = aMatch && bMatch && endings[0] === endings[1];

  const structure = filled.filter(Boolean).length * 5;
  const rhyme = allSame ? 20 : (aMatch ? 20 : 0) + (bMatch ? 20 : 0);
  const syllable = syllables.filter((n) => n >= MIN && n <= MAX).length * 10;

  const tips: string[] = [];
  filled.forEach((ok, i) => {
    if (!ok) tips.push(`Line ${i + 1} is empty.`);
    else if (syllables[i] < MIN) tips.push(`Line ${i + 1} is short. Aim for ${MIN} to ${MAX} syllables.`);
    else if (syllables[i] > MAX) tips.push(`Line ${i + 1} is long. Aim for ${MIN} to ${MAX} syllables.`);
  });
  if (filled[0] && filled[2] && !aMatch) tips.push(`Lines 1 and 3 do not rhyme (-${endings[0]} / -${endings[2]}).`);
  if (filled[1] && filled[3] && !bMatch) tips.push(`Lines 2 and 4 do not rhyme (-${endings[1]} / -${endings[3]}).`);
  if (allSame) tips.push("All lines share one rhyme (AAAA). Use two different rhymes for ABAB.");

  return { filled, syllables, endings, structure, rhyme, syllable, total: structure + rhyme + syllable, tips };
}

function PantunCheck({ lines }: { lines: string[] }) {
  const result = checkPantun(lines);
  const scores = [
    { label: "Structure", value: result.structure, max: 20 },
    { label: "ABAB rhyme", value: result.rhyme, max: 40 },
    { label: "Syllables", value: result.syllable, max: 40 },
  ];

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Pantun Check</h2>
        <span className="text-2xl font-bold text-violet-700">{result.total}/100</span>
      </div>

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