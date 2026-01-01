import { RefObject } from "react";
import type { KeyboardEvent } from "react";

const TONE_MAP: Record<string, string[]> = {
  a: ["\u0101", "\u00e1", "\u01ce", "\u00e0"],
  e: ["\u0113", "\u00e9", "\u011b", "\u00e8"],
  i: ["\u012b", "\u00ed", "\u01d0", "\u00ec"],
  o: ["\u014d", "\u00f3", "\u01d2", "\u00f2"],
  u: ["\u016b", "\u00fa", "\u01d4", "\u00f9"],
  "\u00fc": ["\u01d6", "\u01d8", "\u01da", "\u01dc"],
  A: ["\u0100", "\u00c1", "\u01cd", "\u00c0"],
  E: ["\u0112", "\u00c9", "\u011a", "\u00c8"],
  I: ["\u012a", "\u00cd", "\u01cf", "\u00cc"],
  O: ["\u014c", "\u00d3", "\u01d1", "\u00d2"],
  U: ["\u016a", "\u00da", "\u01d3", "\u00d9"],
  "\u00dc": ["\u01d5", "\u01d7", "\u01d9", "\u01db"]
};

const BASE_LOOKUP: Record<string, string> = Object.entries(TONE_MAP).reduce(
  (acc, [base, tones]) => {
    tones.forEach((tone) => {
      acc[tone] = base;
    });
    return acc;
  },
  {} as Record<string, string>
);

const getBase = (char: string) => {
  if (TONE_MAP[char]) {
    return char;
  }
  if (BASE_LOOKUP[char]) {
    return BASE_LOOKUP[char];
  }
  if (char === "v") {
    return "\u00fc";
  }
  if (char === "V") {
    return "\u00dc";
  }
  return null;
};

export const applyToneNumberInput = (
  event: KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  setValue: (next: string) => void,
  ref: RefObject<HTMLTextAreaElement>
) => {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  const toneKey = event.key;
  if (!["1", "2", "3", "4"].includes(toneKey)) {
    return false;
  }
  const target = event.currentTarget;
  const caret = target.selectionStart ?? value.length;
  const selectionEnd = target.selectionEnd ?? caret;
  if (caret !== selectionEnd || caret === 0) {
    return false;
  }
  const prevChar = value[caret - 1];
  const base = getBase(prevChar);
  if (!base) {
    return false;
  }
  const toneIndex = Number(toneKey) - 1;
  const toned = TONE_MAP[base]?.[toneIndex];
  if (!toned) {
    return false;
  }
  event.preventDefault();
  const nextValue = `${value.slice(0, caret - 1)}${toned}${value.slice(caret)}`;
  setValue(nextValue);
  requestAnimationFrame(() => {
    ref.current?.setSelectionRange(caret, caret);
  });
  return true;
};
