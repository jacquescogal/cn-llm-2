#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import json
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Sequence


@dataclass(frozen=True)
class Word:
    word_id: int
    hanzi: str
    pinyin: str
    hsk_level: int


def level_allows(candidate_level: int, target_level: int) -> bool:
    if target_level == 0:
        return True
    if candidate_level == 0:
        return False
    return candidate_level <= target_level


def load_words(path: Path) -> Dict[int, Word]:
    words: Dict[int, Word] = {}
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            word = Word(
                word_id=int(row["word_id"]),
                hanzi=row["hanzi"].strip(),
                pinyin=row["pinyin"].strip(),
                hsk_level=int(row["hsk_level"]),
            )
            words[word.word_id] = word
    return words


def load_dependencies(path: Path) -> Dict[int, List[int]]:
    mapping: Dict[int, List[int]] = {}
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            question_id = int(row["question_id"])
            hanzi_id = int(row["hanzi_id"])
            mapping.setdefault(question_id, []).append(hanzi_id)
    return mapping


def build_level_pools(words: Sequence[Word]) -> Dict[int, List[Word]]:
    levels = sorted({w.hsk_level for w in words})
    level_pools: Dict[int, List[Word]] = {}
    for level in levels:
        level_pools[level] = [w for w in words if level_allows(w.hsk_level, level)]
    return level_pools


def build_level_length_pools(
    level_pools: Dict[int, List[Word]]
) -> Dict[int, Dict[int, List[Word]]]:
    pools: Dict[int, Dict[int, List[Word]]] = {}
    for level, words in level_pools.items():
        by_length: Dict[int, List[Word]] = {}
        for word in words:
            by_length.setdefault(len(word.hanzi), []).append(word)
        pools[level] = by_length
    return pools


def pick_distractors(
    target: Word,
    ability: str,
    level_pool: Sequence[Word],
    level_length_pool: Dict[int, List[Word]],
    k: int = 3,
) -> List[str]:
    correct = target.pinyin if ability == "pinyin" else target.hanzi
    target_len = len(target.hanzi)
    picks: List[str] = []
    seen = {correct}

    def add_from(pool: Sequence[Word]) -> None:
        shuffled = list(pool)
        random.shuffle(shuffled)
        for word in shuffled:
            if word.word_id == target.word_id:
                continue
            value = word.pinyin if ability == "pinyin" else word.hanzi
            if value in seen:
                continue
            picks.append(value)
            seen.add(value)
            if len(picks) >= k:
                return

    add_from(level_length_pool.get(target_len, []))
    if len(picks) < k:
        add_from(level_pool)

    if len(picks) < k:
        raise ValueError(
            "Not enough unique distractors for "
            f"{ability} word_id={target.word_id} (got {len(picks)} of {k})."
        )
    return picks[:k]


def update_cards(
    cards_path: Path,
    deps_path: Path,
    words_path: Path,
    output_path: Path,
) -> None:
    words_by_id = load_words(words_path)
    dependencies = load_dependencies(deps_path)
    all_words = list(words_by_id.values())
    level_pools = build_level_pools(all_words)
    level_length_pools = build_level_length_pools(level_pools)

    with cards_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        rows = list(reader)
        fieldnames = reader.fieldnames or []

    updated = 0
    for row in rows:
        if row.get("type") != "mcq":
            continue
        ability = row.get("ability_focus")
        if ability not in {"pinyin", "hanzi"}:
            continue
        question_id = int(row["id"])
        hanzi_ids = dependencies.get(question_id)
        if not hanzi_ids:
            raise ValueError(f"Missing dependency for question_id={question_id}.")
        if len(hanzi_ids) != 1:
            raise ValueError(
                f"Expected one dependency for question_id={question_id}, got {len(hanzi_ids)}."
            )
        word = words_by_id[hanzi_ids[0]]

        expected_answer = word.pinyin if ability == "pinyin" else word.hanzi
        if row.get("answer") != expected_answer:
            raise ValueError(
                f"Answer mismatch for question_id={question_id}: "
                f"expected {expected_answer!r}, got {row.get('answer')!r}."
            )

        level_pool = level_pools[word.hsk_level]
        length_pool = level_length_pools[word.hsk_level]
        distractors = pick_distractors(word, ability, level_pool, length_pool, k=3)
        options = [expected_answer] + distractors
        random.shuffle(options)
        row["options_json"] = json.dumps(options, ensure_ascii=False)
        updated += 1

    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Updated {updated} MCQ rows.")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Update pinyin/hanzi MCQ options with length-matched distractors."
    )
    parser.add_argument("--cards", type=Path, default=Path("generated/question_cards.csv"))
    parser.add_argument(
        "--deps", type=Path, default=Path("generated/question_dependencies.csv")
    )
    parser.add_argument("--words", type=Path, default=Path("hanzi_data/hsk3_all_words.csv"))
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    output_path = args.output or args.cards
    update_cards(args.cards, args.deps, args.words, output_path)


if __name__ == "__main__":
    main()
