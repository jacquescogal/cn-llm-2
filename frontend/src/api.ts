const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

export interface Word {
  word_id: number;
  hanzi: string;
  pinyin: string;
  meaning: string;
  hsk_level: number;
  is_compound: boolean;
  is_learned: boolean;
  learned_at?: number | null;
}

export interface WordRequirement {
  word_id: number;
  hanzi: string;
  pinyin: string;
  meaning: string;
  is_learned: boolean;
}

export interface WordCardState {
  question_id: number;
  scope: string;
  ability_focus: string;
  type: string;
  hsk_level: number;
  due_ts: number;
  stability: number;
  difficulty: number;
  reps: number;
  learned_at?: number | null;
}

export interface WordMatch {
  start: number;
  end: number;
  word: Word;
  children?: WordRequirement[] | null;
}

export interface Question {
  id: number;
  scope: string;
  ability_focus: string;
  type: string;
  prompt: Record<string, any>;
  options: any;
  hsk_level: number;
}

export interface LearnResponse {
  status: string;
  session_id?: number;
  total_questions?: number;
  missing_children?: WordRequirement[];
}

export interface AnswerResponse {
  correct: boolean;
  session_complete: boolean;
  next_question?: Question | null;
  reason?: string | null;
  translation?: string | null;
  correct_answer?: any;
  needs_confirmation?: boolean;
}

export interface ReviewTimelineBucket {
  label: string;
  count: number;
}

export interface ChartPoint {
  bucket: string;
  new: number;
  learning: number;
  mastered: number;
}

export interface ReviewSessionResponse {
  session_id: number;
  total_questions: number;
}

export interface DailyGoalResponse {
  goal: number;
}

export interface DailyProgressResponse {
  goal: number;
  learned_today: number;
  review_done_today: boolean;
  streak: number;
}

export interface LearnedPoint {
  bucket: string;
  count: number;
}

export interface WordDistribution {
  not_learned: number;
  new: number;
  learning: number;
  mastered: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export async function fetchWords(
  query: string,
  filter: "learned" | "unlearned",
  limit = 60,
  offset = 0
): Promise<Word[]> {
  const params = new URLSearchParams();
  if (query) {
    params.append("q", query);
  }
  if (filter === "learned") {
    params.append("learned_only", "true");
  } else {
    params.append("include_learned", "false");
  }
  params.append("limit", String(limit));
  params.append("offset", String(offset));
  const res = await fetch(`${API_BASE}/words?${params.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to fetch words");
  }
  return res.json();
}

export async function fetchRequirements(wordId: number): Promise<WordRequirement[]> {
  const res = await fetch(`${API_BASE}/words/${wordId}/requirements`);
  if (!res.ok) {
    throw new Error("Failed to fetch requirements");
  }
  return res.json();
}

export async function fetchWord(wordId: number): Promise<Word> {
  const res = await fetch(`${API_BASE}/words/${wordId}`);
  if (!res.ok) {
    throw new Error("Failed to fetch word");
  }
  return res.json();
}

export async function fetchRandomUnlearnedWord(): Promise<Word> {
  const res = await fetch(`${API_BASE}/words/random-unlearned`);
  if (!res.ok) {
    throw new Error("No unlearned words found");
  }
  return res.json();
}

export async function fetchWordMatches(sentence: string): Promise<WordMatch[]> {
  const params = new URLSearchParams();
  params.append("sentence", sentence);
  const res = await fetch(`${API_BASE}/words/match?${params.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to fetch word matches");
  }
  return res.json();
}

export async function fetchDailyGoal(): Promise<DailyGoalResponse> {
  const res = await fetch(`${API_BASE}/settings/daily-goal`);
  if (!res.ok) {
    throw new Error("Failed to fetch daily goal");
  }
  return res.json();
}

export async function saveDailyGoal(goal: number): Promise<DailyGoalResponse> {
  const res = await fetch(`${API_BASE}/settings/daily-goal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ goal })
  });
  if (!res.ok) {
    throw new Error("Failed to save daily goal");
  }
  return res.json();
}

export async function fetchDailyProgress(): Promise<DailyProgressResponse> {
  const res = await fetch(`${API_BASE}/stats/daily-progress`);
  if (!res.ok) {
    throw new Error("Failed to fetch daily progress");
  }
  return res.json();
}

export async function fetchCardsLearned(params: {
  start?: string;
  end?: string;
  granularity?: string;
}): Promise<LearnedPoint[]> {
  const search = new URLSearchParams();
  if (params.start) {
    search.append("start", params.start);
  }
  if (params.end) {
    search.append("end", params.end);
  }
  if (params.granularity) {
    search.append("granularity", params.granularity);
  }
  const res = await fetch(`${API_BASE}/stats/cards-learned?${search.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to fetch cards learned");
  }
  return res.json();
}

export async function fetchWordDistribution(): Promise<WordDistribution> {
  const res = await fetch(`${API_BASE}/stats/word-distribution`);
  if (!res.ok) {
    throw new Error("Failed to fetch word distribution");
  }
  return res.json();
}

export async function fetchWordCards(wordId: number): Promise<WordCardState[]> {
  const res = await fetch(`${API_BASE}/words/${wordId}/cards`);
  if (!res.ok) {
    throw new Error("Failed to fetch word cards");
  }
  return res.json();
}

export async function sendWordChat(
  wordId: number,
  messages: ChatMessage[]
): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/words/${wordId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages })
  });
  if (!res.ok) {
    throw new Error("Failed to send chat");
  }
  return res.json();
}

export async function sendQuestionChat(
  questionId: number,
  messages: ChatMessage[]
): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/questions/${questionId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages })
  });
  if (!res.ok) {
    throw new Error("Failed to send question chat");
  }
  return res.json();
}

export async function startLearn(wordId: number): Promise<LearnResponse> {
  const res = await fetch(`${API_BASE}/words/${wordId}/learn`, {
    method: "POST"
  });
  if (!res.ok) {
    throw new Error("Failed to start learning");
  }
  return res.json();
}

export async function fetchNextQuestion(sessionId: number): Promise<Question | null> {
  const res = await fetch(`${API_BASE}/sessions/${sessionId}/next`);
  if (!res.ok) {
    throw new Error("Failed to fetch next question");
  }
  return res.json();
}

export async function submitAnswer(
  sessionId: number,
  questionId: number,
  answer: any,
  elapsedMs?: number
): Promise<AnswerResponse> {
  const res = await fetch(`${API_BASE}/sessions/${sessionId}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question_id: questionId,
      answer,
      elapsed_ms: elapsedMs
    })
  });
  if (!res.ok) {
    throw new Error("Failed to submit answer");
  }
  return res.json();
}

export async function confirmOpenMeaning(
  sessionId: number,
  questionId: number,
  accept: boolean
): Promise<AnswerResponse> {
  const res = await fetch(`${API_BASE}/sessions/${sessionId}/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question_id: questionId,
      accept
    })
  });
  if (!res.ok) {
    throw new Error("Failed to confirm evaluation");
  }
  return res.json();
}

export async function fetchReviewTimeline(): Promise<ReviewTimelineBucket[]> {
  const res = await fetch(`${API_BASE}/review/timeline`);
  if (!res.ok) {
    throw new Error("Failed to fetch review timeline");
  }
  return res.json();
}

export async function fetchCardMastery(params: {
  start?: string;
  end?: string;
  granularity?: string;
}): Promise<ChartPoint[]> {
  const search = new URLSearchParams();
  if (params.start) {
    search.append("start", params.start);
  }
  if (params.end) {
    search.append("end", params.end);
  }
  if (params.granularity) {
    search.append("granularity", params.granularity);
  }
  const res = await fetch(`${API_BASE}/stats/card-mastery?${search.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to fetch card mastery");
  }
  return res.json();
}

export async function fetchWordMastery(params: {
  start?: string;
  end?: string;
  granularity?: string;
}): Promise<ChartPoint[]> {
  const search = new URLSearchParams();
  if (params.start) {
    search.append("start", params.start);
  }
  if (params.end) {
    search.append("end", params.end);
  }
  if (params.granularity) {
    search.append("granularity", params.granularity);
  }
  const res = await fetch(`${API_BASE}/stats/word-mastery?${search.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to fetch word mastery");
  }
  return res.json();
}

export async function startReviewSession(payload: {
  mode: "due" | "count";
  count?: number;
}): Promise<ReviewSessionResponse> {
  const res = await fetch(`${API_BASE}/review-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new Error("Failed to start review session");
  }
  return res.json();
}
