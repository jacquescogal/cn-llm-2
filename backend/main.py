import json
import time
import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from datetime import datetime, timedelta, timezone, date
from pydantic import BaseModel

try:
    from backend.app.db import fetch_all, fetch_one, get_connection, init_db, strip_pinyin_tones
except ModuleNotFoundError:
    from app.db import fetch_all, fetch_one, get_connection, init_db, strip_pinyin_tones
try:
    from backend.app.llm import chat_about_question, chat_about_word, evaluate_open_meaning
except ModuleNotFoundError:
    from app.llm import chat_about_question, chat_about_word, evaluate_open_meaning
try:
    from backend.app.fsrs_util import (
        card_from_row,
        new_card_state,
        rating_from_performance,
        review_card_state,
    )
except ModuleNotFoundError:
    from app.fsrs_util import (
        card_from_row,
        new_card_state,
        rating_from_performance,
        review_card_state,
    )

app = FastAPI(title="Hanzi Learning API")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class WordDTO(BaseModel):
    word_id: int
    hanzi: str
    pinyin: str
    meaning: str
    hsk_level: int
    is_compound: bool
    is_learned: bool
    learned_at: Optional[int] = None


class WordRequirementDTO(BaseModel):
    word_id: int
    hanzi: str
    pinyin: str
    meaning: str
    is_learned: bool


class QuestionDTO(BaseModel):
    id: int
    scope: str
    ability_focus: str
    type: str
    prompt: Dict[str, Any]
    options: Any
    hsk_level: int


class WordCardStateDTO(BaseModel):
    question_id: int
    scope: str
    ability_focus: str
    type: str
    hsk_level: int
    due_ts: int
    stability: float
    difficulty: float
    reps: int
    learned_at: Optional[int] = None


class WordMatchDTO(BaseModel):
    start: int
    end: int
    word: WordDTO
    children: Optional[List[WordRequirementDTO]] = None


class LearnResponse(BaseModel):
    status: str
    session_id: Optional[int] = None
    total_questions: Optional[int] = None
    missing_children: Optional[List[WordRequirementDTO]] = None


class AnswerRequest(BaseModel):
    question_id: int
    answer: Any
    elapsed_ms: Optional[int] = None


class AnswerResponse(BaseModel):
    correct: bool
    session_complete: bool
    next_question: Optional[QuestionDTO] = None
    reason: Optional[str] = None
    translation: Optional[str] = None
    correct_answer: Optional[Any] = None
    needs_confirmation: bool = False


class ChatMessage(BaseModel):
    role: str
    content: str


class WordChatRequest(BaseModel):
    messages: List[ChatMessage]


class WordChatResponse(BaseModel):
    message: str


class QuestionChatRequest(BaseModel):
    messages: List[ChatMessage]


class QuestionChatResponse(BaseModel):
    message: str


class OpenMeaningConfirmRequest(BaseModel):
    question_id: int
    accept: bool


class ReviewSessionRequest(BaseModel):
    mode: str
    count: Optional[int] = None


class ReviewSessionResponse(BaseModel):
    session_id: int
    total_questions: int


class TimelineBucket(BaseModel):
    label: str
    count: int


class ChartPoint(BaseModel):
    bucket: str
    new: int
    learning: int
    mastered: int


class LearnedPoint(BaseModel):
    bucket: str
    count: int


class WordDistributionResponse(BaseModel):
    not_learned: int
    new: int
    learning: int
    mastered: int


class DailyGoalRequest(BaseModel):
    goal: int


class DailyGoalResponse(BaseModel):
    goal: int


class DailyProgressResponse(BaseModel):
    goal: int
    learned_today: int
    review_done_today: bool
    streak: int


@app.on_event("startup")
def startup() -> None:
    init_db()


def row_to_word(row: Any) -> WordDTO:
    return WordDTO(
        word_id=row["word_id"],
        hanzi=row["hanzi"],
        pinyin=row["pinyin"],
        meaning=row["meaning"],
        hsk_level=row["hsk_level"],
        is_compound=bool(row["is_compound"]),
        is_learned=bool(row["is_learned"]),
        learned_at=row["learned_at"],
    )


def row_to_question(row: Any) -> QuestionDTO:
    return QuestionDTO(
        id=row["id"],
        scope=row["scope"],
        ability_focus=row["ability_focus"],
        type=row["type"],
        prompt=json.loads(row["prompt"]),
        options=json.loads(row["options_json"]),
        hsk_level=row["hsk_level"],
    )


def parse_answer(raw: str) -> Any:
    raw = raw.strip()
    if raw.startswith("{") or raw.startswith("["):
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw
    return raw


def activate_eligible_cards(conn) -> None:
    eligible = fetch_all(
        conn,
        """
        SELECT qd.question_id
        FROM question_dependencies qd
        JOIN words w ON w.word_id = qd.hanzi_id
        GROUP BY qd.question_id
        HAVING SUM(CASE WHEN w.is_learned = 0 THEN 1 ELSE 0 END) = 0
        """,
    )
    for row in eligible:
        exists = fetch_one(
            conn, "SELECT 1 FROM card_states WHERE card_id = ?", (row["question_id"],)
        )
        if exists:
            continue
        state = new_card_state()
        created_at = int(time.time())
        conn.execute(
            """
            INSERT INTO card_states (
                card_id, due_ts, stability, difficulty, elapsed_days,
                scheduled_days, reps, lapses, state, step, last_review_ts, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["question_id"],
                state["due_ts"],
                state["stability"],
                state["difficulty"],
                state["elapsed_days"],
                state["scheduled_days"],
                state["reps"],
                state["lapses"],
                state["state"],
                state["step"],
                state["last_review_ts"],
                created_at,
            ),
        )


def record_daily_snapshot(conn) -> None:
    today = date.today().isoformat()
    created_at = int(time.time())

    card_rows = fetch_all(
        conn,
        """
        SELECT card_id, stability, reps
        FROM card_states
        """,
    )
    card_total = len(card_rows)
    card_new = sum(1 for row in card_rows if row["reps"] == 0)
    card_mastered = sum(1 for row in card_rows if row["stability"] >= 30)
    card_learning = max(card_total - card_new - card_mastered, 0)

    learned_words = fetch_all(conn, "SELECT word_id FROM words WHERE is_learned = 1")
    learned_ids = [row["word_id"] for row in learned_words]
    word_total = 0
    word_new = 0
    word_learning = 0
    word_mastered = 0
    for word_id in learned_ids:
        cards = fetch_all(
            conn,
            """
            SELECT cs.stability, cs.reps
            FROM card_states cs
            JOIN question_dependencies qd ON qd.question_id = cs.card_id
            JOIN question_cards qc ON qc.id = cs.card_id
            WHERE qd.hanzi_id = ? AND qc.scope = 'single'
            """,
            (word_id,),
        )
        if not cards:
            continue
        stabilities = sorted([row["stability"] for row in cards])
        median = stabilities[len(stabilities) // 2]
        word_total += 1
        if all(row["reps"] == 0 for row in cards):
            word_new += 1
        elif median >= 30:
            word_mastered += 1
        else:
            word_learning += 1

    conn.execute(
        """
        INSERT INTO daily_snapshots (
            snapshot_date, created_at, card_total, card_new, card_learning,
            card_mastered, word_total, word_new, word_learning, word_mastered
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(snapshot_date) DO UPDATE SET
            created_at = excluded.created_at,
            card_total = excluded.card_total,
            card_new = excluded.card_new,
            card_learning = excluded.card_learning,
            card_mastered = excluded.card_mastered,
            word_total = excluded.word_total,
            word_new = excluded.word_new,
            word_learning = excluded.word_learning,
            word_mastered = excluded.word_mastered
        """,
        (
            today,
            created_at,
            card_total,
            card_new,
            card_learning,
            card_mastered,
            word_total,
            word_new,
            word_learning,
            word_mastered,
        ),
    )


@app.get("/words", response_model=List[WordDTO])
def search_words(
    q: str = "",
    include_learned: bool = True,
    learned_only: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> List[WordDTO]:
    conn = get_connection()
    try:
        filters: List[str] = []
        params: List[Any] = []
        query = q.strip()

        if query.startswith("meaning="):
            value = query.split("=", 1)[1].strip().lower()
            filters.append("LOWER(meaning) LIKE ?")
            params.append(f"%{value}%")
        elif query.startswith("pinyin="):
            value = strip_pinyin_tones(query.split("=", 1)[1].strip())
            filters.append("pinyin_toneless LIKE ?")
            params.append(f"%{value}%")
        elif query.startswith("hanzi="):
            value = query.split("=", 1)[1].strip()
            filters.append("hanzi LIKE ?")
            params.append(f"%{value}%")
        elif query:
            toned = strip_pinyin_tones(query)
            filters.append(
                "(hanzi LIKE ? OR LOWER(meaning) LIKE ? OR pinyin_toneless LIKE ?)"
            )
            params.extend([f"%{query}%", f"%{query.lower()}%", f"%{toned}%"])

        if learned_only:
            filters.append("is_learned = 1")
        elif not include_learned:
            filters.append("is_learned = 0")

        where = f"WHERE {' AND '.join(filters)}" if filters else ""
        sql = (
            "SELECT word_id, hanzi, pinyin, meaning, hsk_level, is_compound, is_learned, learned_at "
            "FROM words "
            f"{where} "
            "ORDER BY hsk_level ASC, word_id ASC "
            "LIMIT ? OFFSET ?"
        )
        params.extend([limit, offset])
        rows = fetch_all(conn, sql, tuple(params))
        return [row_to_word(row) for row in rows]
    finally:
        conn.close()


@app.get("/settings/daily-goal", response_model=DailyGoalResponse)
def get_daily_goal() -> DailyGoalResponse:
    conn = get_connection()
    try:
        row = fetch_one(conn, "SELECT value FROM settings WHERE key = ?", ("daily_goal",))
        goal = int(row["value"]) if row and row["value"].isdigit() else 0
        return DailyGoalResponse(goal=goal)
    finally:
        conn.close()


@app.post("/settings/daily-goal", response_model=DailyGoalResponse)
def set_daily_goal(payload: DailyGoalRequest) -> DailyGoalResponse:
    conn = get_connection()
    try:
        goal = max(int(payload.goal), 0)
        conn.execute(
            """
            INSERT INTO settings (key, value)
            VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            ("daily_goal", str(goal)),
        )
        conn.commit()
        return DailyGoalResponse(goal=goal)
    finally:
        conn.close()


@app.get("/stats/daily-progress", response_model=DailyProgressResponse)
def daily_progress() -> DailyProgressResponse:
    conn = get_connection()
    try:
        row = fetch_one(conn, "SELECT value FROM settings WHERE key = ?", ("daily_goal",))
        goal = int(row["value"]) if row and row["value"].isdigit() else 0
        today = date.today()
        start_ts = int(datetime.combine(today, datetime.min.time()).timestamp())
        end_ts = start_ts + 86400
        lookback_days = 365
        range_start = int(
            datetime.combine(today - timedelta(days=lookback_days), datetime.min.time()).timestamp()
        )
        learned_row = fetch_one(
            conn,
            """
            SELECT COUNT(*) AS learned_today
            FROM words
            WHERE learned_at IS NOT NULL
              AND learned_at >= ?
              AND learned_at < ?
            """,
            (start_ts, end_ts),
        )
        learned_today = learned_row["learned_today"] if learned_row else 0
        review_row = fetch_one(
            conn,
            """
            SELECT COUNT(*) AS review_done
            FROM review_sessions
            WHERE session_type = 'review'
              AND status = 'completed'
              AND completed_at IS NOT NULL
              AND completed_at >= ?
              AND completed_at < ?
            """,
            (start_ts, end_ts),
        )
        review_done_today = bool(review_row and review_row["review_done"] > 0)

        learned_rows = fetch_all(
            conn,
            """
            SELECT date(learned_at, 'unixepoch') AS day, COUNT(*) AS count
            FROM words
            WHERE learned_at IS NOT NULL
              AND learned_at >= ?
            GROUP BY day
            """,
            (range_start,),
        )
        learned_map = {row["day"]: row["count"] for row in learned_rows}

        review_rows = fetch_all(
            conn,
            """
            SELECT date(completed_at, 'unixepoch') AS day, COUNT(*) AS count
            FROM review_sessions
            WHERE session_type = 'review'
              AND status = 'completed'
              AND completed_at IS NOT NULL
              AND completed_at >= ?
            GROUP BY day
            """,
            (range_start,),
        )
        review_map = {row["day"]: row["count"] for row in review_rows}

        streak = 0
        for offset in range(0, lookback_days + 1):
            day = today - timedelta(days=offset)
            key = day.isoformat()
            day_learned = learned_map.get(key, 0)
            day_review = review_map.get(key, 0)
            if day_learned >= goal and day_review > 0:
                streak += 1
            else:
                break

        return DailyProgressResponse(
            goal=goal,
            learned_today=learned_today,
            review_done_today=review_done_today,
            streak=streak,
        )
    finally:
        conn.close()


@app.get("/words/random-unlearned", response_model=WordDTO)
def random_unlearned_word() -> WordDTO:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            """
            SELECT MIN(w.hsk_level) AS min_level
            FROM words w
            WHERE w.is_learned = 0
              AND (
                w.is_compound = 0
                OR NOT EXISTS (
                  SELECT 1
                  FROM word_map wm
                  JOIN words cw ON cw.word_id = wm.child_id
                  WHERE wm.parent_id = w.word_id AND cw.is_learned = 0
                )
              )
            """,
        )
        if not row or row["min_level"] is None:
            raise HTTPException(status_code=404, detail="No learnable unlearned words")
        level = row["min_level"]
        word = fetch_one(
            conn,
            """
            SELECT word_id, hanzi, pinyin, meaning, hsk_level, is_compound, is_learned, learned_at
            FROM words
            WHERE is_learned = 0 AND hsk_level = ?
              AND (
                is_compound = 0
                OR NOT EXISTS (
                  SELECT 1
                  FROM word_map wm
                  JOIN words cw ON cw.word_id = wm.child_id
                  WHERE wm.parent_id = words.word_id AND cw.is_learned = 0
                )
              )
            ORDER BY RANDOM()
            LIMIT 1
            """,
            (level,),
        )
        if not word:
            raise HTTPException(status_code=404, detail="No learnable unlearned words")
        return row_to_word(word)
    finally:
        conn.close()


@app.get("/words/match", response_model=List[WordMatchDTO])
def match_words(sentence: str) -> List[WordMatchDTO]:
    conn = get_connection()
    try:
        text = sentence or ""
        if not text:
            return []
        matches: List[WordMatchDTO] = []
        cache: Dict[str, Optional[Any]] = {}
        length = len(text)
        i = 0
        while i < length:
            found_row = None
            found_end = None
            for j in range(length, i, -1):
                substring = text[i:j]
                if substring in cache:
                    row = cache[substring]
                else:
                    row = fetch_one(
                        conn,
                        """
                        SELECT word_id, hanzi, pinyin, meaning, hsk_level, is_compound, is_learned, learned_at
                        FROM words
                        WHERE hanzi = ?
                        """,
                        (substring,),
                    )
                    cache[substring] = row
                if row:
                    found_row = row
                    found_end = j
                    break
            if found_row and found_end is not None:
                children = None
                if found_row["is_compound"]:
                    child_rows = fetch_all(
                        conn,
                        """
                        SELECT w.word_id, w.hanzi, w.pinyin, w.meaning, w.is_learned
                        FROM word_map wm
                        JOIN words w ON w.word_id = wm.child_id
                        WHERE wm.parent_id = ?
                        ORDER BY w.hsk_level ASC, w.word_id ASC
                        """,
                        (found_row["word_id"],),
                    )
                    children = [
                        WordRequirementDTO(
                            word_id=row["word_id"],
                            hanzi=row["hanzi"],
                            pinyin=row["pinyin"],
                            meaning=row["meaning"],
                            is_learned=bool(row["is_learned"]),
                        )
                        for row in child_rows
                    ]
                matches.append(
                    WordMatchDTO(
                        start=i,
                        end=found_end,
                        word=row_to_word(found_row),
                        children=children,
                    )
                )
                i = found_end
            else:
                i += 1
        return matches
    finally:
        conn.close()


@app.post("/words/{word_id}/chat", response_model=WordChatResponse)
def word_chat(word_id: int, payload: WordChatRequest) -> WordChatResponse:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            """
            SELECT word_id, hanzi, pinyin, meaning, hsk_level, is_compound, is_learned
            FROM words
            WHERE word_id = ?
            """,
            (word_id,),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Word not found")
        children = None
        if row["is_compound"]:
            child_rows = fetch_all(
                conn,
                """
                SELECT w.word_id, w.hanzi, w.pinyin, w.meaning, w.is_learned
                FROM word_map wm
                JOIN words w ON w.word_id = wm.child_id
                WHERE wm.parent_id = ?
                ORDER BY w.hsk_level ASC, w.word_id ASC
                """,
                (word_id,),
            )
            children = [
                {
                    "word_id": child["word_id"],
                    "hanzi": child["hanzi"],
                    "pinyin": child["pinyin"],
                    "meaning": child["meaning"],
                    "is_learned": bool(child["is_learned"]),
                }
                for child in child_rows
            ]

        messages = [
            {"role": msg.role, "content": msg.content}
            for msg in payload.messages
            if msg.role in {"user", "assistant"}
        ]
        if not messages:
            raise HTTPException(status_code=400, detail="Messages required")
        trimmed = messages[-12:]

        response = chat_about_word(
            {
                "word_id": row["word_id"],
                "hanzi": row["hanzi"],
                "pinyin": row["pinyin"],
                "meaning": row["meaning"],
                "hsk_level": row["hsk_level"],
                "is_compound": bool(row["is_compound"]),
            },
            children,
            trimmed,
        )
        return WordChatResponse(message=response)
    finally:
        conn.close()


@app.post("/questions/{question_id}/chat", response_model=QuestionChatResponse)
def question_chat(question_id: int, payload: QuestionChatRequest) -> QuestionChatResponse:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            """
            SELECT id, scope, ability_focus, type, prompt, options_json, answer, hsk_level
            FROM question_cards
            WHERE id = ?
            """,
            (question_id,),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Question not found")

        dep_rows = fetch_all(
            conn,
            """
            SELECT w.word_id, w.hanzi, w.pinyin, w.meaning, w.hsk_level, w.is_compound
            FROM question_dependencies qd
            JOIN words w ON w.word_id = qd.hanzi_id
            WHERE qd.question_id = ?
            ORDER BY w.hsk_level ASC, w.word_id ASC
            """,
            (question_id,),
        )
        words = [
            {
                "word_id": dep["word_id"],
                "hanzi": dep["hanzi"],
                "pinyin": dep["pinyin"],
                "meaning": dep["meaning"],
                "hsk_level": dep["hsk_level"],
                "is_compound": bool(dep["is_compound"]),
            }
            for dep in dep_rows
        ]

        messages = [
            {"role": msg.role, "content": msg.content}
            for msg in payload.messages
            if msg.role in {"user", "assistant"}
        ]
        if not messages:
            raise HTTPException(status_code=400, detail="Messages required")
        trimmed = messages[-12:]

        response = chat_about_question(
            {
                "id": row["id"],
                "scope": row["scope"],
                "ability_focus": row["ability_focus"],
                "type": row["type"],
                "prompt": json.loads(row["prompt"]),
                "options": json.loads(row["options_json"]) if row["options_json"] else None,
                "answer": parse_answer(row["answer"]),
                "hsk_level": row["hsk_level"],
            },
            words,
            trimmed,
        )
        return QuestionChatResponse(message=response)
    finally:
        conn.close()


@app.get("/words/{word_id}", response_model=WordDTO)
def get_word(word_id: int) -> WordDTO:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            "SELECT word_id, hanzi, pinyin, meaning, hsk_level, is_compound, is_learned, learned_at "
            "FROM words WHERE word_id = ?",
            (word_id,),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Word not found")
        return row_to_word(row)
    finally:
        conn.close()


@app.get("/words/{word_id}/requirements", response_model=List[WordRequirementDTO])
def get_requirements(word_id: int) -> List[WordRequirementDTO]:
    conn = get_connection()
    try:
        children = fetch_all(
            conn,
            """
            SELECT w.word_id, w.hanzi, w.pinyin, w.meaning, w.is_learned
            FROM word_map wm
            JOIN words w ON w.word_id = wm.child_id
            WHERE wm.parent_id = ?
            ORDER BY w.hsk_level ASC, w.word_id ASC
            """,
            (word_id,),
        )
        return [
            WordRequirementDTO(
                word_id=row["word_id"],
                hanzi=row["hanzi"],
                pinyin=row["pinyin"],
                meaning=row["meaning"],
                is_learned=bool(row["is_learned"]),
            )
            for row in children
        ]
    finally:
        conn.close()


@app.get("/words/{word_id}/cards", response_model=List[WordCardStateDTO])
def get_word_cards(word_id: int) -> List[WordCardStateDTO]:
    conn = get_connection()
    try:
        rows = fetch_all(
            conn,
            """
            SELECT qc.id as question_id,
                   qc.scope,
                   qc.ability_focus,
                   qc.type,
                   qc.hsk_level,
                   cs.due_ts,
                   cs.stability,
                   cs.difficulty,
                   cs.reps,
                   cs.created_at
            FROM question_dependencies qd
            JOIN question_cards qc ON qc.id = qd.question_id
            JOIN card_states cs ON cs.card_id = qc.id
            WHERE qd.hanzi_id = ?
            ORDER BY cs.due_ts ASC
            """,
            (word_id,),
        )
        return [
            WordCardStateDTO(
                question_id=row["question_id"],
                scope=row["scope"],
                ability_focus=row["ability_focus"],
                type=row["type"],
                hsk_level=row["hsk_level"],
                due_ts=row["due_ts"],
                stability=row["stability"],
                difficulty=row["difficulty"],
                reps=row["reps"],
                learned_at=row["created_at"],
            )
            for row in rows
        ]
    finally:
        conn.close()


@app.post("/words/{word_id}/learn", response_model=LearnResponse)
def learn_word(word_id: int) -> LearnResponse:
    conn = get_connection()
    try:
        word = fetch_one(
            conn,
            "SELECT word_id, is_compound FROM words WHERE word_id = ?",
            (word_id,),
        )
        if not word:
            raise HTTPException(status_code=404, detail="Word not found")

        if word["is_compound"]:
            missing = fetch_all(
                conn,
                """
                SELECT w.word_id, w.hanzi, w.pinyin, w.meaning, w.is_learned
                FROM word_map wm
                JOIN words w ON w.word_id = wm.child_id
                WHERE wm.parent_id = ? AND w.is_learned = 0
                """,
                (word_id,),
            )
            if missing:
                return LearnResponse(
                    status="blocked",
                    missing_children=[
                        WordRequirementDTO(
                            word_id=row["word_id"],
                            hanzi=row["hanzi"],
                            pinyin=row["pinyin"],
                            meaning=row["meaning"],
                            is_learned=bool(row["is_learned"]),
                        )
                        for row in missing
                    ],
                )

        existing = fetch_one(
            conn,
            """
            SELECT id FROM review_sessions
            WHERE word_id = ? AND status = 'in_progress' AND session_type = 'learn'
            """,
            (word_id,),
        )
        if existing:
            session_id = existing["id"]
        else:
            conn.execute(
                """
                INSERT INTO review_sessions (word_id, status, created_at, session_type)
                VALUES (?, ?, ?, ?)
                """,
                (word_id, "in_progress", int(time.time()), "learn"),
            )
            session_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        learned_ids = fetch_all(conn, "SELECT word_id FROM words WHERE is_learned = 1")
        learned_set = {row["word_id"] for row in learned_ids}
        learned_set.add(word_id)

        question_ids = fetch_all(
            conn,
            """
            SELECT DISTINCT qd.question_id
            FROM question_dependencies qd
            WHERE qd.hanzi_id = ?
            """,
            (word_id,),
        )
        eligible_ids: List[int] = []
        for row in question_ids:
            deps = fetch_all(
                conn,
                "SELECT hanzi_id FROM question_dependencies WHERE question_id = ?",
                (row["question_id"],),
            )
            if all(dep["hanzi_id"] in learned_set for dep in deps):
                eligible_ids.append(row["question_id"])

        existing_items = fetch_one(
            conn,
            "SELECT 1 FROM review_session_items WHERE session_id = ?",
            (session_id,),
        )
        if not existing_items:
            conn.executemany(
                "INSERT INTO review_session_items (session_id, question_id) VALUES (?, ?)",
                [(session_id, qid) for qid in eligible_ids],
            )
            conn.commit()

        total_row = fetch_one(
            conn,
            "SELECT COUNT(*) as total FROM review_session_items WHERE session_id = ?",
            (session_id,),
        )
        total_questions = total_row["total"] if total_row else 0
        return LearnResponse(
            status="ok",
            session_id=session_id,
            total_questions=total_questions,
        )
    finally:
        conn.close()


@app.get("/sessions/{session_id}/next", response_model=Optional[QuestionDTO])
def next_question(session_id: int) -> Optional[QuestionDTO]:
    conn = get_connection()
    try:
        session = fetch_one(
            conn, "SELECT session_type FROM review_sessions WHERE id = ?", (session_id,)
        )
        if session and session["session_type"] == "review":
            row = fetch_one(
                conn,
                """
                SELECT qc.*
                FROM review_session_items rsi
                JOIN question_cards qc ON qc.id = rsi.question_id
                WHERE rsi.session_id = ? AND rsi.is_answered = 0
                ORDER BY RANDOM()
                LIMIT 1
                """,
                (session_id,),
            )
        else:
            row = fetch_one(
                conn,
                """
                SELECT qc.*
                FROM review_session_items rsi
                JOIN question_cards qc ON qc.id = rsi.question_id
                WHERE rsi.session_id = ? AND rsi.is_answered = 0
                ORDER BY rsi.question_id ASC
                LIMIT 1
                """,
                (session_id,),
            )
        return row_to_question(row) if row else None
    finally:
        conn.close()

def handle_open_meaning_answer(
    conn: sqlite3.Connection, session_id: int, payload: AnswerRequest, row: Any
) -> AnswerResponse:
    prompt = json.loads(row["prompt"])
    sentence = prompt.get("sentence", "")
    try:
        result = evaluate_open_meaning(sentence, str(payload.answer))
        correct = bool(result.get("correct"))
        reason = result.get("feedback") or result.get("reason")
        if not reason:
            reason = "Correct." if correct else "Not quite."
        translation = result.get("translation")
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    conn.execute(
        """
        UPDATE review_session_items
        SET pending_correct = ?, pending_answer = ?, pending_reason = ?,
            pending_translation = ?, pending_elapsed_ms = ?
        WHERE session_id = ? AND question_id = ?
        """,
        (
            int(correct),
            str(payload.answer),
            reason,
            translation,
            payload.elapsed_ms,
            session_id,
            payload.question_id,
        ),
    )
    conn.commit()
    return AnswerResponse(
        correct=bool(correct),
        session_complete=False,
        next_question=None,
        reason=reason,
        translation=translation,
        correct_answer=None,
        needs_confirmation=True,
    )


@app.post("/sessions/{session_id}/answer", response_model=AnswerResponse)
def answer_question(session_id: int, payload: AnswerRequest) -> AnswerResponse:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            """
            SELECT qc.answer, qc.type, qc.prompt, qc.scope, rs.session_type, rsi.question_id
            FROM review_session_items rsi
            JOIN question_cards qc ON qc.id = rsi.question_id
            JOIN review_sessions rs ON rs.id = rsi.session_id
            WHERE rsi.session_id = ? AND rsi.question_id = ?
            """,
            (session_id, payload.question_id),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Question not in session")
        if row["type"] == "open_meaning":
            return handle_open_meaning_answer(conn, session_id, payload, row)
        reason: Optional[str] = None
        translation: Optional[str] = None
        correct_answer: Optional[Any] = None
        correct_answer = parse_answer(row["answer"])
        correct = payload.answer == correct_answer

        if row["session_type"] == "review":
            state_row = fetch_one(
                conn,
                "SELECT * FROM card_states WHERE card_id = ?",
                (row["question_id"],),
            )
            if state_row:
                card = card_from_row(state_row)
                rating = rating_from_performance(
                    bool(correct), row["scope"], payload.elapsed_ms
                )
                updated = review_card_state(card, rating, state_row)
                conn.execute(
                    """
                    UPDATE card_states
                    SET due_ts = ?, stability = ?, difficulty = ?, elapsed_days = ?,
                        scheduled_days = ?, reps = ?, lapses = ?, state = ?, step = ?, last_review_ts = ?
                    WHERE card_id = ?
                    """,
                    (
                        updated["due_ts"],
                        updated["stability"],
                        updated["difficulty"],
                        updated["elapsed_days"],
                        updated["scheduled_days"],
                        updated["reps"],
                        updated["lapses"],
                        updated["state"],
                        updated["step"],
                        updated["last_review_ts"],
                        row["question_id"],
                    ),
                )

        conn.execute(
            """
            UPDATE review_session_items
            SET is_answered = 1
            WHERE session_id = ? AND question_id = ?
            """,
            (session_id, payload.question_id),
        )

        remaining = fetch_one(
            conn,
            "SELECT 1 FROM review_session_items WHERE session_id = ? AND is_answered = 0",
            (session_id,),
        )
        session_complete = remaining is None
        next_q: Optional[QuestionDTO] = None
        if session_complete:
            if row["session_type"] == "learn":
                word_row = fetch_one(
                    conn, "SELECT word_id FROM review_sessions WHERE id = ?", (session_id,)
                )
                if word_row:
                    conn.execute(
                        "UPDATE words SET is_learned = 1, learned_at = ? WHERE word_id = ?",
                        (int(time.time()), word_row["word_id"]),
                    )
                    activate_eligible_cards(conn)
            conn.execute(
                "UPDATE review_sessions SET status = 'completed', completed_at = ? WHERE id = ?",
                (int(time.time()), session_id),
            )
            record_daily_snapshot(conn)
        else:
            if row["session_type"] == "review":
                next_row = fetch_one(
                    conn,
                    """
                    SELECT qc.*
                    FROM review_session_items rsi
                    JOIN question_cards qc ON qc.id = rsi.question_id
                    WHERE rsi.session_id = ? AND rsi.is_answered = 0
                    ORDER BY RANDOM()
                    LIMIT 1
                    """,
                    (session_id,),
                )
            else:
                next_row = fetch_one(
                    conn,
                    """
                    SELECT qc.*
                    FROM review_session_items rsi
                    JOIN question_cards qc ON qc.id = rsi.question_id
                    WHERE rsi.session_id = ? AND rsi.is_answered = 0
                    ORDER BY rsi.question_id ASC
                    LIMIT 1
                    """,
                    (session_id,),
                )
            if next_row:
                next_q = row_to_question(next_row)

        conn.commit()
        return AnswerResponse(
            correct=bool(correct),
            session_complete=session_complete,
            next_question=next_q,
            reason=reason,
            translation=translation,
            correct_answer=correct_answer,
            needs_confirmation=False,
        )
    finally:
        conn.close()


@app.post("/sessions/{session_id}/confirm", response_model=AnswerResponse)
def confirm_open_meaning(
    session_id: int, payload: OpenMeaningConfirmRequest
) -> AnswerResponse:
    conn = get_connection()
    try:
        row = fetch_one(
            conn,
            """
            SELECT qc.answer, qc.type, qc.prompt, qc.scope, rs.session_type, rsi.question_id,
                   rsi.pending_correct, rsi.pending_reason, rsi.pending_translation, rsi.pending_elapsed_ms
            FROM review_session_items rsi
            JOIN question_cards qc ON qc.id = rsi.question_id
            JOIN review_sessions rs ON rs.id = rsi.session_id
            WHERE rsi.session_id = ? AND rsi.question_id = ?
            """,
            (session_id, payload.question_id),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Question not in session")
        if row["type"] != "open_meaning":
            raise HTTPException(status_code=400, detail="Confirmation only for open meaning")
        if row["pending_correct"] is None:
            raise HTTPException(status_code=400, detail="No pending evaluation to confirm")

        pending_correct = bool(row["pending_correct"])
        if pending_correct and not payload.accept:
            raise HTTPException(status_code=400, detail="Cannot override a correct evaluation")

        final_correct = pending_correct if payload.accept else True

        if row["session_type"] == "review":
            state_row = fetch_one(
                conn,
                "SELECT * FROM card_states WHERE card_id = ?",
                (row["question_id"],),
            )
            if state_row:
                card = card_from_row(state_row)
                rating = rating_from_performance(
                    bool(final_correct), row["scope"], row["pending_elapsed_ms"]
                )
                updated = review_card_state(card, rating, state_row)
                conn.execute(
                    """
                    UPDATE card_states
                    SET due_ts = ?, stability = ?, difficulty = ?, elapsed_days = ?,
                        scheduled_days = ?, reps = ?, lapses = ?, state = ?, step = ?, last_review_ts = ?
                    WHERE card_id = ?
                    """,
                    (
                        updated["due_ts"],
                        updated["stability"],
                        updated["difficulty"],
                        updated["elapsed_days"],
                        updated["scheduled_days"],
                        updated["reps"],
                        updated["lapses"],
                        updated["state"],
                        updated["step"],
                        updated["last_review_ts"],
                        row["question_id"],
                    ),
                )

        conn.execute(
            """
            UPDATE review_session_items
            SET is_answered = 1,
                pending_correct = NULL,
                pending_answer = NULL,
                pending_reason = NULL,
                pending_translation = NULL,
                pending_elapsed_ms = NULL
            WHERE session_id = ? AND question_id = ?
            """,
            (session_id, payload.question_id),
        )

        remaining = fetch_one(
            conn,
            "SELECT 1 FROM review_session_items WHERE session_id = ? AND is_answered = 0",
            (session_id,),
        )
        session_complete = remaining is None
        next_q: Optional[QuestionDTO] = None
        if session_complete:
            if row["session_type"] == "learn":
                word_row = fetch_one(
                    conn, "SELECT word_id FROM review_sessions WHERE id = ?", (session_id,)
                )
                if word_row:
                    conn.execute(
                        "UPDATE words SET is_learned = 1, learned_at = ? WHERE word_id = ?",
                        (int(time.time()), word_row["word_id"]),
                    )
                    activate_eligible_cards(conn)
            conn.execute(
                "UPDATE review_sessions SET status = 'completed', completed_at = ? WHERE id = ?",
                (int(time.time()), session_id),
            )
            record_daily_snapshot(conn)
        else:
            if row["session_type"] == "review":
                next_row = fetch_one(
                    conn,
                    """
                    SELECT qc.*
                    FROM review_session_items rsi
                    JOIN question_cards qc ON qc.id = rsi.question_id
                    WHERE rsi.session_id = ? AND rsi.is_answered = 0
                    ORDER BY RANDOM()
                    LIMIT 1
                    """,
                    (session_id,),
                )
            else:
                next_row = fetch_one(
                    conn,
                    """
                    SELECT qc.*
                    FROM review_session_items rsi
                    JOIN question_cards qc ON qc.id = rsi.question_id
                    WHERE rsi.session_id = ? AND rsi.is_answered = 0
                    ORDER BY rsi.question_id ASC
                    LIMIT 1
                    """,
                    (session_id,),
                )
            if next_row:
                next_q = row_to_question(next_row)

        conn.commit()
        return AnswerResponse(
            correct=bool(final_correct),
            session_complete=session_complete,
            next_question=next_q,
            reason=row["pending_reason"],
            translation=row["pending_translation"],
            correct_answer=None,
            needs_confirmation=False,
        )
    finally:
        conn.close()


@app.post("/sessions/{session_id}/abort")
def abort_session(session_id: int) -> Dict[str, str]:
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE review_sessions SET status = 'abandoned' WHERE id = ?",
            (session_id,),
        )
        conn.execute(
            "DELETE FROM review_session_items WHERE session_id = ?",
            (session_id,),
        )
        conn.commit()
        return {"status": "abandoned"}
    finally:
        conn.close()


@app.get("/review/timeline", response_model=List[TimelineBucket])
def review_timeline() -> List[TimelineBucket]:
    conn = get_connection()
    try:
        now_ts = int(time.time())
        due_cutoff = now_ts + 86400
        week = now_ts + 7 * 86400
        month = now_ts + 30 * 86400
        half_year = now_ts + 180 * 86400
        counts = fetch_all(
            conn,
            """
            SELECT due_ts FROM card_states
            """,
        )
        buckets = {
            "Due (<24 hours)": 0,
            "1 week": 0,
            "1 month": 0,
            "6 months": 0,
            "> 6 months": 0,
        }
        for row in counts:
            due = row["due_ts"]
            if due <= due_cutoff:
                buckets["Due (<24 hours)"] += 1
            elif due <= week:
                buckets["1 week"] += 1
            elif due <= month:
                buckets["1 month"] += 1
            elif due <= half_year:
                buckets["6 months"] += 1
            else:
                buckets["> 6 months"] += 1
        return [TimelineBucket(label=key, count=value) for key, value in buckets.items()]
    finally:
        conn.close()


def aggregate_snapshots(rows, granularity: str) -> List[ChartPoint]:
    buckets: Dict[str, Dict[str, int]] = {}
    for row in rows:
        day = datetime.strptime(row["snapshot_date"], "%Y-%m-%d").date()
        if granularity == "week":
            bucket_date = day - timedelta(days=day.weekday())
        elif granularity == "month":
            bucket_date = day.replace(day=1)
        elif granularity == "year":
            bucket_date = day.replace(month=1, day=1)
        else:
            bucket_date = day
        key = bucket_date.isoformat()
        buckets[key] = {
            "new": row["new"],
            "learning": row["learning"],
            "mastered": row["mastered"],
        }
    points = [
        ChartPoint(bucket=key, **value) for key, value in sorted(buckets.items())
    ]
    return points


def aggregate_learned(rows, granularity: str) -> List[LearnedPoint]:
    buckets: Dict[str, int] = {}
    for row in rows:
        created = datetime.fromtimestamp(row["created_at"], timezone.utc).date()
        if granularity == "week":
            bucket_date = created - timedelta(days=created.weekday())
        elif granularity == "month":
            bucket_date = created.replace(day=1)
        elif granularity == "year":
            bucket_date = created.replace(month=1, day=1)
        else:
            bucket_date = created
        key = bucket_date.isoformat()
        buckets[key] = buckets.get(key, 0) + 1
    return [LearnedPoint(bucket=key, count=value) for key, value in sorted(buckets.items())]


@app.get("/stats/card-mastery", response_model=List[ChartPoint])
def card_mastery(
    start: Optional[str] = None,
    end: Optional[str] = None,
    granularity: str = "day",
) -> List[ChartPoint]:
    conn = get_connection()
    try:
        params = []
        where = ""
        if start and end:
            where = "WHERE snapshot_date BETWEEN ? AND ?"
            params.extend([start, end])
        rows = fetch_all(
            conn,
            f"""
            SELECT snapshot_date,
                   card_new as new,
                   card_learning as learning,
                   card_mastered as mastered
            FROM daily_snapshots
            {where}
            ORDER BY snapshot_date ASC
            """,
            tuple(params),
        )
        return aggregate_snapshots(rows, granularity)
    finally:
        conn.close()


@app.get("/stats/word-mastery", response_model=List[ChartPoint])
def word_mastery(
    start: Optional[str] = None,
    end: Optional[str] = None,
    granularity: str = "day",
) -> List[ChartPoint]:
    conn = get_connection()
    try:
        params = []
        where = ""
        if start and end:
            where = "WHERE snapshot_date BETWEEN ? AND ?"
            params.extend([start, end])
        rows = fetch_all(
            conn,
            f"""
            SELECT snapshot_date,
                   word_new as new,
                   word_learning as learning,
                   word_mastered as mastered
            FROM daily_snapshots
            {where}
            ORDER BY snapshot_date ASC
            """,
            tuple(params),
        )
        return aggregate_snapshots(rows, granularity)
    finally:
        conn.close()


@app.get("/stats/cards-learned", response_model=List[LearnedPoint])
def cards_learned(
    start: Optional[str] = None,
    end: Optional[str] = None,
    granularity: str = "day",
) -> List[LearnedPoint]:
    conn = get_connection()
    try:
        params: List[Any] = []
        where = "WHERE learned_at IS NOT NULL"
        if start and end:
            start_dt = datetime.strptime(start, "%Y-%m-%d").date()
            end_dt = datetime.strptime(end, "%Y-%m-%d").date()
            start_ts = int(datetime.combine(start_dt, datetime.min.time()).timestamp())
            end_ts = int(
                datetime.combine(end_dt + timedelta(days=1), datetime.min.time()).timestamp()
            )
            where += " AND learned_at >= ? AND learned_at < ?"
            params.extend([start_ts, end_ts])
        rows = fetch_all(
            conn,
            f"""
            SELECT learned_at as created_at
            FROM words
            {where}
            ORDER BY learned_at ASC
            """,
            tuple(params),
        )
        return aggregate_learned(rows, granularity)
    finally:
        conn.close()


@app.get("/stats/word-distribution", response_model=WordDistributionResponse)
def word_distribution() -> WordDistributionResponse:
    conn = get_connection()
    try:
        rows = fetch_all(conn, "SELECT word_id, is_learned FROM words")
        learned_ids: List[int] = []
        not_learned = 0
        for row in rows:
            if row["is_learned"]:
                learned_ids.append(row["word_id"])
            else:
                not_learned += 1

        cards = fetch_all(
            conn,
            """
            SELECT qd.hanzi_id as word_id, cs.stability, cs.reps
            FROM question_dependencies qd
            JOIN question_cards qc ON qc.id = qd.question_id
            JOIN card_states cs ON cs.card_id = qc.id
            WHERE qc.scope = 'single'
            """,
        )
        by_word: Dict[int, List[Dict[str, Any]]] = {}
        for row in cards:
            by_word.setdefault(row["word_id"], []).append(row)

        word_new = 0
        word_learning = 0
        word_mastered = 0
        for word_id in learned_ids:
            items = by_word.get(word_id, [])
            if not items:
                word_new += 1
                continue
            stabilities = sorted([item["stability"] for item in items])
            median = stabilities[len(stabilities) // 2]
            if all(item["reps"] == 0 for item in items):
                word_new += 1
            elif median >= 30:
                word_mastered += 1
            else:
                word_learning += 1

        return WordDistributionResponse(
            not_learned=not_learned,
            new=word_new,
            learning=word_learning,
            mastered=word_mastered,
        )
    finally:
        conn.close()


@app.post("/review-sessions", response_model=ReviewSessionResponse)
def start_review_session(payload: ReviewSessionRequest) -> ReviewSessionResponse:
    conn = get_connection()
    try:
        now_ts = int(time.time())
        due_cutoff = now_ts + 86400
        if payload.mode == "due":
            rows = fetch_all(
                conn,
                """
                SELECT card_id, due_ts FROM card_states
                WHERE due_ts <= ?
                ORDER BY due_ts ASC
                """,
                (due_cutoff,),
            )
        elif payload.mode == "count":
            count = max(int(payload.count or 0), 1)
            rows = fetch_all(
                conn,
                """
                SELECT card_id, due_ts FROM card_states
                ORDER BY due_ts ASC
                LIMIT ?
                """,
                (count,),
            )
        else:
            raise HTTPException(status_code=400, detail="Invalid review mode")

        conn.execute(
            """
            INSERT INTO review_sessions (word_id, status, created_at, session_type)
            VALUES (?, ?, ?, ?)
            """,
            (0, "in_progress", now_ts, "review"),
        )
        session_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
        conn.executemany(
            "INSERT INTO review_session_items (session_id, question_id) VALUES (?, ?)",
            [(session_id, row["card_id"]) for row in rows],
        )
        conn.commit()
        return ReviewSessionResponse(session_id=session_id, total_questions=len(rows))
    finally:
        conn.close()
