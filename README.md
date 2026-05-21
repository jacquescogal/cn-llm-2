# Hanzi Learning

A full-stack Chinese vocabulary learning app built around question-level spaced repetition. Instead of treating a word as a single flashcard, the system decomposes each word into independent practice cards for meaning, hanzi recognition, pinyin, tone, sentence use, and group recall. Each question card gets its own FSRS schedule, which lets the app adapt to the specific skill a learner is struggling with.

The project combines a FastAPI and SQLite backend, a React and TypeScript frontend, pre-generated HSK vocabulary data, FSRS scheduling, and optional OpenAI-powered tutoring for open-ended evaluation and contextual explanations.

## Highlights

- **Question-card learning model**: FSRS state is stored per question card, not per word, so a learner can be strong on meaning but weak on tone or pinyin without flattening that nuance into one score.
- **Dependency-aware vocabulary flow**: compound words can be blocked until their component words are learned, keeping the learning path explainable and incremental.
- **Pre-generated study graph**: the app ships with 6,105 HSK words, 44,226 question cards, and 74,610 question dependency edges loaded from seed CSV data.
- **Multiple assessment modes**: meaning, pinyin, hanzi, tone, sentence, cloze, drag-and-drop, and open-ended meaning questions are all represented by the same backend question model.
- **FSRS review engine**: due cards, review sessions, stability, difficulty, reps, lapses, and review timelines are persisted in SQLite.
- **AI-assisted learning where useful**: OpenAI is used for tutor chat and open-ended answer evaluation, while deterministic questions remain rule-based and fast.
- **Progress analytics**: daily goals, streak tracking, learned-word trends, mastery charts, word distribution, and review timelines are exposed through dedicated API endpoints.
- **Keyboard-friendly study UI**: the frontend supports quick navigation, modal study sessions, tone-mark input helpers, and post-answer question chat.

## Product Flow

1. Search or browse unlearned words by hanzi, meaning, or pinyin.
2. Select a word to inspect its pinyin, meaning, HSK level, compound requirements, and learning status.
3. Start a learn session once prerequisites are satisfied.
4. Answer the generated question cards for that word.
5. Completing the session marks the word as learned and activates newly eligible review cards.
6. Review due cards later through FSRS-powered review sessions.
7. Track progress through daily goals, streaks, mastery charts, and review timelines.

## Architecture

```text
React + TypeScript + Vite frontend
        |
        | REST API
        v
FastAPI backend
        |
        | sqlite3
        v
SQLite database seeded from CSV / CSV.GZ files
        |
        +-- FSRS scheduler for review state
        +-- OpenAI client for chat and open-ended evaluation
```

### Backend

The backend lives in [`backend/`](backend/) and exposes a FastAPI application from [`backend/main.py`](backend/main.py). It is responsible for:

- loading seed vocabulary, question cards, and dependencies into SQLite on startup
- enforcing compound-word prerequisites
- creating learn and review sessions
- evaluating answers and updating review state
- activating newly eligible cards after words are learned
- serving review timelines, mastery snapshots, daily goals, and progress metrics
- delegating tutor chat and open-ended evaluation to OpenAI when configured

Core persistence and seed loading are handled in [`backend/app/db.py`](backend/app/db.py). FSRS conversion and review updates are isolated in [`backend/app/fsrs_util.py`](backend/app/fsrs_util.py). OpenAI calls are isolated in [`backend/app/llm.py`](backend/app/llm.py).

### Frontend

The frontend lives in [`frontend/`](frontend/) and is built with React, TypeScript, Vite, Tailwind CSS, React Router, and Recharts. Main views include:

- [`CardPage`](frontend/src/pages/CardPage.tsx): word browsing, word detail, learn sessions, requirement gating, and word-level tutor chat
- [`ReviewPage`](frontend/src/pages/ReviewPage.tsx): due-card timelines and review sessions
- [`StatsPage`](frontend/src/pages/StatsPage.tsx): daily progress, mastery charts, learned trends, and distribution charts
- [`SettingsPage`](frontend/src/pages/SettingsPage.tsx): daily learning goal configuration

The API client in [`frontend/src/api.ts`](frontend/src/api.ts) keeps the browser code typed against the backend DTOs.

## Data Model

The app starts from authoritative CSV seed data:

- [`hanzi_data/hsk3_all_words.csv`](hanzi_data/hsk3_all_words.csv): word records with hanzi, pinyin, meaning, HSK level, and compound status
- [`hanzi_data/hsk3_word_map.csv`](hanzi_data/hsk3_word_map.csv): parent-child relationships for compound vocabulary
- [`generated/question_cards.csv.gz`](generated/question_cards.csv.gz): pre-generated question cards
- [`generated/question_dependencies.csv.gz`](generated/question_dependencies.csv.gz): question-to-word dependency edges

At runtime, SQLite stores:

- learned word state
- review sessions and session items
- FSRS card states
- daily snapshots
- settings such as the daily goal

## API Surface

The backend exposes endpoints for the main learning lifecycle:

- `GET /words`: searchable word list with learned and unlearned filters
- `GET /words/random-unlearned`: random next learnable word from the lowest available HSK level
- `GET /words/{word_id}/requirements`: prerequisite words for compounds
- `POST /words/{word_id}/learn`: create or resume a learn session
- `GET /sessions/{session_id}/next`: fetch the next question in a session
- `POST /sessions/{session_id}/answer`: submit an answer
- `POST /sessions/{session_id}/confirm`: confirm or override open-ended evaluations
- `POST /review-sessions`: create due-card or count-based review sessions
- `GET /review/timeline`: due-card distribution
- `GET /stats/*`: mastery, learned-card, word distribution, and daily progress endpoints
- `POST /words/{word_id}/chat` and `POST /questions/{question_id}/chat`: AI tutor chat

FastAPI also serves interactive API docs at `http://localhost:8000/docs` while the backend is running.

## Tech Stack

**Backend**

- Python
- FastAPI
- SQLite
- FSRS
- OpenAI Python SDK
- python-dotenv

**Frontend**

- React 18
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Recharts

## Getting Started

### Prerequisites

- Python 3.10+
- Node.js 18+
- npm

### 1. Configure environment variables

```bash
cp .env.example .env
```

Set `OPENAI_API_KEY` if you want tutor chat and open-ended answer evaluation. The core word browsing, deterministic question cards, learn sessions, review sessions, and stats can run without calling OpenAI until an AI-powered endpoint is used.

### 2. Install backend dependencies

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
```

### 3. Install frontend dependencies

```bash
cd frontend
npm install
cd ..
```

### 4. Run the app

```bash
make run
```

This starts:

- backend: `http://localhost:8000`
- frontend: `http://localhost:5173`

The backend creates `backend/data/app.db` on first startup and seeds it from the CSV files.

### Useful commands

```bash
make status   # check whether dev servers are running
make stop     # stop dev servers on the configured ports
make open     # open the frontend in a browser
```

Build the frontend:

```bash
cd frontend
npm run build
```

Run the backend directly:

```bash
cd backend
.venv/bin/python -m uvicorn main:app --reload
```

## Project Structure

```text
.
├── backend/
│   ├── main.py                 # FastAPI routes and session orchestration
│   ├── requirements.txt
│   └── app/
│       ├── db.py               # SQLite schema, migrations, and seed loading
│       ├── fsrs_util.py        # FSRS card serialization and review updates
│       └── llm.py              # OpenAI tutor and evaluator calls
├── frontend/
│   ├── src/
│   │   ├── api.ts              # Typed API client
│   │   ├── pages/              # Words, review, stats, settings
│   │   ├── components/         # Question, word, chart, and chat components
│   │   └── utils/toneInput.ts  # Tone-mark input helper
│   └── package.json
├── generated/                  # Compressed generated question-card seeds
├── hanzi_data/                 # Source vocabulary and compound maps
├── scripts/dev.sh              # Local backend/frontend runner
├── Makefile
└── TECHNICAL_DOCUMENTATION.md
```

## Implementation Notes

- Question cards are the unit of scheduling. Words unlock cards, but cards own the FSRS state.
- Learn sessions answer all eligible cards for a word before the word is marked learned.
- Review sessions update FSRS state only for review sessions, not initial learn sessions.
- Compound eligibility is enforced both when selecting random words and when starting a learn session.
- Open-ended meaning questions are evaluated by the model, then routed through a confirmation step so the learner can accept the evaluation or mark a false negative as correct.
- Pinyin search normalizes tone marks so learners can search without typing diacritics.
- Daily snapshots are recorded after completed learn or review sessions and power the chart endpoints.

## Current Scope

This is a local-first learning app. It uses SQLite persistence, assumes a single learner, and is optimized for fast iteration rather than multi-user deployment. The architecture keeps generation, scheduling, API orchestration, and UI rendering separate enough that future work could add authentication, cloud persistence, richer generation pipelines, or deployment packaging without rewriting the core learning model.
