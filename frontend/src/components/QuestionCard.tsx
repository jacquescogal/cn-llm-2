import { useEffect, useMemo, useRef, useState } from "react";
import { Question, WordMatch, fetchWordMatches } from "../api";
import { applyToneNumberInput } from "../utils/toneInput";

interface QuestionCardProps {
  question: Question;
  onSubmit: (answer: any) => void;
  submitDisabled?: boolean;
  correctAnswer?: any;
  isCorrect?: boolean | null;
}

const QuestionCard = ({
  question,
  onSubmit,
  submitDisabled,
  correctAnswer,
  isCorrect
}: QuestionCardProps) => {
  const [choice, setChoice] = useState<string>("");
  const [toneSelections, setToneSelections] = useState<number[]>([]);
  const [clozeAnswers, setClozeAnswers] = useState<Record<string, string>>({});
  const [dragAnswers, setDragAnswers] = useState<Record<string, string>>({});
  const [freeResponse, setFreeResponse] = useState("");
  const [wordMatches, setWordMatches] = useState<WordMatch[]>([]);
  const [optionMatches, setOptionMatches] = useState<Record<string, WordMatch | null>>({});
  const toneSelectRefs = useRef<Array<HTMLSelectElement | null>>([]);
  const openTextRef = useRef<HTMLTextAreaElement | null>(null);

  const seededShuffle = (items: string[], seed: number) => {
    if (!items.length) {
      return [];
    }
    const arr = [...items];
    let t = seed + 0x6d2b79f5;
    const rand = () => {
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  useEffect(() => {
    setChoice("");
    setToneSelections([]);
    setClozeAnswers({});
    setDragAnswers({});
    setFreeResponse("");
    setWordMatches([]);
    setOptionMatches({});
    toneSelectRefs.current = [];
  }, [question.id]);

  const toneTargets = useMemo(() => {
    if (question.ability_focus !== "tone") {
      return [];
    }
    return (question.prompt?.tone_targets || []) as Array<{ index: number; tone: number }>;
  }, [question]);

  const toneTargetsSorted = useMemo(() => {
    return [...toneTargets].sort((a, b) => a.index - b.index);
  }, [toneTargets]);

  const hoverText = useMemo(() => {
    if (question.type === "sentence") {
      return (question.prompt?.sentence || "") as string;
    }
    if (question.type === "open_meaning") {
      return (question.prompt?.sentence || "") as string;
    }
    if (question.type === "cloze") {
      return (question.prompt?.passage || "") as string;
    }
    return "";
  }, [question]);

  const clozeBlanks = useMemo(() => {
    if (question.type !== "cloze") {
      return [];
    }
    return (question.prompt?.blanks || []) as Array<{ placeholder: string; hanzi: string }>;
  }, [question]);

  const dragSlots = useMemo(() => {
    if (question.type !== "drag_drop") {
      return [];
    }
    return (question.prompt?.slots || []) as number[];
  }, [question]);

  const toneOptions = useMemo(() => {
    if (question.ability_focus !== "tone") {
      return [];
    }
    const opts = question.options?.options || [];
    return opts as number[];
  }, [question]);

  const baseMcqOptions = useMemo(() => {
    const isMcqType =
      question.type !== "cloze" &&
      question.type !== "drag_drop" &&
      question.type !== "open_meaning" &&
      question.ability_focus !== "tone";
    if (!isMcqType || !Array.isArray(question.options)) {
      return [];
    }
    return question.options as string[];
  }, [question]);

  const mcqOptions = useMemo(
    () => seededShuffle(baseMcqOptions, question.id),
    [baseMcqOptions, question.id]
  );

  const hoverSegments = useMemo(() => {
    if (!wordMatches.length || !hoverText) {
      return [];
    }
    const sorted = [...wordMatches].sort((a, b) => a.start - b.start);
    const segments: Array<{ text: string; match?: WordMatch }> = [];
    let cursor = 0;
    sorted.forEach((match) => {
      if (match.start > cursor) {
        segments.push({ text: hoverText.slice(cursor, match.start) });
      }
      segments.push({ text: hoverText.slice(match.start, match.end), match });
      cursor = match.end;
    });
    if (cursor < hoverText.length) {
      segments.push({ text: hoverText.slice(cursor) });
    }
    return segments;
  }, [hoverText, wordMatches]);

  const toneLabel = (base: string, tone: number) => {
    if (tone === 0) {
      return base;
    }
    const marks: Record<string, string[]> = {
      a: ["\u0101", "\u00e1", "\u01ce", "\u00e0"],
      e: ["\u0113", "\u00e9", "\u011b", "\u00e8"],
      i: ["\u012b", "\u00ed", "\u01d0", "\u00ec"],
      o: ["\u014d", "\u00f3", "\u01d2", "\u00f2"],
      u: ["\u016b", "\u00fa", "\u01d4", "\u00f9"],
      "\u00fc": ["\u01d6", "\u01d8", "\u01da", "\u01dc"]
    };
    const list = marks[base];
    if (list && tone >= 1 && tone <= 4) {
      return list[tone - 1];
    }
    return `${base}${tone}`;
  };

  const renderPrompt = () => {
    if (question.type === "sentence") {
      return (
        <div className="text-xl text-slate-800 leading-relaxed">
          {renderSentencePrompt()}
        </div>
      );
    }
    if (question.type === "open_meaning") {
      if (submitDisabled && hoverSegments.length) {
        return (
          <div className="text-xl text-slate-800 leading-relaxed">
            {renderHoverSegments()}
          </div>
        );
      }
      return (
        <div className="text-xl text-slate-800">{question.prompt?.sentence}</div>
      );
    }
    if (question.type === "cloze") {
      if (submitDisabled && hoverSegments.length) {
        return (
          <div className="text-base text-slate-700 whitespace-pre-wrap leading-relaxed">
            {renderHoverSegments()}
          </div>
        );
      }
      return (
        <div className="text-base text-slate-700 whitespace-pre-wrap">
          {question.prompt?.passage}
        </div>
      );
    }
    if (question.ability_focus === "meaning") {
      return (
        <div className="space-y-1">
          <div className="text-4xl">{question.prompt?.hanzi}</div>
          <div className="text-lg text-slate-600">{question.prompt?.pinyin}</div>
        </div>
      );
    }
    if (question.ability_focus === "pinyin") {
      return (
        <div className="space-y-1">
          <div className="text-4xl">{question.prompt?.hanzi}</div>
          <div className="text-sm text-slate-500">{question.prompt?.meaning}</div>
        </div>
      );
    }
    if (question.ability_focus === "hanzi") {
      return (
        <div className="space-y-1">
          <div className="text-lg text-slate-700">{question.prompt?.meaning}</div>
          <div className="text-sm text-slate-500">{question.prompt?.pinyin}</div>
        </div>
      );
    }
    if (question.ability_focus === "tone") {
      return (
        <div className="space-y-2">
          <div className="text-6xl">{question.prompt?.hanzi}</div>
          <div className="text-lg text-slate-600">{question.prompt?.meaning}</div>
          {renderTonePrompt()}
        </div>
      );
    }
    return null;
  };

  const renderMatchTooltip = (match: WordMatch) => (
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-left text-xs text-slate-700 opacity-0 shadow-lg transition group-hover:opacity-100">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-slate-500">
        <span>HSK {match.word.hsk_level}</span>
        <span>{match.word.is_learned ? "Learned" : "New"}</span>
      </div>
      <div className="mt-2 text-2xl text-slate-900">{match.word.hanzi}</div>
      <div className="text-sm text-slate-600">{match.word.pinyin}</div>
      <div className="text-sm text-slate-600">{match.word.meaning}</div>
      {match.children && match.children.length > 0 && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">
            Components
          </div>
          <div className="mt-1 space-y-1 text-[11px] text-slate-600">
            {match.children.map((child) => (
              <div key={child.word_id}>
                {child.hanzi} · {child.pinyin} · {child.meaning}
              </div>
            ))}
          </div>
        </div>
      )}
    </span>
  );

  const renderSentencePrompt = () => {
    const sentence = (question.prompt?.sentence || "") as string;
    const hasChoice = Boolean(choice);
    const choiceMatch = choice ? optionMatches[choice] : null;
    const blankNode = (
      <span
        className={[
          "inline-flex min-w-[3.5rem] items-center justify-center rounded-md border-2 px-2 py-0.5 align-baseline text-base",
          hasChoice
            ? "border-slate-900 text-slate-900"
            : "border-dashed border-slate-300 text-slate-400"
        ].join(" ")}
      >
        {hasChoice ? choice : "\u00a0"}
      </span>
    );
    const blankWithTooltip =
      submitDisabled && choiceMatch ? (
        <span className="relative inline-flex group cursor-help">
          {blankNode}
          {renderMatchTooltip(choiceMatch)}
        </span>
      ) : (
        blankNode
      );

    const renderTextWithBlank = (text: string, keyPrefix: string) => {
      if (!text.includes("____")) {
        return text;
      }
      const parts = text.split("____");
      return (
        <>
          {parts.map((part, idx) => (
            <span key={`${keyPrefix}-${idx}`}>
              {part}
              {idx < parts.length - 1 ? blankWithTooltip : null}
            </span>
          ))}
        </>
      );
    };

    if (submitDisabled && hoverSegments.length) {
      return hoverSegments.map((segment, idx) => {
        if (!segment.match) {
          return (
            <span key={`plain-${idx}`}>
              {renderTextWithBlank(segment.text, `plain-${idx}`)}
            </span>
          );
        }
        const match = segment.match;
        return (
          <span key={`match-${idx}`} className="relative inline-flex group">
            <span className="cursor-help underline decoration-dotted decoration-slate-400">
              {segment.text}
            </span>
            {renderMatchTooltip(match)}
          </span>
        );
      });
    }

    return renderTextWithBlank(sentence, "sentence");
  };

  const renderHoverSegments = () => {
    return hoverSegments.map((segment, idx) => {
      if (!segment.match) {
        return <span key={`plain-${idx}`}>{segment.text}</span>;
      }
      const match = segment.match;
      return (
        <span key={`match-${idx}`} className="relative inline-flex group">
          <span className="cursor-help underline decoration-dotted decoration-slate-400">
            {segment.text}
          </span>
          <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-left text-xs text-slate-700 opacity-0 shadow-lg transition group-hover:opacity-100">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-slate-500">
              <span>HSK {match.word.hsk_level}</span>
              <span>{match.word.is_learned ? "Learned" : "New"}</span>
            </div>
            <div className="mt-2 text-2xl text-slate-900">{match.word.hanzi}</div>
            <div className="text-sm text-slate-600">{match.word.pinyin}</div>
            <div className="text-sm text-slate-600">{match.word.meaning}</div>
            {match.children && match.children.length > 0 && (
              <div className="mt-2 border-t border-slate-100 pt-2">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">
                  Components
                </div>
                <div className="mt-1 space-y-1 text-[11px] text-slate-600">
                  {match.children.map((child) => (
                    <div key={child.word_id}>
                      {child.hanzi} · {child.pinyin} · {child.meaning}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </span>
        </span>
      );
    });
  };

  const renderTonePrompt = () => {
    const base = (question.prompt?.pinyin_toneless || "") as string;
    const correctTones = Array.isArray(correctAnswer) ? correctAnswer : [];
    const chunks: Array<{ text?: string; targetIdx?: number; baseChar?: string }> = [];
    let last = 0;
    toneTargetsSorted.forEach((target, idx) => {
      if (target.index > last) {
        chunks.push({ text: base.slice(last, target.index) });
      }
      chunks.push({ targetIdx: idx, baseChar: base[target.index] || "" });
      last = target.index + 1;
    });
    if (last < base.length) {
      chunks.push({ text: base.slice(last) });
    }
    return (
      <div className="flex flex-wrap items-center gap-2 text-3xl">
        {chunks.map((chunk, idx) => {
          if (chunk.text !== undefined) {
            return <span key={`t-${idx}`}>{chunk.text}</span>;
          }
          const current = toneSelections[chunk.targetIdx ?? 0] ?? 0;
          const baseChar = chunk.baseChar || "";
          const correctTone =
            chunk.targetIdx !== undefined ? correctTones[chunk.targetIdx] : undefined;
          const showFeedback =
            submitDisabled && typeof correctTone === "number" && !Number.isNaN(correctTone);
          const isCorrect = showFeedback && current === correctTone;
          return (
            <div key={`s-${idx}`} className="relative inline-flex">
              <select
                ref={(el) => {
                  if (chunk.targetIdx === undefined) {
                    return;
                  }
                  toneSelectRefs.current[chunk.targetIdx] = el;
                }}
                value={current}
                disabled={submitDisabled}
                className={[
                  "rounded border px-3 py-2 text-xl",
                  showFeedback && isCorrect
                    ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                    : showFeedback && !isCorrect
                    ? "border-rose-500 bg-rose-50 text-rose-900"
                    : submitDisabled
                    ? "border-slate-200 bg-slate-100 text-slate-400"
                    : "border-slate-300 bg-white"
                ].join(" ")}
                onChange={(event) => {
                  if (submitDisabled) {
                    return;
                  }
                  const next = [...toneSelections];
                  next[chunk.targetIdx ?? 0] = Number(event.target.value);
                  setToneSelections(next);
                }}
              >
                {toneOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {toneLabel(baseChar, opt)}
                  </option>
                ))}
              </select>
              {showFeedback && !isCorrect && (
                <div className="absolute left-1/2 top-full mt-2 -translate-x-1/2 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-2 text-lg font-semibold text-emerald-700 shadow-sm">
                  {toneLabel(baseChar, correctTone ?? 0)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderOptions = () => {
    if (question.type === "cloze") {
      return (
        <div className="space-y-2">
          {clozeBlanks.map((blank) => (
            <label key={blank.placeholder} className="flex items-center gap-2">
              <span className="text-sm text-slate-600">{blank.placeholder}</span>
              <input
                className="flex-1 rounded border border-slate-300 px-2 py-1"
                value={clozeAnswers[blank.placeholder] || ""}
                onChange={(event) =>
                  setClozeAnswers((prev) => ({
                    ...prev,
                    [blank.placeholder]: event.target.value.trim()
                  }))
                }
              />
            </label>
          ))}
        </div>
      );
    }
    if (question.type === "drag_drop") {
      const items = (question.options?.items || []) as string[];
      return (
        <div className="space-y-2">
          {dragSlots.map((slot) => (
            <label key={slot} className="flex items-center gap-2">
              <span className="text-sm text-slate-600">Slot {slot}</span>
              <select
                className="flex-1 rounded border border-slate-300 bg-white px-2 py-1"
                value={dragAnswers[String(slot)] || ""}
                onChange={(event) =>
                  setDragAnswers((prev) => ({
                    ...prev,
                    [String(slot)]: event.target.value
                  }))
                }
              >
                <option value="">Select hanzi</option>
                {items.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      );
    }

    if (question.type === "open_meaning") {
      return (
        <div className="space-y-2">
          <label className="text-sm text-slate-600">
            In English, what does this sentence mean?
          </label>
          <textarea
            className={[
              "min-h-[96px] w-full rounded border px-3 py-2",
              submitDisabled && isCorrect === true
                ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                : submitDisabled && isCorrect === false
                ? "border-rose-500 bg-rose-50 text-rose-900"
                : "border-slate-300"
            ].join(" ")}
            placeholder="Answer in English"
            value={freeResponse}
            onChange={(event) => setFreeResponse(event.target.value)}
            ref={openTextRef}
            readOnly={submitDisabled}
            onKeyDown={(event) => {
              if (!submitDisabled) {
                const handled = applyToneNumberInput(
                  event,
                  freeResponse,
                  setFreeResponse,
                  openTextRef
                );
                if (handled) {
                  return;
                }
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (!isDisabled) {
                  handleSubmit();
                }
              }
            }}
          />
        </div>
      );
    }

    if (question.ability_focus === "tone") {
      return null;
    }

    const options = mcqOptions;
    return (
      <div className="grid gap-2">
        {options.map((opt, idx) => {
          const match = optionMatches[opt] || null;
          return (
            <div key={`${opt}-${idx}`} className="relative group">
              <button
                className={[
                  "w-full rounded-md border px-3 py-2 text-left",
                  submitDisabled && opt === correctAnswer
                    ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                    : submitDisabled && choice === opt && choice !== correctAnswer
                    ? "border-rose-500 bg-rose-50 text-rose-900"
                    : choice === opt
                    ? "border-slate-900 bg-slate-900 text-white"
                    : submitDisabled
                    ? "border-slate-200 bg-slate-100 text-slate-400"
                    : "border-slate-300 bg-white hover:bg-slate-100"
                ].join(" ")}
                onClick={() => {
                  if (!submitDisabled) {
                    setChoice(opt);
                  }
                }}
                disabled={submitDisabled}
              >
                {opt}
              </button>
              {submitDisabled && match && renderMatchTooltip(match)}
            </div>
          );
        })}
      </div>
    );
  };

  const handleSubmit = () => {
    const isEmptyOpen = question.type === "open_meaning" && !freeResponse.trim();
    const isEmptyMcq = mcqOptions.length > 0 && !choice;
    const isBlocked = Boolean(submitDisabled) || isEmptyOpen || isEmptyMcq;
    if (isBlocked) {
      return;
    }
    if (question.type === "cloze") {
      onSubmit(clozeAnswers);
      return;
    }
    if (question.type === "drag_drop") {
      onSubmit(dragAnswers);
      return;
    }
    if (question.type === "open_meaning") {
      onSubmit(freeResponse.trim());
      return;
    }
    if (question.ability_focus === "tone") {
      const ordered = toneTargetsSorted.map((target, idx) => toneSelections[idx] ?? 0);
      onSubmit(ordered);
      return;
    }
    onSubmit(choice);
  };

  const isEmptyOpen = question.type === "open_meaning" && !freeResponse.trim();
  const isEmptyMcq = mcqOptions.length > 0 && !choice;
  const isDisabled = Boolean(submitDisabled) || isEmptyOpen || isEmptyMcq;

  useEffect(() => {
    if (question.type === "open_meaning") {
      requestAnimationFrame(() => {
        openTextRef.current?.focus();
      });
    }
    if (question.ability_focus === "tone") {
      requestAnimationFrame(() => {
        toneSelectRefs.current[0]?.focus();
      });
    }
  }, [question.ability_focus, question.type, question.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      const isTextArea = tag === "textarea";
      const isInput = tag === "input";
      const isSelect = tag === "select";
      const isEditable = target?.isContentEditable;
      const shouldIgnore = (isTextArea || isInput || isEditable) && !isSelect;

      if (shouldIgnore) {
        return;
      }

      if (
        mcqOptions.length &&
        question.ability_focus !== "tone" &&
        ["1", "2", "3", "4"].includes(event.key)
      ) {
        if (submitDisabled) {
          return;
        }
        const idx = Number(event.key) - 1;
        if (mcqOptions[idx]) {
          event.preventDefault();
          setChoice(mcqOptions[idx]);
        }
        return;
      }

      if (
        mcqOptions.length &&
        question.ability_focus !== "tone" &&
        ["ArrowUp", "ArrowDown", "w", "s", "W", "S"].includes(event.key)
      ) {
        if (submitDisabled) {
          return;
        }
        const currentIdx = mcqOptions.findIndex((opt) => opt === choice);
        const delta =
          event.key === "ArrowUp" || event.key === "w" || event.key === "W"
            ? -1
            : 1;
        let nextIdx = 0;
        if (currentIdx === -1) {
          nextIdx = delta > 0 ? 0 : mcqOptions.length - 1;
        } else {
          nextIdx = (currentIdx + delta + mcqOptions.length) % mcqOptions.length;
        }
        event.preventDefault();
        setChoice(mcqOptions[nextIdx]);
        return;
      }

      if (
        question.ability_focus === "tone" &&
        ["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(event.key)
      ) {
        const refs = toneSelectRefs.current.filter(Boolean) as HTMLSelectElement[];
        if (!refs.length) {
          return;
        }
        const active = document.activeElement as HTMLSelectElement | null;
        const currentIndex = refs.findIndex((ref) => ref === active);
        const delta = event.key === "ArrowLeft" || event.key === "a" || event.key === "A" ? -1 : 1;
        const nextIndex =
          currentIndex === -1
            ? 0
            : (currentIndex + delta + refs.length) % refs.length;
        event.preventDefault();
        refs[nextIndex]?.focus();
        return;
      }

      if (
        question.ability_focus === "tone" &&
        ["1", "2", "3", "4"].includes(event.key)
      ) {
        if (submitDisabled) {
          return;
        }
        const refs = toneSelectRefs.current.filter(Boolean) as HTMLSelectElement[];
        if (!refs.length) {
          return;
        }
        const active = document.activeElement as HTMLSelectElement | null;
        const activeIndex = refs.findIndex((ref) => ref === active);
        const targetIndex = activeIndex === -1 ? 0 : activeIndex;
        const toneValue = Number(event.key);
        event.preventDefault();
        setToneSelections((prev) => {
          const next = [...prev];
          const currentValue = next[targetIndex] ?? 0;
          next[targetIndex] = currentValue === toneValue ? 0 : toneValue;
          return next;
        });
        return;
      }

      if (
        question.ability_focus === "tone" &&
        ["ArrowUp", "ArrowDown", "w", "s", "W", "S"].includes(event.key)
      ) {
        if (submitDisabled) {
          return;
        }
        const refs = toneSelectRefs.current.filter(Boolean) as HTMLSelectElement[];
        if (!refs.length || !toneOptions.length) {
          return;
        }
        const active = document.activeElement as HTMLSelectElement | null;
        const activeIndex = refs.findIndex((ref) => ref === active);
        const targetIndex = activeIndex === -1 ? 0 : activeIndex;
        const rawValue = refs[targetIndex]?.value;
        const parsedValue = Number(rawValue);
        const currentValue = Number.isNaN(parsedValue)
          ? Number(toneSelections[targetIndex] ?? toneOptions[0])
          : parsedValue;
        let currentIdx = toneOptions.indexOf(currentValue);
        if (currentIdx === -1) {
          currentIdx = 0;
        }
        const delta =
          event.key === "ArrowUp" || event.key === "w" || event.key === "W"
            ? -1
            : 1;
        const nextIdx =
          (currentIdx + delta + toneOptions.length) % toneOptions.length;
        const nextValue = toneOptions[nextIdx];
        event.preventDefault();
        setToneSelections((prev) => {
          const next = [...prev];
          next[targetIndex] = nextValue;
          return next;
        });
        return;
      }

      if (event.key === "Enter" && !event.shiftKey) {
        if (isTextArea) {
          return;
        }
        event.preventDefault();
        if (!isDisabled) {
          handleSubmit();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    handleSubmit,
    isDisabled,
    submitDisabled,
    mcqOptions,
    toneOptions,
    toneSelections,
    question.ability_focus,
    choice
  ]);

  useEffect(() => {
    const shouldFetch =
      Boolean(submitDisabled) &&
      (question.type === "open_meaning" ||
        question.type === "cloze" ||
        question.type === "sentence");
    if (!shouldFetch || !hoverText) {
      setWordMatches([]);
      return;
    }
    fetchWordMatches(hoverText)
      .then((data) => setWordMatches(data))
      .catch(() => setWordMatches([]));
  }, [submitDisabled, question.id, hoverText, question.type]);

  useEffect(() => {
    if (!submitDisabled || !mcqOptions.length) {
      setOptionMatches({});
      return;
    }
    let cancelled = false;
    const options = Array.from(new Set(mcqOptions));
    Promise.all(
      options.map(async (opt) => {
        try {
          const matches = await fetchWordMatches(opt);
          return [opt, matches[0] ?? null] as const;
        } catch (err) {
          return [opt, null] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) {
        return;
      }
      const mapped: Record<string, WordMatch | null> = {};
      entries.forEach(([opt, match]) => {
        mapped[opt] = match;
      });
      setOptionMatches(mapped);
    });
    return () => {
      cancelled = true;
    };
  }, [submitDisabled, mcqOptions]);

  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-black bg-white p-5 shadow-inset">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="uppercase tracking-wide">{question.type}</span>
        <span>HSK {question.hsk_level}</span>
      </div>
      {renderPrompt()}
      {renderOptions()}
      <div className="flex justify-end">
        <button
          className={[
            "rounded-md px-4 py-2 text-sm font-semibold transition",
            isDisabled
              ? "cursor-not-allowed bg-slate-300 text-slate-500"
              : "bg-slate-900 text-white hover:bg-slate-700"
          ].join(" ")}
          onClick={handleSubmit}
          disabled={isDisabled}
        >
          Submit
        </button>
      </div>
    </div>
  );
};

export default QuestionCard;
