from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fsrs import Card, Rating, Scheduler, State

SCHEDULER = Scheduler()


def _metric_or_none(value: Optional[float]) -> Optional[float]:
    if value is None:
        return None
    if value <= 0:
        return None
    return float(value)


def _metric_or_zero(value: Optional[float]) -> float:
    if value is None:
        return 0.0
    return float(value)


def card_from_row(row: Dict[str, Any]) -> Card:
    state = State(row["state"])
    step = None
    if "step" in row.keys():
        step = row["step"]
    if step is None and state in (State.Learning, State.Relearning):
        step = 0
    card = Card(
        card_id=row["card_id"],
        state=state,
        step=step,
        stability=_metric_or_none(row["stability"]),
        difficulty=_metric_or_none(row["difficulty"]),
        due=datetime.fromtimestamp(row["due_ts"], timezone.utc),
        last_review=(
            datetime.fromtimestamp(row["last_review_ts"], timezone.utc)
            if row["last_review_ts"]
            else None
        ),
    )
    return card


def new_card_state() -> Dict[str, Any]:
    card = Card()
    now = datetime.now(timezone.utc)
    if card.due is None:
        card.due = now
    return serialize_card(card, reps=0, lapses=0, elapsed_days=0, scheduled_days=0)


def serialize_card(
    card: Card,
    reps: int,
    lapses: int,
    elapsed_days: int,
    scheduled_days: int,
) -> Dict[str, Any]:
    due_ts = int(card.due.timestamp()) if card.due else int(datetime.now(timezone.utc).timestamp())
    return {
        "due_ts": due_ts,
        "stability": _metric_or_zero(card.stability),
        "difficulty": _metric_or_zero(card.difficulty),
        "elapsed_days": int(elapsed_days),
        "scheduled_days": int(scheduled_days),
        "reps": int(reps),
        "lapses": int(lapses),
        "state": int(card.state.value),
        "step": card.step,
        "last_review_ts": int(card.last_review.timestamp()) if card.last_review else None,
    }


def rating_from_performance(
    correct: bool, scope: str, elapsed_ms: Optional[int]
) -> Rating:
    if not correct:
        return Rating.Again
    elapsed_seconds = (elapsed_ms or 0) / 1000
    if scope == "group":
        if elapsed_seconds <= 30:
            return Rating.Easy
        if elapsed_seconds <= 60:
            return Rating.Good
        return Rating.Hard
    if elapsed_seconds <= 20:
        return Rating.Easy
    if elapsed_seconds <= 40:
        return Rating.Good
    return Rating.Hard


def review_card_state(card: Card, rating: Rating, prev: Dict[str, Any]) -> Dict[str, Any]:
    review_time = datetime.now(timezone.utc)
    prev_last_review = card.last_review
    elapsed_days = (review_time - prev_last_review).days if prev_last_review else 0
    updated_card, _ = SCHEDULER.review_card(card, rating, review_datetime=review_time)
    scheduled_days = (updated_card.due - review_time).days if updated_card.due else 0
    reps = int(prev["reps"]) + 1
    lapses = int(prev["lapses"]) + (1 if rating == Rating.Again else 0)
    return serialize_card(
        updated_card,
        reps=reps,
        lapses=lapses,
        elapsed_days=elapsed_days,
        scheduled_days=scheduled_days,
    )
