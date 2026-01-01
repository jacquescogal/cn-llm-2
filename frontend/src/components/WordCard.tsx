import { Word } from "../api";

interface WordCardProps {
  word: Word;
}

const WordCard = ({ word }: WordCardProps) => {
  return (
    <div className="relative flex w-full flex-col items-center justify-center rounded-lg border-2 border-black bg-white p-6 shadow-inset">
      <div className="absolute right-4 top-4 text-xs text-slate-500">
        HSK {word.hsk_level} · {word.word_id}
      </div>
      <div className="text-7xl md:text-8xl">{word.hanzi}</div>
      <div className="text-3xl text-slate-700">{word.pinyin}</div>
      <div className="text-xl text-slate-600">{word.meaning}</div>
    </div>
  );
};

export default WordCard;
