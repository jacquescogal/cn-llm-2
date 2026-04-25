import csv
import gzip
import json
import os
import sqlite3
from pathlib import Path
from typing import Dict, Iterable, List, Optional, TextIO, Tuple

TONE_MAP = {
    "\u0101": "a",
    "\u00e1": "a",
    "\u01ce": "a",
    "\u00e0": "a",
    "\u0113": "e",
    "\u00e9": "e",
    "\u011b": "e",
    "\u00e8": "e",
    "\u012b": "i",
    "\u00ed": "i",
    "\u01d0": "i",
    "\u00ec": "i",
    "\u014d": "o",
    "\u00f3": "o",
    "\u01d2": "o",
    "\u00f2": "o",
    "\u016b": "u",
    "\u00fa": "u",
    "\u01d4": "u",
    "\u00f9": "u",
    "\u01d6": "u",
    "\u01d8": "u",
    "\u01da": "u",
    "\u01dc": "u",
    "\u00fc": "u",
    "\u0144": "n",
    "\u0148": "n",
    "\ue1c7": "m",
}


def strip_pinyin_tones(pinyin: str) -> str:
    chars: List[str] = []
    for ch in pinyin.lower():
        if ch in TONE_MAP:
            chars.append(TONE_MAP[ch])
        elif ch.isdigit() or ch.isspace():
            continue
        else:
            chars.append(ch)
    return "".join(chars)


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def db_path() -> Path:
    return Path(os.getenv("DB_PATH", project_root() / "backend" / "data" / "app.db"))


def get_connection() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS words (
            word_id INTEGER PRIMARY KEY,
            hanzi TEXT NOT NULL,
            pinyin TEXT NOT NULL,
            pinyin_toneless TEXT NOT NULL,
            meaning TEXT NOT NULL,
            hsk_level INTEGER NOT NULL,
            is_compound INTEGER NOT NULL,
            is_learned INTEGER NOT NULL DEFAULT 0,
            learned_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS word_map (
            parent_id INTEGER NOT NULL,
            child_id INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS question_cards (
            id INTEGER PRIMARY KEY,
            scope TEXT NOT NULL,
            ability_focus TEXT NOT NULL,
            type TEXT NOT NULL,
            prompt TEXT NOT NULL,
            options_json TEXT NOT NULL,
            answer TEXT NOT NULL,
            generation_method TEXT NOT NULL,
            hsk_level INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS question_dependencies (
            question_id INTEGER NOT NULL,
            hanzi_id INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS review_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            word_id INTEGER NOT NULL,
            status TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            completed_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS review_session_items (
            session_id INTEGER NOT NULL,
            question_id INTEGER NOT NULL,
            is_answered INTEGER NOT NULL DEFAULT 0,
            pending_correct INTEGER,
            pending_answer TEXT,
            pending_reason TEXT,
            pending_translation TEXT,
            pending_elapsed_ms INTEGER
        );

        CREATE TABLE IF NOT EXISTS card_states (
            card_id INTEGER PRIMARY KEY,
            due_ts INTEGER NOT NULL,
            stability REAL NOT NULL,
            difficulty REAL NOT NULL,
            elapsed_days INTEGER NOT NULL,
            scheduled_days INTEGER NOT NULL,
            reps INTEGER NOT NULL,
            lapses INTEGER NOT NULL,
            state INTEGER NOT NULL,
            step INTEGER,
            last_review_ts INTEGER,
            created_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS daily_snapshots (
            snapshot_date TEXT PRIMARY KEY,
            created_at INTEGER NOT NULL,
            card_total INTEGER NOT NULL,
            card_new INTEGER NOT NULL,
            card_learning INTEGER NOT NULL,
            card_mastered INTEGER NOT NULL,
            word_total INTEGER NOT NULL,
            word_new INTEGER NOT NULL,
            word_learning INTEGER NOT NULL,
            word_mastered INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_words_hsk ON words(hsk_level);
        CREATE INDEX IF NOT EXISTS idx_words_pinyin ON words(pinyin_toneless);
        CREATE INDEX IF NOT EXISTS idx_word_map_parent ON word_map(parent_id);
        CREATE INDEX IF NOT EXISTS idx_word_map_child ON word_map(child_id);
        CREATE INDEX IF NOT EXISTS idx_q_dep_qid ON question_dependencies(question_id);
        CREATE INDEX IF NOT EXISTS idx_q_dep_hanzi ON question_dependencies(hanzi_id);
        CREATE INDEX IF NOT EXISTS idx_session_word ON review_sessions(word_id);
        CREATE INDEX IF NOT EXISTS idx_card_states_due ON card_states(due_ts);
        """
    )
    ensure_session_columns(conn)
    ensure_session_item_columns(conn)
    ensure_card_state_columns(conn)
    ensure_word_columns(conn)
    conn.commit()


def ensure_session_columns(conn: sqlite3.Connection) -> None:
    cols = fetch_all(conn, "PRAGMA table_info(review_sessions)")
    names = {row["name"] for row in cols}
    if "session_type" not in names:
        conn.execute("ALTER TABLE review_sessions ADD COLUMN session_type TEXT DEFAULT 'learn'")
    if "completed_at" not in names:
        conn.execute("ALTER TABLE review_sessions ADD COLUMN completed_at INTEGER")
    conn.commit()


def ensure_session_item_columns(conn: sqlite3.Connection) -> None:
    cols = fetch_all(conn, "PRAGMA table_info(review_session_items)")
    names = {row["name"] for row in cols}
    if "pending_correct" not in names:
        conn.execute("ALTER TABLE review_session_items ADD COLUMN pending_correct INTEGER")
    if "pending_answer" not in names:
        conn.execute("ALTER TABLE review_session_items ADD COLUMN pending_answer TEXT")
    if "pending_reason" not in names:
        conn.execute("ALTER TABLE review_session_items ADD COLUMN pending_reason TEXT")
    if "pending_translation" not in names:
        conn.execute("ALTER TABLE review_session_items ADD COLUMN pending_translation TEXT")
    if "pending_elapsed_ms" not in names:
        conn.execute("ALTER TABLE review_session_items ADD COLUMN pending_elapsed_ms INTEGER")
    conn.commit()


def ensure_card_state_columns(conn: sqlite3.Connection) -> None:
    cols = fetch_all(conn, "PRAGMA table_info(card_states)")
    names = {row["name"] for row in cols}
    if "step" not in names:
        conn.execute("ALTER TABLE card_states ADD COLUMN step INTEGER")
    if "created_at" not in names:
        conn.execute("ALTER TABLE card_states ADD COLUMN created_at INTEGER")
    conn.commit()


def ensure_word_columns(conn: sqlite3.Connection) -> None:
    cols = fetch_all(conn, "PRAGMA table_info(words)")
    names = {row["name"] for row in cols}
    if "learned_at" not in names:
        conn.execute("ALTER TABLE words ADD COLUMN learned_at INTEGER")
    conn.commit()


def table_has_rows(conn: sqlite3.Connection, table: str) -> bool:
    cur = conn.execute(f"SELECT 1 FROM {table} LIMIT 1")
    return cur.fetchone() is not None


def resolve_seed_csv(csv_path: Path) -> Optional[Path]:
    if csv_path.exists():
        return csv_path
    gz_path = csv_path.with_suffix(csv_path.suffix + ".gz")
    if gz_path.exists():
        return gz_path
    return None


def open_seed_csv(csv_path: Path) -> TextIO:
    if csv_path.suffix == ".gz":
        return gzip.open(csv_path, mode="rt", newline="", encoding="utf-8")
    return csv_path.open(newline="", encoding="utf-8")


def load_words(conn: sqlite3.Connection, csv_path: Path) -> None:
    with csv_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        rows = [
            (
                int(row["word_id"]),
                row["hanzi"].strip(),
                row["pinyin"].strip(),
                strip_pinyin_tones(row["pinyin"]),
                row["meaning"].strip(),
                int(row["hsk_level"]),
                int(row["is_compound"]),
            )
            for row in reader
        ]
    conn.executemany(
        """
        INSERT INTO words (
            word_id, hanzi, pinyin, pinyin_toneless, meaning, hsk_level, is_compound
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    conn.commit()


def load_word_map(conn: sqlite3.Connection, csv_path: Path) -> None:
    with csv_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        rows = [(int(row["parent_id"]), int(row["child_id"])) for row in reader]
    conn.executemany("INSERT INTO word_map (parent_id, child_id) VALUES (?, ?)", rows)
    conn.commit()


def load_question_cards(conn: sqlite3.Connection, csv_path: Path) -> None:
    with open_seed_csv(csv_path) as handle:
        reader = csv.DictReader(handle)
        rows = [
            (
                int(row["id"]),
                row["scope"],
                row["ability_focus"],
                row["type"],
                row["prompt"],
                row["options_json"],
                row["answer"],
                row["generation_method"],
                int(row["hsk_level"]),
            )
            for row in reader
        ]
    conn.executemany(
        """
        INSERT INTO question_cards (
            id, scope, ability_focus, type, prompt, options_json, answer, generation_method, hsk_level
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    conn.commit()


def load_question_dependencies(conn: sqlite3.Connection, csv_path: Path) -> None:
    with open_seed_csv(csv_path) as handle:
        reader = csv.DictReader(handle)
        rows = [(int(row["question_id"]), int(row["hanzi_id"])) for row in reader]
    conn.executemany(
        "INSERT INTO question_dependencies (question_id, hanzi_id) VALUES (?, ?)", rows
    )
    conn.commit()


def init_db() -> None:
    root = project_root()
    word_csv = root / "hanzi_data" / "hsk3_all_words.csv"
    map_csv = root / "hanzi_data" / "hsk3_word_map.csv"
    questions_csv = root / "generated" / "question_cards.csv"
    deps_csv = root / "generated" / "question_dependencies.csv"
    questions_seed = resolve_seed_csv(questions_csv)
    deps_seed = resolve_seed_csv(deps_csv)

    conn = get_connection()
    try:
        init_schema(conn)
        if not table_has_rows(conn, "words"):
            load_words(conn, word_csv)
        if not table_has_rows(conn, "word_map") and map_csv.exists():
            load_word_map(conn, map_csv)
        if questions_seed is not None and not table_has_rows(conn, "question_cards"):
            load_question_cards(conn, questions_seed)
        if deps_seed is not None and not table_has_rows(conn, "question_dependencies"):
            load_question_dependencies(conn, deps_seed)
    finally:
        conn.close()


def fetch_all(conn: sqlite3.Connection, query: str, params: Tuple = ()) -> List[sqlite3.Row]:
    cur = conn.execute(query, params)
    return list(cur.fetchall())


def fetch_one(conn: sqlite3.Connection, query: str, params: Tuple = ()) -> Optional[sqlite3.Row]:
    cur = conn.execute(query, params)
    return cur.fetchone()
