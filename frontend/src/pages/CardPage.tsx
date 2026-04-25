import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AnswerResponse,
  ChatMessage,
  Question,
  Word,
  WordCardState,
  WordRequirement,
  API_BASE,
  confirmOpenMeaning,
  fetchDailyProgress,
  fetchNextQuestion,
  fetchRequirements,
  fetchRandomUnlearnedWord,
  fetchWord,
  fetchWordCards,
  fetchWords,
  sendWordChat,
  startLearn,
  submitAnswer
} from "../api";
import SearchBar from "../components/SearchBar";
import WordList from "../components/WordList";
import WordFocusCard from "../components/WordFocusCard";
import QuestionCard from "../components/QuestionCard";
import WordCard from "../components/WordCard";
import QuestionChatPanel from "../components/QuestionChatPanel";
import { applyToneNumberInput } from "../utils/toneInput";

const CardPage = () => {
  const [query, setQuery] = useState("");
  const [wordFilter, setWordFilter] = useState<"unlearned" | "learned">("unlearned");
  const [words, setWords] = useState<Word[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestIdRef = useRef(0);
  const fetchingRef = useRef(false);
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [requirements, setRequirements] = useState<WordRequirement[]>([]);
  const [wordCards, setWordCards] = useState<WordCardState[]>([]);
  const [wordCardsLoading, setWordCardsLoading] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState<string>("");
  const [feedbackTranslation, setFeedbackTranslation] = useState<string>("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [correctAnswer, setCorrectAnswer] = useState<any>(null);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [nextQuestion, setNextQuestion] = useState<Question | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState("");
  const [sessionComplete, setSessionComplete] = useState(false);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [questionStart, setQuestionStart] = useState<number | null>(null);
  const [randomNotice, setRandomNotice] = useState("");
  const [dailyGoal, setDailyGoal] = useState(0);
  const [learnedToday, setLearnedToday] = useState(0);
  const [dailyStatus, setDailyStatus] = useState("");
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [gridCols, setGridCols] = useState(1);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatStatus, setChatStatus] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const chatSuggestionsRef = useRef<HTMLDivElement | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const confirmAcceptRef = useRef<HTMLButtonElement | null>(null);
  const confirmOverrideRef = useRef<HTMLButtonElement | null>(null);

  const chatSuggestions = [
    "How is this word commonly used?",
    "Can you give a simple example sentence?",
    "What are common collocations with this word?",
    "Is this word formal or casual?"
  ];

  const loadPage = useCallback(
    async (nextOffset: number, replace = false) => {
      if (fetchingRef.current && !replace) {
        return;
      }
      const requestId = requestIdRef.current;
      fetchingRef.current = true;
      setLoadingMore(true);
      const data = await fetchWords(query, wordFilter, 60, nextOffset);
      if (requestIdRef.current !== requestId) {
        fetchingRef.current = false;
        setLoadingMore(false);
        return;
      }
      setWords((prev) => {
        const merged = replace ? [] : [...prev];
        data.forEach((item) => {
          if (!merged.find((existing) => existing.word_id === item.word_id)) {
            merged.push(item);
          }
        });
        return merged;
      });
      setOffset(nextOffset + data.length);
      setHasMore(data.length === 60);
      fetchingRef.current = false;
      setLoadingMore(false);
    },
    [wordFilter, query]
  );

  useEffect(() => {
    requestIdRef.current += 1;
    setWords([]);
    setOffset(0);
    setHasMore(true);
    setLoadingMore(false);
    fetchingRef.current = false;
    setSelectedWord(null);
    setRequirements([]);
    setWordCards([]);
    setRandomNotice("");
    setFocusedIndex(-1);
    setChatMessages([]);
    setChatInput("");
    setChatStatus("");
    setShowSuggestions(false);
    loadPage(0, true).catch(() => {
      setWords([]);
      setHasMore(false);
    });
  }, [query, wordFilter, loadPage]);

  useEffect(() => {
    if (focusedIndex !== -1 || !words.length) {
      return;
    }
    setFocusedIndex(0);
  }, [focusedIndex, words]);

  useEffect(() => {
    const updateCols = () => {
      const width = window.innerWidth;
      if (width >= 1280) {
        setGridCols(3);
      } else if (width >= 640) {
        setGridCols(2);
      } else {
        setGridCols(1);
      }
    };
    updateCols();
    window.addEventListener("resize", updateCols);
    return () => window.removeEventListener("resize", updateCols);
  }, []);

  const loadDailyProgress = useCallback(async () => {
    try {
      const data = await fetchDailyProgress();
      setDailyGoal(data.goal);
      setLearnedToday(data.learned_today);
      setDailyStatus("");
    } catch (err) {
      setDailyStatus("Daily goal unavailable.");
    }
  }, []);

  useEffect(() => {
    loadDailyProgress().catch(() => null);
  }, [loadDailyProgress]);

  const loadRequirements = useCallback(async (word: Word) => {
    if (!word.is_compound) {
      setRequirements([]);
      return;
    }
    const data = await fetchRequirements(word.word_id);
    setRequirements(data);
  }, []);

  const loadWordCards = useCallback(async (wordId: number) => {
    setWordCardsLoading(true);
    try {
      const data = await fetchWordCards(wordId);
      setWordCards(data);
    } finally {
      setWordCardsLoading(false);
    }
  }, []);

  const missingChildren = useMemo(
    () => requirements.filter((child) => !child.is_learned),
    [requirements]
  );

  const canLearn = useMemo(() => {
    if (!selectedWord) {
      return false;
    }
    if (selectedWord.is_learned) {
      return false;
    }
    if (selectedWord.is_compound) {
      return missingChildren.length === 0;
    }
    return true;
  }, [selectedWord, missingChildren]);

  const progressLabel = useMemo(() => {
    if (!totalQuestions) {
      return "0 / 0";
    }
    return `${answeredCount} / ${totalQuestions}`;
  }, [answeredCount, totalQuestions]);

  const handleSelect = async (word: Word) => {
    const nextIndex = words.findIndex((item) => item.word_id === word.word_id);
    if (nextIndex !== -1) {
      setFocusedIndex(nextIndex);
    }
    setChatMessages([]);
    setChatInput("");
    setChatStatus("");
    setShowSuggestions(false);
    setSelectedWord(word);
    setSessionId(null);
    setCurrentQuestion(null);
    setNextQuestion(null);
    setSubmitted(false);
    setSessionComplete(false);
    setFeedback("");
    setFeedbackTranslation("");
    setFeedbackOpen(false);
    setCorrectAnswer(null);
    setLastCorrect(null);
    setNeedsConfirmation(false);
    setConfirming(false);
    setConfirmStatus("");
    setAnsweredCount(0);
    setTotalQuestions(0);
    setRequirements([]);
    setWordCards([]);
    setRandomNotice("");
    if (word.is_learned) {
      await loadWordCards(word.word_id);
    } else {
      await loadRequirements(word);
    }
  };

  const handleRandom = async () => {
    setRandomNotice("");
    try {
      const word = await fetchRandomUnlearnedWord();
      await handleSelect(word);
    } catch (err) {
      setRandomNotice("No unlearned words available.");
    }
  };

  const handleLearn = async () => {
    if (!selectedWord) {
      return;
    }
    setLoading(true);
    try {
      const response = await startLearn(selectedWord.word_id);
      if (response.status === "blocked") {
        setRequirements(response.missing_children || []);
        return;
      }
      setSessionId(response.session_id || null);
      setTotalQuestions(response.total_questions || 0);
      setAnsweredCount(0);
      setSubmitted(false);
      setFeedback("");
      setFeedbackTranslation("");
      setFeedbackOpen(false);
      setCorrectAnswer(null);
      setLastCorrect(null);
      setNeedsConfirmation(false);
      setConfirming(false);
      setConfirmStatus("");
      setSessionComplete(false);
      if (response.session_id) {
        const next = await fetchNextQuestion(response.session_id);
        setCurrentQuestion(next);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAnswer = async (answer: any) => {
    if (!sessionId || !currentQuestion) {
      return;
    }
    const elapsedMs = questionStart ? Date.now() - questionStart : undefined;
    const response: AnswerResponse = await submitAnswer(
      sessionId,
      currentQuestion.id,
      answer,
      elapsedMs
    );
    const fallback = response.correct ? "Correct" : "Incorrect";
    if (currentQuestion.type === "open_meaning" && response.translation) {
      const evaluation = response.reason || fallback;
      setFeedback(evaluation);
      setFeedbackTranslation(response.translation);
      setFeedbackOpen(true);
    } else {
      setFeedback(response.reason || fallback);
      setFeedbackTranslation("");
      setFeedbackOpen(false);
    }
    setCorrectAnswer(response.correct_answer ?? null);
    setLastCorrect(response.correct);
    setSubmitted(true);
    if (response.needs_confirmation) {
      setNeedsConfirmation(true);
      setConfirmStatus("");
      return;
    }
    setNeedsConfirmation(false);
    setConfirmStatus("");
    await finalizeAnswerResponse(response, sessionId);
  };

  const finalizeAnswerResponse = async (response: AnswerResponse, activeSessionId: number) => {
    if (response.session_complete) {
      setSessionComplete(true);
      setNextQuestion(null);
      setAnsweredCount(totalQuestions);
      await loadPage(0, true);
      await loadDailyProgress();
      window.dispatchEvent(new Event("daily-progress-updated"));
      if (selectedWord) {
        const updated = await fetchWord(selectedWord.word_id);
        setSelectedWord(updated);
        if (updated.is_learned) {
          setRequirements([]);
          await loadWordCards(updated.word_id);
        }
      }
    } else if (response.next_question) {
      setNextQuestion(response.next_question);
    } else {
      const next = await fetchNextQuestion(activeSessionId);
      setNextQuestion(next);
    }
    setAnsweredCount((count) => Math.min(count + 1, totalQuestions));
  };

  const handleConfirmEvaluation = async (accept: boolean) => {
    if (!sessionId || !currentQuestion || confirming) {
      return;
    }
    setConfirming(true);
    setConfirmStatus("");
    try {
      const response = await confirmOpenMeaning(sessionId, currentQuestion.id, accept);
      setNeedsConfirmation(false);
      setLastCorrect(response.correct);
      await finalizeAnswerResponse(response, sessionId);
    } catch (err) {
      setConfirmStatus("Confirmation failed. Try again.");
    } finally {
      setConfirming(false);
    }
  };

  const handleNext = () => {
    if (needsConfirmation) {
      return;
    }
    if (sessionComplete) {
      setSessionId(null);
      setSubmitted(false);
      setFeedback("");
      setFeedbackTranslation("");
      setFeedbackOpen(false);
      setCorrectAnswer(null);
      setLastCorrect(null);
      setSessionComplete(false);
      return;
    }
    if (!nextQuestion) {
      return;
    }
    setCurrentQuestion(nextQuestion);
    setNextQuestion(null);
    setSubmitted(false);
    setFeedback("");
    setFeedbackTranslation("");
    setFeedbackOpen(false);
    setCorrectAnswer(null);
    setLastCorrect(null);
    setNeedsConfirmation(false);
    setConfirming(false);
    setConfirmStatus("");
  };

  const handleCancel = async () => {
    if (!sessionId) {
      return;
    }
    await fetch(
      `${API_BASE}/sessions/${sessionId}/abort`,
      {
        method: "POST"
      }
    );
    setSessionId(null);
    setCurrentQuestion(null);
    setNextQuestion(null);
    setSubmitted(false);
    setFeedback("");
    setFeedbackTranslation("");
    setFeedbackOpen(false);
    setCorrectAnswer(null);
    setLastCorrect(null);
    setNeedsConfirmation(false);
    setConfirming(false);
    setConfirmStatus("");
    setSessionComplete(false);
  };

  const handleCloseWordModal = () => {
    setSelectedWord(null);
    setRequirements([]);
    setWordCards([]);
    setChatMessages([]);
    setChatInput("");
    setChatStatus("");
    setShowSuggestions(false);
  };

  const formatDueDate = (timestamp: number) => {
    if (!timestamp) {
      return "—";
    }
    return new Date(timestamp * 1000).toLocaleString();
  };

  const formatLearnedDate = (timestamp?: number | null) => {
    if (!timestamp) {
      return "—";
    }
    return new Date(timestamp * 1000).toLocaleString();
  };

  const sessionActive = Boolean(sessionId);
  const showSessionModal = sessionActive || loading;
  const showWordModal = Boolean(selectedWord) && !showSessionModal;
  const modalOpen = showSessionModal || showWordModal;

  useEffect(() => {
    if (!needsConfirmation || currentQuestion?.type !== "open_meaning") {
      return;
    }
    requestAnimationFrame(() => {
      confirmAcceptRef.current?.focus();
    });
  }, [needsConfirmation, currentQuestion?.type, lastCorrect, currentQuestion?.id]);

  useEffect(() => {
    if (!needsConfirmation) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.shiftKey) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (lastCorrect) {
        handleConfirmEvaluation(true);
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (active === confirmOverrideRef.current) {
        handleConfirmEvaluation(false);
      } else {
        handleConfirmEvaluation(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [needsConfirmation, lastCorrect, handleConfirmEvaluation]);

  useEffect(() => {
    if (!needsConfirmation || lastCorrect !== false) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      const isEditable = target?.isContentEditable;
      if (tag === "input" || tag === "textarea" || isEditable) {
        return;
      }
      event.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      if (active === confirmAcceptRef.current) {
        confirmOverrideRef.current?.focus();
      } else {
        confirmAcceptRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [needsConfirmation, lastCorrect]);

  useEffect(() => {
    if (!showSessionModal || (!submitted && !sessionComplete) || needsConfirmation) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        handleNext();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showSessionModal, submitted, sessionComplete, needsConfirmation, handleNext]);

  useEffect(() => {
    if (modalOpen || !words.length) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      const isTextArea = tag === "textarea";
      const isInput = tag === "input";
      const isSelect = tag === "select";
      const isEditable = target?.isContentEditable;
      if (isInput || isTextArea || isSelect || isEditable) {
        return;
      }
      if (event.key === "Enter" && focusedIndex >= 0) {
        event.preventDefault();
        const word = words[focusedIndex];
        if (word) {
          void handleSelect(word);
        }
        return;
      }
      const key = event.key;
      const moves = {
        ArrowUp: -gridCols,
        ArrowDown: gridCols,
        ArrowLeft: -1,
        ArrowRight: 1,
        w: -gridCols,
        W: -gridCols,
        s: gridCols,
        S: gridCols,
        a: -1,
        A: -1,
        d: 1,
        D: 1
      } as Record<string, number>;
      if (!(key in moves)) {
        return;
      }
      event.preventDefault();
      const delta = moves[key];
      const current = focusedIndex === -1 ? 0 : focusedIndex;
      const next = Math.max(0, Math.min(current + delta, words.length - 1));
      setFocusedIndex(next);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, words, focusedIndex, gridCols, handleSelect]);

  useEffect(() => {
    if (!showWordModal || !canLearn || sessionActive) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.shiftKey) {
        return;
      }
      event.preventDefault();
      handleLearn();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showWordModal, canLearn, sessionActive, handleLearn]);

  useEffect(() => {
    if (!modalOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      if (showSessionModal && sessionActive) {
        void handleCancel();
        return;
      }
      if (showWordModal) {
        handleCloseWordModal();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    modalOpen,
    showSessionModal,
    showWordModal,
    sessionActive,
    handleCancel,
    handleCloseWordModal
  ]);

  useEffect(() => {
    if (modalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [modalOpen]);

  useEffect(() => {
    if (currentQuestion) {
      setQuestionStart(Date.now());
    }
  }, [currentQuestion?.id]);

  useEffect(() => {
    if (!chatEndRef.current) {
      return;
    }
    chatEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatMessages]);

  useEffect(() => {
    if (!showSuggestions) {
      return;
    }
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (chatSuggestionsRef.current && target) {
        if (!chatSuggestionsRef.current.contains(target)) {
          setShowSuggestions(false);
        }
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [showSuggestions]);

  useEffect(() => {
    if (!showWordModal || !selectedWord?.is_learned) {
      return;
    }
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
    });
  }, [showWordModal, selectedWord?.word_id, selectedWord?.is_learned]);

  const handleSendChat = async (override?: string) => {
    if (!selectedWord || !selectedWord.is_learned) {
      return;
    }
    const trimmed = (override ?? chatInput).trim();
    if (!trimmed || chatLoading) {
      return;
    }
    const nextMessages: ChatMessage[] = [
      ...chatMessages,
      { role: "user", content: trimmed }
    ];
    setChatMessages(nextMessages);
    setChatInput("");
    setChatStatus("");
    setChatLoading(true);
    try {
      const response = await sendWordChat(selectedWord.word_id, nextMessages);
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: response.message }
      ]);
    } catch (err) {
      setChatStatus("Chat unavailable right now.");
    } finally {
      setChatLoading(false);
    }
  };

  useEffect(() => {
    const onScroll = () => {
      if (modalOpen || loadingMore || !hasMore) {
        return;
      }
      const scrollTop = window.scrollY;
      const viewport = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      if (scrollTop + viewport >= docHeight - 200) {
        loadPage(offset).catch(() => null);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hasMore, loadingMore, loadPage, offset, modalOpen]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="text-3xl font-semibold">Words</div>
          <button
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            onClick={handleRandom}
          >
            Random
          </button>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              Daily goal:{" "}
              <span className="font-semibold text-slate-900">{dailyGoal}</span>
            </div>
            <div>
              Words learned today:{" "}
              <span className="font-semibold text-slate-900">{learnedToday}</span>
            </div>
            <div className="flex-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{
                    width:
                      dailyGoal > 0
                        ? `${Math.min((learnedToday / dailyGoal) * 100, 100)}%`
                        : "0%"
                  }}
                />
              </div>
            </div>
          </div>
          {dailyStatus && (
            <div className="mt-2 text-xs text-slate-500">{dailyStatus}</div>
          )}
        </div>
        <SearchBar value={query} onChange={setQuery} />
        {randomNotice && <div className="text-sm text-slate-500">{randomNotice}</div>}
        <div
          className="flex w-full cursor-pointer items-center rounded-full border border-slate-200 bg-white p-1.5 text-sm font-semibold shadow-sm"
          role="button"
          tabIndex={0}
          onClick={() =>
            setWordFilter((prev) => (prev === "unlearned" ? "learned" : "unlearned"))
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setWordFilter((prev) =>
                prev === "unlearned" ? "learned" : "unlearned"
              );
            }
          }}
        >
          <button
            className={[
              "flex-1 rounded-full px-4 py-2 text-center transition",
              wordFilter === "unlearned"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-800"
            ].join(" ")}
            onClick={(event) => {
              event.stopPropagation();
              setWordFilter((prev) =>
                prev === "unlearned" ? "learned" : "unlearned"
              );
            }}
            type="button"
          >
            To learn
          </button>
          <button
            className={[
              "flex-1 rounded-full px-4 py-2 text-center transition",
              wordFilter === "learned"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-800"
            ].join(" ")}
            onClick={(event) => {
              event.stopPropagation();
              setWordFilter((prev) =>
                prev === "unlearned" ? "learned" : "unlearned"
              );
            }}
            type="button"
          >
            Learned
          </button>
        </div>
      </header>

      <section className="space-y-3">
        <div className="text-sm uppercase tracking-wide text-slate-500">Results</div>
        <div className="text-xs text-slate-500">Click a word to view details.</div>
        <WordList
          words={words}
          selectedId={selectedWord?.word_id}
          focusedId={words[focusedIndex]?.word_id}
          onSelect={handleSelect}
          hasMore={hasMore}
          loading={loadingMore}
        />
      </section>

      {showWordModal && selectedWord && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm px-4">
          <div
            className={[
              "w-full max-w-6xl gap-4",
              selectedWord.is_learned
                ? "grid xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
                : "flex justify-center"
            ].join(" ")}
          >
            <div className="flex h-full w-full flex-col space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="text-lg font-semibold">
                {selectedWord.hanzi} · Card Details
              </div>
              <button
                className="text-sm text-slate-500 hover:text-slate-700"
                onClick={handleCloseWordModal}
              >
                Close
              </button>
            </div>
            {!selectedWord.is_learned ? (
              <WordFocusCard
                word={selectedWord}
                requirements={missingChildren.length ? missingChildren : requirements}
                canLearn={canLearn}
                onLearn={handleLearn}
                sessionActive={sessionActive}
                progressLabel={progressLabel}
              />
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  <WordCard word={selectedWord} />
                </div>
                <div className="text-sm text-slate-600">
                  Learned at:{" "}
                  <span className="font-semibold text-slate-800">
                    {formatLearnedDate(selectedWord.learned_at)}
                  </span>
                </div>
                <div className="space-y-2">
                  <div className="text-sm uppercase tracking-wide text-slate-500">
                    Active question cards
                  </div>
                  <div className="max-h-72 overflow-y-auto pr-1">
                  {wordCardsLoading ? (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                      Loading cards...
                    </div>
                  ) : wordCards.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {wordCards.map((card) => (
                        <div
                          key={card.question_id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="uppercase">
                              {card.scope} · {card.type}
                            </span>
                            <span>HSK {card.hsk_level}</span>
                          </div>
                          <div className="mt-2 text-sm font-semibold text-slate-800">
                            {card.ability_focus} focus
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                            <div>Learned: {formatLearnedDate(card.learned_at)}</div>
                            <div>Due: {formatDueDate(card.due_ts)}</div>
                            <div>Reviewed: {card.reps}</div>
                            <div>Stability: {card.stability.toFixed(2)}</div>
                            <div>Difficulty: {card.difficulty.toFixed(2)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                      No active question cards yet.
                    </div>
                  )}
                  </div>
                </div>
              </div>
            )}
            </div>
            {selectedWord.is_learned && (
              <div className="flex h-full w-full max-w-sm flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xl max-h-[80vh] min-h-0 overflow-visible">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-slate-800">
                    Ask about {selectedWord.hanzi}
                  </div>
                </div>
                <div className="mt-3 flex-1 min-h-0 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 min-h-[18rem]">
                  {chatMessages.length === 0 && (
                    <div className="space-y-3 text-xs text-slate-500">
                      <div>Try one of these:</div>
                      <div className="flex flex-wrap gap-2">
                        {chatSuggestions.map((prompt) => (
                          <button
                            key={prompt}
                            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-slate-300 hover:text-slate-800"
                            onClick={() => handleSendChat(prompt)}
                            disabled={chatLoading}
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="space-y-3">
                    {chatMessages.map((msg, idx) => (
                      <div
                        key={`${msg.role}-${idx}`}
                        className={[
                          "max-w-[85%] rounded-lg px-3 py-2",
                          msg.role === "user"
                            ? "ml-auto bg-slate-900 text-white"
                            : "bg-white text-slate-700 shadow"
                        ].join(" ")}
                      >
                        {msg.content}
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="w-fit rounded-lg bg-white px-3 py-2 text-xs text-slate-500 shadow">
                        Thinking...
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                </div>
                {chatStatus && (
                  <div className="mt-2 text-xs text-rose-500">{chatStatus}</div>
                )}
                <div className="mt-3 space-y-2">
                  <div className="relative" ref={chatSuggestionsRef}>
                    <textarea
                      ref={chatInputRef}
                      className="min-h-[72px] w-full rounded-md border border-slate-200 px-2 py-2 text-sm pr-20"
                      placeholder="Ask a question..."
                    value={chatInput}
                    onChange={(event) => setChatInput(event.target.value)}
                    onKeyDown={(event) => {
                      const handled = applyToneNumberInput(
                        event,
                        chatInput,
                        setChatInput,
                        chatInputRef
                      );
                      if (handled) {
                        return;
                      }
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        handleSendChat();
                        }
                      }}
                    />
                    <button
                      className="absolute right-2 top-2 rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-slate-300"
                      onClick={() => setShowSuggestions((prev) => !prev)}
                      type="button"
                    >
                      Suggestions
                    </button>
                    {showSuggestions && (
                      <div className="absolute right-0 bottom-full z-20 mb-2 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400">
                          Suggested questions
                        </div>
                        <div className="mt-2 space-y-2">
                          {chatSuggestions.map((prompt) => (
                            <button
                              key={`popup-${prompt}`}
                              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-2 text-left text-xs text-slate-600 hover:border-slate-300 hover:bg-slate-100"
                              onClick={() => {
                                setShowSuggestions(false);
                                handleSendChat(prompt);
                              }}
                              disabled={chatLoading}
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <button
                      className={[
                        "rounded-md px-3 py-2 text-sm font-semibold transition",
                        chatLoading || !chatInput.trim()
                          ? "cursor-not-allowed bg-slate-200 text-slate-500"
                          : "bg-slate-900 text-white hover:bg-slate-700"
                      ].join(" ")}
                      onClick={() => handleSendChat()}
                      disabled={chatLoading || !chatInput.trim()}
                    >
                      Send
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm px-4">
          <div className="relative w-full max-w-3xl space-y-4 overflow-visible rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="text-lg font-semibold">Learning Session</div>
              <button
                className="text-sm text-slate-500 hover:text-slate-700"
                onClick={handleCancel}
              >
                Cancel
              </button>
            </div>
            <div className="text-sm text-slate-500">Progress: {progressLabel}</div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{
                  width:
                    totalQuestions > 0
                      ? `${Math.min((answeredCount / totalQuestions) * 100, 100)}%`
                      : "0%"
                }}
              />
            </div>
            {loading && (
              <div className="rounded-md border border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                Starting session...
              </div>
            )}
            {currentQuestion && (
              <QuestionCard
                question={currentQuestion}
                onSubmit={handleAnswer}
                submitDisabled={submitted}
                correctAnswer={correctAnswer}
                isCorrect={lastCorrect}
              />
            )}
            {feedback && feedbackOpen && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <div className="text-xs uppercase tracking-wide text-slate-500">
                  Open-ended feedback
                </div>
                <div className="mt-2 grid gap-2">
                  <div>
                    <div className="text-xs text-slate-500">Evaluation</div>
                    <div className="text-sm text-slate-700">{feedback}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Translation</div>
                    <div className="text-sm text-slate-700">
                      {feedbackTranslation}
                    </div>
                  </div>
                  {needsConfirmation && currentQuestion?.type === "open_meaning" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {lastCorrect ? (
                        <button
                          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
                          onClick={() => handleConfirmEvaluation(true)}
                          disabled={confirming}
                          ref={confirmAcceptRef}
                        >
                          Accept evaluation
                        </button>
                      ) : (
                        <>
                          <button
                            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                            onClick={() => handleConfirmEvaluation(true)}
                            disabled={confirming}
                            ref={confirmAcceptRef}
                          >
                            Accept (mark incorrect)
                          </button>
                          <button
                            className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                            onClick={() => handleConfirmEvaluation(false)}
                            disabled={confirming}
                            ref={confirmOverrideRef}
                          >
                            Mark as correct
                          </button>
                        </>
                      )}
                      {confirmStatus && (
                        <span className="text-xs text-rose-500">{confirmStatus}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
            {sessionComplete && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                Session complete. Press finish to close.
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                className={[
                  "rounded-md px-4 py-2 text-sm font-semibold transition",
                  submitted && !needsConfirmation || sessionComplete
                    ? "bg-slate-900 text-white hover:bg-slate-700"
                    : "cursor-not-allowed bg-slate-300 text-slate-500"
                ].join(" ")}
                onClick={handleNext}
                disabled={needsConfirmation || (!submitted && !sessionComplete)}
              >
                {sessionComplete ? "Finish" : "Next question"}
              </button>
            </div>
            {currentQuestion && (
              <QuestionChatPanel
                questionId={currentQuestion.id}
                visible={submitted}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CardPage;
