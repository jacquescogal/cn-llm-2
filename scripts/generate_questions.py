#!/usr/bin/env python3
"""
Generate question cards and dependencies from hanzi_data/hsk3_all_words.csv.

Usage:
  python3 scripts/generate_questions.py

Requires:
  pip install openai python-dotenv
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import random
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from dotenv import load_dotenv


CARD_COLUMNS = [
    "id",
    "scope",
    "ability_focus",
    "type",
    "prompt",
    "options_json",
    "answer",
    "generation_method",
    "hsk_level",
]
DEPENDENCY_COLUMNS = ["question_id", "hanzi_id"]

TONE_MAP: Dict[str, Tuple[str, int]] = {
    "\u0101": ("a", 1),
    "\u00e1": ("a", 2),
    "\u01ce": ("a", 3),
    "\u00e0": ("a", 4),
    "\u0113": ("e", 1),
    "\u00e9": ("e", 2),
    "\u011b": ("e", 3),
    "\u00e8": ("e", 4),
    "\u012b": ("i", 1),
    "\u00ed": ("i", 2),
    "\u01d0": ("i", 3),
    "\u00ec": ("i", 4),
    "\u014d": ("o", 1),
    "\u00f3": ("o", 2),
    "\u01d2": ("o", 3),
    "\u00f2": ("o", 4),
    "\u016b": ("u", 1),
    "\u00fa": ("u", 2),
    "\u01d4": ("u", 3),
    "\u00f9": ("u", 4),
    "\u01d6": ("\u00fc", 1),
    "\u01d8": ("\u00fc", 2),
    "\u01da": ("\u00fc", 3),
    "\u01dc": ("\u00fc", 4),
    "\u00fc": ("\u00fc", 0),
    "\u0144": ("n", 2),
    "\u0148": ("n", 3),
    "\ue1c7": ("m", 2),
}
VOWELS = set("aeiou\u00fc")


@dataclass(frozen=True)
class Word:
    word_id: int
    hanzi: str
    pinyin: str
    meaning: str
    hsk_level: int
    is_compound: bool
    pinyin_base: str
    tone_signature: str


def normalize_pinyin(pinyin: str) -> str:
    chars: List[str] = []
    for ch in pinyin.lower():
        if ch in TONE_MAP:
            chars.append(TONE_MAP[ch][0])
        elif ch.isdigit():
            continue
        elif ch == " ":
            continue
        else:
            chars.append(ch)
    return "".join(chars)


def extract_tone_targets(pinyin: str) -> Tuple[str, List[Dict[str, int]]]:
    toneless_chars: List[str] = []
    targets: List[Dict[str, int]] = []
    for ch in pinyin:
        if ch in TONE_MAP:
            base, tone = TONE_MAP[ch]
            targets.append({"index": len(toneless_chars), "tone": tone})
            toneless_chars.append(base)
        else:
            toneless_chars.append(ch)
    toneless = "".join(toneless_chars)
    if not targets:
        for idx, ch in enumerate(toneless):
            if ch.lower() in VOWELS:
                targets.append({"index": idx, "tone": 0})
                break
    return toneless, targets


def tone_signature(pinyin: str) -> str:
    tones = []
    for ch in pinyin:
        if ch in TONE_MAP and TONE_MAP[ch][1] != 0:
            tones.append(str(TONE_MAP[ch][1]))
    return ".".join(tones) if tones else "0"


def seed_for_key(key: str) -> int:
    return int(hashlib.sha256(key.encode("utf-8")).hexdigest(), 16) % (2**32)


def deterministic_sample(items: List[Any], k: int, key: str) -> List[Any]:
    rng = random.Random(seed_for_key(key))
    items_copy = list(items)
    rng.shuffle(items_copy)
    return items_copy[:k]


def load_words(path: Path) -> List[Word]:
    words: List[Word] = []
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            word_id = int(row["word_id"])
            pinyin = row["pinyin"].strip()
            base = normalize_pinyin(pinyin)
            words.append(
                Word(
                    word_id=word_id,
                    hanzi=row["hanzi"].strip(),
                    pinyin=pinyin,
                    meaning=row["meaning"].strip(),
                    hsk_level=int(row["hsk_level"]),
                    is_compound=row["is_compound"].strip() == "1",
                    pinyin_base=base,
                    tone_signature=tone_signature(pinyin),
                )
            )
    return words


def build_indexes(words: List[Word]) -> Tuple[Dict[int, Word], Dict[int, List[Word]], Dict[str, List[Word]]]:
    by_id = {w.word_id: w for w in words}
    by_level: Dict[int, List[Word]] = {}
    by_pinyin_base: Dict[str, List[Word]] = {}

    for word in words:
        by_level.setdefault(word.hsk_level, []).append(word)
        by_pinyin_base.setdefault(word.pinyin_base, []).append(word)
    return by_id, by_level, by_pinyin_base


def level_allows(candidate_level: int, target_level: int) -> bool:
    if target_level == 0:
        return True
    if candidate_level == 0:
        return False
    return candidate_level <= target_level


def pick_pinyin_distractors(
    word: Word, words: List[Word], k: int
) -> List[str]:
    candidates = [
        w.pinyin
        for w in words
        if w.word_id != word.word_id and level_allows(w.hsk_level, word.hsk_level)
    ]
    candidates = list(dict.fromkeys(candidates))
    if len(candidates) < k:
        candidates = list(dict.fromkeys([w.pinyin for w in words if w.word_id != word.word_id]))
    return deterministic_sample(candidates, k, f"pinyin-{word.word_id}")


def pick_hanzi_distractors(
    word: Word, words: List[Word], by_pinyin_base: Dict[str, List[Word]], k: int
) -> List[str]:
    same_base = [
        w
        for w in by_pinyin_base.get(word.pinyin_base, [])
        if w.word_id != word.word_id and level_allows(w.hsk_level, word.hsk_level)
    ]
    diff_tone = [w for w in same_base if w.tone_signature != word.tone_signature]
    same_tone = [w for w in same_base if w.tone_signature == word.tone_signature]
    picks: List[str] = []
    if diff_tone:
        picks.extend(deterministic_sample([w.hanzi for w in diff_tone], k, f"hanzi-diff-{word.word_id}"))
    if len(picks) < k and same_tone:
        remaining = k - len(picks)
        picks.extend(
            deterministic_sample([w.hanzi for w in same_tone], remaining, f"hanzi-same-{word.word_id}")
        )
    if len(picks) < k:
        remaining = k - len(picks)
        other = [
            w.hanzi
            for w in words
            if w.word_id != word.word_id and level_allows(w.hsk_level, word.hsk_level)
        ]
        picks.extend(deterministic_sample(list(dict.fromkeys(other)), remaining, f"hanzi-any-{word.word_id}"))
    return picks[:k]


def pick_meaning_fallback(word: Word, words: List[Word], k: int) -> List[str]:
    candidates = [
        w.meaning
        for w in words
        if w.word_id != word.word_id and level_allows(w.hsk_level, word.hsk_level)
    ]
    candidates = list(dict.fromkeys(candidates))
    return deterministic_sample(candidates, k, f"meaning-fallback-{word.word_id}")


def ensure_unique(options: List[str], correct: str) -> List[str]:
    seen = set()
    deduped: List[str] = []
    for opt in options:
        clean = opt.strip()
        if not clean:
            continue
        if clean == correct:
            continue
        if clean.lower() in seen:
            continue
        seen.add(clean.lower())
        deduped.append(clean)
    return deduped


def shuffle_options(options: List[str], key: str) -> List[str]:
    rng = random.Random(seed_for_key(key))
    shuffled = list(options)
    rng.shuffle(shuffled)
    return shuffled


def cache_file(cache_dir: Path, prefix: str, key: str) -> Path:
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()
    return cache_dir / f"{prefix}_{digest}.json"


def load_cache(cache_dir: Path, prefix: str, key: str) -> Optional[Dict[str, Any]]:
    path = cache_file(cache_dir, prefix, key)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def save_cache(cache_dir: Path, prefix: str, key: str, payload: Dict[str, Any]) -> None:
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_file(cache_dir, prefix, key)
    payload = dict(payload)
    payload["cache_key"] = key
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def append_jsonl(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(data, ensure_ascii=False) + "\n")


def load_id_map(path: Path) -> Tuple[Dict[str, int], int]:
    if not path.exists():
        return {}, 1
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("keys", {}), payload.get("next_id", 1)


def save_id_map(path: Path, key_map: Dict[str, int], next_id: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"next_id": next_id, "keys": key_map}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def get_question_id(key_map: Dict[str, int], next_id: int, key: str) -> Tuple[int, int]:
    if key in key_map:
        return key_map[key], next_id
    assigned = next_id
    key_map[key] = assigned
    return assigned, next_id + 1


def load_existing_cards(path: Path) -> Dict[int, Dict[str, str]]:
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        return {int(row["id"]): row for row in reader}


def load_existing_dependencies(path: Path) -> List[Tuple[int, int]]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        return [(int(row["question_id"]), int(row["hanzi_id"])) for row in reader]


def write_cards(path: Path, rows: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_suffix(path.suffix + ".tmp")
    with temp_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CARD_COLUMNS)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
    os.replace(temp_path, path)


def write_dependencies(path: Path, rows: List[Tuple[int, int]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_suffix(path.suffix + ".tmp")
    with temp_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=DEPENDENCY_COLUMNS)
        writer.writeheader()
        for question_id, hanzi_id in rows:
            writer.writerow({"question_id": question_id, "hanzi_id": hanzi_id})
    os.replace(temp_path, path)


def append_journal(path: Path, card_key: str, row: Dict[str, Any], deps: Iterable[int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    entry = {"card_key": card_key, "row": row, "deps": list(deps)}
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False) + "\n")


def load_journal(path: Path) -> Tuple[Dict[int, Dict[str, Any]], List[Tuple[int, int]], Dict[str, int]]:
    if not path.exists():
        return {}, [], {}
    cards: Dict[int, Dict[str, Any]] = {}
    deps: List[Tuple[int, int]] = []
    key_map_updates: Dict[str, int] = {}
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            row = entry.get("row")
            if not isinstance(row, dict):
                continue
            if "id" not in row:
                continue
            card_id = int(row["id"])
            cards[card_id] = row
            for hanzi_id in entry.get("deps", []):
                deps.append((card_id, int(hanzi_id)))
            card_key = entry.get("card_key")
            if isinstance(card_key, str):
                key_map_updates[card_key] = card_id
    return cards, deps, key_map_updates


def build_group_ids(
    words: List[Word], seed_key: str, fill_to_five: bool, round_index: int = 0
) -> List[List[int]]:
    rng = random.Random(seed_for_key(f"{seed_key}-round-{round_index}"))
    ids = [w.word_id for w in words]
    rng.shuffle(ids)
    groups = [ids[i : i + 5] for i in range(0, len(ids), 5)]
    if groups and len(groups[-1]) < 5 and fill_to_five:
        needed = 5 - len(groups[-1])
        filler = ids[:-len(groups[-1])]
        if filler:
            groups[-1].extend(filler[:needed])
        elif groups[-1]:
            groups[-1].extend(groups[-1][:needed])
    return groups


def group_signature(group_ids: List[int]) -> Tuple[int, ...]:
    return tuple(sorted(group_ids))


def parse_group_key(key: str) -> Optional[Dict[str, Any]]:
    parts = key.split("|")
    if len(parts) < 5 or parts[0] != "group":
        return None
    if parts[2] == "cloze":
        level = int(parts[3].replace("hsk", ""))
        ids = [int(item) for item in parts[4].split("-") if item]
        return {"type": "cloze", "level": level, "label": None, "ids": ids}
    if parts[2] == "drag_drop" and len(parts) >= 6:
        level = int(parts[3].replace("hsk", ""))
        label = parts[4]
        ids = [int(item) for item in parts[5].split("-") if item]
        return {"type": "drag_drop", "level": level, "label": label, "ids": ids}
    return None


def openai_client() -> Any:
    try:
        from openai import OpenAI
    except ImportError as exc:
        raise SystemExit("Missing dependency: pip install openai") from exc

    return OpenAI()


def request_json(
    client: Any,
    model: str,
    system_prompt: str,
    user_prompt: str,
    log_path: Path,
    cache_key: str,
) -> Dict[str, Any]:
    response = client.chat.completions.create(
        model=model,
        temperature=0,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        response_format={"type": "json_object"},
    )
    payload = response.model_dump()
    append_jsonl(
        log_path,
        {
            "timestamp": int(time.time()),
            "cache_key": cache_key,
            "system_prompt": system_prompt,
            "user_prompt": user_prompt,
            "response": payload,
        },
    )
    content = response.choices[0].message.content or "{}"
    return json.loads(content)


def generate_meaning_distractors(word: Word, words: List[Word]) -> List[str]:
    return pick_meaning_fallback(word, words, 3)


def generate_sentence_mcq(
    client: Any,
    model: str,
    log_path: Path,
    cache_dir: Path,
    word: Word,
) -> Dict[str, Any]:
    cache_key = f"sentence|{word.word_id}"
    cached = load_cache(cache_dir, "sentence", cache_key)
    if cached:
        return cached
    prompt = (
        "Create a short Chinese sentence that uses the target word, then replace the target word with \"____\".\n"
        "Return JSON:\n"
        "{\n"
        "  \"sentence\": \"... ____ ...\"\n"
        "}\n"
        f"Target word: {word.hanzi} ({word.meaning})\n"
        f"HSK level: {word.hsk_level}\n"
        "Rules: use only vocabulary <= the HSK level, and include the target word once."
    )
    data = request_json(
        client,
        model,
        "You generate HSK-appropriate Chinese sentences.",
        prompt,
        log_path,
        cache_key,
    )
    sentence = data.get("sentence", "").strip()
    payload = {"sentence": sentence}
    save_cache(cache_dir, "sentence", cache_key, payload)
    return payload


def generate_cloze_passage(
    client: Any,
    model: str,
    log_path: Path,
    cache_dir: Path,
    hsk_level: int,
    group: List[Word],
    max_retries: int = 2,
) -> Dict[str, Any]:
    ids = "-".join(str(w.word_id) for w in group)
    cache_key = f"cloze|{hsk_level}|{ids}"
    cached = load_cache(cache_dir, "cloze", cache_key)
    if cached:
        return cached
    placeholders = [f"[{idx + 1}]" for idx in range(len(group))]
    target_map = [
        {"placeholder": placeholders[idx], "hanzi": group[idx].hanzi, "meaning": group[idx].meaning}
        for idx in range(len(group))
    ]
    prompt = (
        "Write a structured Chinese passage (2-4 sentences) using only vocabulary <= the given HSK level.\n"
        "Replace each target word with its placeholder, and ensure every placeholder appears at least once.\n"
        "Return JSON:\n"
        "{\n"
        "  \"passage\": \"... [1] ... [2] ...\",\n"
        "  \"blanks\": [\n"
        "    {\"placeholder\": \"[1]\", \"hanzi\": \"...\"}\n"
        "  ]\n"
        "}\n"
        f"HSK level: {hsk_level}\n"
        f"Targets: {json.dumps(target_map, ensure_ascii=False)}"
    )
    data: Dict[str, Any] = {}
    for _ in range(max_retries):
        data = request_json(
            client,
            model,
            "You generate HSK-appropriate cloze passages.",
            prompt,
            log_path,
            cache_key,
        )
        blanks = data.get("blanks", [])
        used = {item.get("hanzi") for item in blanks}
        if all(word.hanzi in used for word in group):
            break
    payload = {
        "passage": data.get("passage", "").strip(),
        "blanks": data.get("blanks", []),
    }
    save_cache(cache_dir, "cloze", cache_key, payload)
    return payload


def make_prompt_json(payload: Dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False)


def make_options_json(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False)


def make_answer_json(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate question cards.")
    parser.add_argument("--data", default="hanzi_data/hsk3_all_words.csv")
    parser.add_argument("--out-dir", default="generated")
    parser.add_argument("--limit", type=int, default=0, help="Limit number of words processed.")
    parser.add_argument("--skip-genai", action="store_true", help="Skip GPT generations.")
    parser.add_argument(
        "--min-group-relations",
        type=int,
        default=1,
        help="Minimum group cards per word for each group type (cloze and drag_drop).",
    )
    args = parser.parse_args()

    load_dotenv()
    model = os.getenv("OPENAI_MODEL", "gpt-4.1")
    if not args.skip_genai and not os.getenv("OPENAI_API_KEY"):
        raise SystemExit("OPENAI_API_KEY is required. Copy .env.template to .env and set it.")
    client = None if args.skip_genai else openai_client()

    data_path = Path(args.data)
    out_dir = Path(args.out_dir)
    cache_dir = out_dir / "gpt_cache"
    log_path = out_dir / "gpt_logs.jsonl"
    journal_path = out_dir / "question_journal.jsonl"
    id_map_path = out_dir / "question_id_map.json"
    cards_path = out_dir / "question_cards.csv"
    deps_path = out_dir / "question_dependencies.csv"

    words = load_words(data_path)
    if args.limit:
        words = words[: args.limit]
    by_id, by_level, by_pinyin_base = build_indexes(words)

    key_map, next_id = load_id_map(id_map_path)
    existing_cards = load_existing_cards(cards_path)
    existing_deps = load_existing_dependencies(deps_path)
    journal_cards, journal_deps, journal_key_updates = load_journal(journal_path)
    if journal_key_updates:
        key_map.update(journal_key_updates)
    relation_counts = {
        "cloze": {word.word_id: 0 for word in words},
        "drag_drop": {word.word_id: 0 for word in words},
    }
    used_group_signatures: Dict[Tuple[str, Optional[str]], set] = {}

    for key in key_map:
        parsed = parse_group_key(key)
        if not parsed:
            continue
        sig_key = (parsed["type"], parsed["label"])
        used_group_signatures.setdefault(sig_key, set()).add(group_signature(parsed["ids"]))
        for word_id in set(parsed["ids"]):
            if word_id in relation_counts.get(parsed["type"], {}):
                relation_counts[parsed["type"]][word_id] += 1
    card_rows: Dict[int, Dict[str, Any]] = {**existing_cards, **journal_cards}
    dep_rows: List[Tuple[int, int]] = list(existing_deps) + list(journal_deps)
    if card_rows:
        max_id = max(card_rows)
        if next_id <= max_id:
            next_id = max_id + 1
            save_id_map(id_map_path, key_map, next_id)

    level_totals = {level: len(items) for level, items in by_level.items()}
    level_seen = {level: 0 for level in by_level}
    ordered_words = sorted(words, key=lambda w: (w.hsk_level, w.word_id))
    levels = sorted({w.hsk_level for w in words})
    pool_by_level: Dict[int, List[Word]] = {}
    pool_by_level_label: Dict[Tuple[str, int], List[Word]] = {}
    for level in levels:
        pool_by_level[level] = [w for w in ordered_words if w.hsk_level <= level]
        pool_by_level_label[("single", level)] = [
            w for w in ordered_words if w.hsk_level <= level and not w.is_compound
        ]
        pool_by_level_label[("compound", level)] = [
            w for w in ordered_words if w.hsk_level <= level and w.is_compound
        ]

    def card_exists(card_key: str) -> bool:
        question_id = key_map.get(card_key)
        return question_id in card_rows if question_id is not None else False

    def upsert_card(card_key: str, row: Dict[str, Any], deps: Iterable[int]) -> None:
        nonlocal next_id
        question_id, next_id = get_question_id(key_map, next_id, card_key)
        if question_id in card_rows:
            return
        row["id"] = question_id
        card_rows[question_id] = row
        for hanzi_id in deps:
            dep_rows.append((question_id, hanzi_id))
        append_journal(journal_path, card_key, row, deps)
        save_id_map(id_map_path, key_map, next_id)

    def add_group_card(
        card_key: str,
        row: Dict[str, Any],
        group_ids: List[int],
        signature_key: Tuple[str, Optional[str]],
        group_type: str,
    ) -> bool:
        signature = group_signature(group_ids)
        used_group_signatures.setdefault(signature_key, set())
        if signature in used_group_signatures[signature_key]:
            return False
        used_group_signatures[signature_key].add(signature)
        if card_exists(card_key):
            return False
        upsert_card(card_key, row, group_ids)
        for word_id in set(group_ids):
            if word_id in relation_counts.get(group_type, {}):
                relation_counts[group_type][word_id] += 1
        return True

    def group_can_add(
        signature_key: Tuple[str, Optional[str]], group_ids: List[int], card_key: str
    ) -> bool:
        signature = group_signature(group_ids)
        if signature in used_group_signatures.get(signature_key, set()):
            return False
        if card_exists(card_key):
            return False
        return True

    def get_pool(level: int, label: Optional[str]) -> List[Word]:
        if label is None:
            return pool_by_level.get(level, [])
        return pool_by_level_label.get((label, level), [])

    def build_group_for_word(
        word: Word,
        pool: List[Word],
        group_type: str,
        label: Optional[str],
        round_index: int,
        attempt: int,
    ) -> List[int]:
        others = [w.word_id for w in pool if w.word_id != word.word_id]
        seed_key = f"group-{group_type}-{label or 'all'}-{word.word_id}-r{round_index}-a{attempt}"
        if len(others) >= 4:
            picks = deterministic_sample(others, 4, seed_key)
        else:
            picks = list(others)
            while len(picks) < 4:
                if others:
                    picks.append(others[len(picks) % len(others)])
                else:
                    picks.append(word.word_id)
        return [word.word_id] + picks

    def flush_outputs() -> None:
        sorted_cards = [card_rows[k] for k in sorted(card_rows)]
        write_cards(cards_path, sorted_cards)
        unique_deps = sorted(set(dep_rows))
        write_dependencies(deps_path, unique_deps)
        journal_path.write_text("", encoding="utf-8")

    for word in words:
        # MCQ meaning (GenAI)
        key = f"single|meaning|mcq|{word.word_id}"
        if not card_exists(key):
            distractors = generate_meaning_distractors(word, words)
            options = shuffle_options([word.meaning] + distractors, f"meaning-options-{word.word_id}")
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "meaning",
                    "type": "mcq",
                    "prompt": make_prompt_json({"hanzi": word.hanzi, "pinyin": word.pinyin}),
                    "options_json": make_options_json(options),
                    "answer": word.meaning,
                    "generation_method": "rule_based",
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        # MCQ pinyin (rule-based)
        key = f"single|pinyin|mcq|{word.word_id}"
        if not card_exists(key):
            distractors = pick_pinyin_distractors(word, words, 3)
            options = shuffle_options([word.pinyin] + distractors, f"pinyin-options-{word.word_id}")
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "pinyin",
                    "type": "mcq",
                    "prompt": make_prompt_json({"hanzi": word.hanzi, "meaning": word.meaning}),
                    "options_json": make_options_json(options),
                    "answer": word.pinyin,
                    "generation_method": "rule_based",
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        # MCQ hanzi (rule-based)
        key = f"single|hanzi|mcq|{word.word_id}"
        if not card_exists(key):
            distractors = pick_hanzi_distractors(word, words, by_pinyin_base, 3)
            options = shuffle_options([word.hanzi] + distractors, f"hanzi-options-{word.word_id}")
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "hanzi",
                    "type": "mcq",
                    "prompt": make_prompt_json({"meaning": word.meaning, "pinyin": word.pinyin}),
                    "options_json": make_options_json(options),
                    "answer": word.hanzi,
                    "generation_method": "rule_based",
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        # MCQ tone (rule-based with dropdowns)
        key = f"single|tone|mcq|{word.word_id}"
        if not card_exists(key):
            toneless, targets = extract_tone_targets(word.pinyin)
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "tone",
                    "type": "mcq",
                    "prompt": make_prompt_json(
                        {
                            "hanzi": word.hanzi,
                            "meaning": word.meaning,
                            "pinyin_toneless": toneless,
                            "tone_targets": targets,
                        }
                    ),
                    "options_json": make_options_json({"options": [0, 1, 2, 3, 4]}),
                    "answer": make_answer_json([t["tone"] for t in targets]),
                    "generation_method": "rule_based",
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        # Sentence MCQ (GenAI)
        key = f"single|hanzi|sentence|{word.word_id}"
        if not card_exists(key):
            candidates = [
                w
                for w in words
                if w.word_id != word.word_id and level_allows(w.hsk_level, word.hsk_level)
            ]
            if args.skip_genai:
                sentence_payload = {"sentence": f"____ {word.hanzi}"}
                generation_method = "rule_based"
            else:
                sentence_payload = generate_sentence_mcq(client, model, log_path, cache_dir, word)
                generation_method = "genai"
            distractor_pool = [w.hanzi for w in candidates]
            if len(distractor_pool) < 3:
                distractor_pool = [w.hanzi for w in words if w.word_id != word.word_id]
            distractors = deterministic_sample(
                list(dict.fromkeys(distractor_pool)), 3, f"sentence-distractors-{word.word_id}"
            )
            options = shuffle_options(
                [word.hanzi] + distractors, f"sentence-options-{word.word_id}"
            )
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "hanzi",
                    "type": "sentence",
                    "prompt": make_prompt_json({"sentence": sentence_payload.get("sentence", ""), "blank": "____"}),
                    "options_json": make_options_json(options),
                    "answer": word.hanzi,
                    "generation_method": generation_method,
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        # Open-ended meaning (GenAI sentence reused, evaluation at runtime)
        key = f"single|meaning|open_sentence|{word.word_id}"
        if not card_exists(key):
            if args.skip_genai:
                sentence_payload = {"sentence": f"{word.hanzi}"}
                generation_method = "rule_based"
            else:
                sentence_payload = generate_sentence_mcq(client, model, log_path, cache_dir, word)
                generation_method = "genai"
            sentence = sentence_payload.get("sentence", "")
            sentence_full = sentence.replace("____", word.hanzi)
            upsert_card(
                key,
                {
                    "scope": "single",
                    "ability_focus": "meaning",
                    "type": "open_meaning",
                    "prompt": make_prompt_json({"sentence": sentence_full}),
                    "options_json": make_options_json({}),
                    "answer": word.meaning,
                    "generation_method": generation_method,
                    "hsk_level": word.hsk_level,
                },
                [word.word_id],
            )

        level_seen[word.hsk_level] += 1
        if level_seen[word.hsk_level] == level_totals.get(word.hsk_level, 0):
            flush_outputs()

    min_group_relations = max(0, args.min_group_relations)

    # Group cloze passages (GenAI) - current word + 4 random from current HSK and lower
    signature_key = ("cloze", None)
    round_index = 0
    no_progress = 0
    while (
        any(relation_counts["cloze"][w.word_id] < min_group_relations for w in ordered_words)
        and no_progress < 5
    ):
        added_any = False
        for word in ordered_words:
            if relation_counts["cloze"][word.word_id] >= min_group_relations:
                continue
            pool = get_pool(word.hsk_level, None)
            if not pool:
                continue
            for attempt in range(10):
                group_ids = build_group_for_word(
                    word, pool, "cloze", None, round_index, attempt
                )
                key = f"group|hanzi|cloze|hsk{word.hsk_level}|{'-'.join(map(str, group_ids))}"
                if not group_can_add(signature_key, group_ids, key):
                    continue
                group = [by_id[word_id] for word_id in group_ids]
                if args.skip_genai:
                    payload = {
                        "passage": " ".join([f"[{idx+1}]" for idx in range(len(group))]),
                        "blanks": [
                            {"placeholder": f"[{idx+1}]", "hanzi": w.hanzi}
                            for idx, w in enumerate(group)
                        ],
                    }
                    generation_method = "rule_based"
                else:
                    payload = generate_cloze_passage(
                        client, model, log_path, cache_dir, word.hsk_level, group
                    )
                    generation_method = "genai"
                if add_group_card(
                    key,
                    {
                        "scope": "group",
                        "ability_focus": "hanzi",
                        "type": "cloze",
                        "prompt": make_prompt_json(
                            {
                                "passage": payload.get("passage", ""),
                                "blanks": payload.get("blanks", []),
                            }
                        ),
                        "options_json": make_options_json({}),
                        "answer": make_answer_json(
                            {
                                item["placeholder"]: item["hanzi"]
                                for item in payload.get("blanks", [])
                            }
                        ),
                        "generation_method": generation_method,
                        "hsk_level": word.hsk_level,
                    },
                    group_ids,
                    signature_key,
                    "cloze",
                ):
                    added_any = True
                break
        if added_any:
            no_progress = 0
        else:
            no_progress += 1
        round_index += 1
    if any(relation_counts["cloze"][w.word_id] < min_group_relations for w in ordered_words):
        print("Warning: unable to reach min relations for cloze words.")
    flush_outputs()

    # Group drag & drop (rule-based) - current word + 4 random from current HSK and lower
    for label in ("single", "compound"):
        group_words = [w for w in ordered_words if w.is_compound == (label == "compound")]
        if not group_words:
            continue
        signature_key = ("drag_drop", label)
        round_index = 0
        no_progress = 0
        while (
            any(
                relation_counts["drag_drop"][w.word_id] < min_group_relations
                for w in group_words
            )
            and no_progress < 5
        ):
            added_any = False
            for word in group_words:
                if relation_counts["drag_drop"][word.word_id] >= min_group_relations:
                    continue
                pool = get_pool(word.hsk_level, label)
                if not pool:
                    continue
                for attempt in range(10):
                    group_ids = build_group_for_word(
                        word, pool, "drag_drop", label, round_index, attempt
                    )
                    key = (
                        f"group|hanzi|drag_drop|hsk{word.hsk_level}|{label}|"
                        f"{'-'.join(map(str, group_ids))}"
                    )
                    if not group_can_add(signature_key, group_ids, key):
                        continue
                    group = [by_id[word_id] for word_id in group_ids]
                    items = [w.hanzi for w in group]
                    shuffled = shuffle_options(
                        items,
                        f"dnd-items-{word.hsk_level}-{label}-{'-'.join(map(str, group_ids))}",
                    )
                    if add_group_card(
                        key,
                        {
                            "scope": "group",
                            "ability_focus": "hanzi",
                            "type": "drag_drop",
                            "prompt": make_prompt_json({"slots": [1, 2, 3, 4, 5]}),
                            "options_json": make_options_json({"items": shuffled}),
                            "answer": make_answer_json(
                                {str(idx + 1): hanzi for idx, hanzi in enumerate(items)}
                            ),
                            "generation_method": "rule_based",
                            "hsk_level": word.hsk_level,
                        },
                        group_ids,
                        signature_key,
                        "drag_drop",
                    ):
                        added_any = True
                    break
            if added_any:
                no_progress = 0
            else:
                no_progress += 1
            round_index += 1
        if any(
            relation_counts["drag_drop"][w.word_id] < min_group_relations for w in group_words
        ):
            print(f"Warning: unable to reach min relations for drag_drop {label} words.")
        flush_outputs()

    # Persist outputs
    save_id_map(id_map_path, key_map, next_id)
    sorted_cards = [card_rows[k] for k in sorted(card_rows)]
    write_cards(cards_path, sorted_cards)
    unique_deps = sorted(set(dep_rows))
    write_dependencies(deps_path, unique_deps)


if __name__ == "__main__":
    main()
