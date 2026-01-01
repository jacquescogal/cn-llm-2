import { Word, WordRequirement } from "../api";
import WordCard from "./WordCard";

interface WordFocusCardProps {
  word: Word;
  requirements: WordRequirement[];
  canLearn: boolean;
  onLearn: () => void;
  sessionActive: boolean;
  progressLabel: string;
}

const WordFocusCard = ({
  word,
  requirements,
  canLearn,
  onLearn,
  sessionActive,
  progressLabel
}: WordFocusCardProps) => {
  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex w-full flex-col gap-4 md:flex-row">
        <div className="w-full md:w-7/12">
          <WordCard word={word} />
        </div>

        <div className="flex w-full flex-1 flex-col gap-3 rounded-lg border border-slate-300 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm uppercase tracking-wide text-slate-500">
              Learn Status
            </span>
            <span className="text-sm text-slate-600">
              {word.is_learned ? "Learned" : "Not learned"}
            </span>
          </div>

          {requirements.length > 0 && !canLearn ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-semibold">Learn these first</div>
              <ul className="mt-2 space-y-1">
                {requirements.map((child) => (
                  <li key={child.word_id}>
                    {child.hanzi} · {child.pinyin} · {child.meaning}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
              {sessionActive
                ? `Session active · ${progressLabel}`
                : "Ready to learn this word."}
            </div>
          )}

          {!word.is_learned && (
            <button
              className={[
                "rounded-md px-4 py-2 text-sm font-semibold transition",
                canLearn && !sessionActive
                  ? "bg-slate-900 text-white hover:bg-slate-700"
                  : "cursor-not-allowed bg-slate-200 text-slate-500"
              ].join(" ")}
              onClick={onLearn}
              disabled={!canLearn || sessionActive}
            >
              {sessionActive ? "Session in progress" : "Learn"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default WordFocusCard;
