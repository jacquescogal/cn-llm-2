import { useEffect, useRef } from "react";
import { Word } from "../api";

interface WordListProps {
  words: Word[];
  selectedId?: number;
  focusedId?: number;
  onSelect: (word: Word) => void;
  hasMore?: boolean;
  loading?: boolean;
}

const WordList = ({
  words,
  selectedId,
  focusedId,
  onSelect,
  hasMore,
  loading
}: WordListProps) => {
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!focusedId) {
      return;
    }
    const node = itemRefs.current[focusedId];
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [focusedId]);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {words.map((word) => {
        const active = selectedId === word.word_id;
        const focused = focusedId === word.word_id;
        return (
          <button
            key={word.word_id}
            ref={(el) => {
              itemRefs.current[word.word_id] = el;
            }}
            className={[
              "rounded-xl border-4 px-4 py-3 text-left transition scroll-mt-24",
              active ? "border-slate-700 bg-slate-200" : "border-black bg-white",
              word.is_learned ? "bg-emerald-100" : "bg-yellow-50",
              "hover:bg-blue-100",
              focused ? "ring-2 ring-slate-900 ring-offset-2" : ""
            ].join(" ")}
            onClick={() => onSelect(word)}
          >
            <div className="flex items-start justify-between">
              <span className="text-xs text-slate-600">
                HSK {word.hsk_level} · {word.word_id}
              </span>
              <span className="text-xs text-slate-500">
                {word.is_learned ? "Learned" : "New"}
              </span>
            </div>
            <div className="mt-2 text-3xl">{word.hanzi}</div>
            <div className="text-sm text-slate-700">{word.pinyin}</div>
            <div className="text-sm text-slate-600">{word.meaning}</div>
          </button>
        );
      })}
      <div className="col-span-full flex justify-center py-4">
        {loading && <span className="text-sm text-slate-500">Loading…</span>}
        {!loading && hasMore === false && (
          <span className="text-sm text-slate-400">End of results</span>
        )}
        {!loading && hasMore && (
          <span className="text-xs text-slate-400">Scroll to load more</span>
        )}
      </div>
    </div>
  );
};

export default WordList;
