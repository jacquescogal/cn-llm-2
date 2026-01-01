import { useEffect, useState } from "react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

const SearchBar = ({ value, onChange }: SearchBarProps) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    const timeout = setTimeout(() => onChange(draft.trim()), 250);
    return () => clearTimeout(timeout);
  }, [draft, onChange]);

  return (
    <div className="w-full flex flex-col gap-2">
      <label className="text-sm text-slate-600">Search</label>
      <input
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-slate-400"
        placeholder="hanzi=你 meaning=dog pinyin=ni"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <p className="text-xs text-slate-500">
        Scope with meaning=, pinyin=, hanzi=. Pinyin ignores tones.
      </p>
    </div>
  );
};

export default SearchBar;
