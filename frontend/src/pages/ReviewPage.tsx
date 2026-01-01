import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AnswerResponse,
  Question,
  confirmOpenMeaning,
  fetchNextQuestion,
  fetchReviewTimeline,
  ReviewTimelineBucket,
  startReviewSession,
  submitAnswer
} from "../api";
import QuestionCard from "../components/QuestionCard";
import QuestionChatPanel from "../components/QuestionChatPanel";

const ReviewPage = () => {
  const [reviewCount, setReviewCount] = useState("20");
  const [notice, setNotice] = useState("");
  const [timeline, setTimeline] = useState<ReviewTimelineBucket[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const [sessionId, setSessionId] = useState<number | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [nextQuestion, setNextQuestion] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackTranslation, setFeedbackTranslation] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [correctAnswer, setCorrectAnswer] = useState<any>(null);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState("");
  const [sessionComplete, setSessionComplete] = useState(false);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [loadingSession, setLoadingSession] = useState(false);
  const [questionStart, setQuestionStart] = useState<number | null>(null);
  const confirmAcceptRef = useRef<HTMLButtonElement | null>(null);
  const confirmOverrideRef = useRef<HTMLButtonElement | null>(null);

  const progressLabel = useMemo(() => {
    if (!totalQuestions) {
      return "0 / 0";
    }
    return `${answeredCount} / ${totalQuestions}`;
  }, [answeredCount, totalQuestions]);

  const loadTimeline = useCallback(async () => {
    setTimelineLoading(true);
    try {
      const data = await fetchReviewTimeline();
      setTimeline(data);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTimeline().catch(() => null);
  }, [loadTimeline]);

  const totalTimeline = useMemo(
    () => timeline.reduce((sum, bucket) => sum + bucket.count, 0),
    [timeline]
  );

  const resetSession = () => {
    setSessionId(null);
    setCurrentQuestion(null);
    setNextQuestion(null);
    setFeedback("");
    setFeedbackTranslation("");
    setFeedbackOpen(false);
    setCorrectAnswer(null);
    setLastCorrect(null);
    setNeedsConfirmation(false);
    setConfirming(false);
    setConfirmStatus("");
    setSubmitted(false);
    setSessionComplete(false);
  };

  const abortSession = async (id: number) => {
    await fetch(
      `${import.meta.env.VITE_API_BASE || "http://localhost:8000"}/sessions/${id}/abort`,
      { method: "POST" }
    );
  };

  const startSession = async (mode: "due" | "count") => {
    setNotice("");
    setLoadingSession(true);
    try {
      const parsed = Number.parseInt(reviewCount || "0", 10);
      const countValue = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
      const payload = mode === "count" ? { mode, count: countValue } : { mode };
      const response = await startReviewSession(payload);
      if (!response.total_questions) {
        setNotice("No question cards ready for review.");
        await abortSession(response.session_id);
        return;
      }
      setSessionId(response.session_id);
      setTotalQuestions(response.total_questions);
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
      const next = await fetchNextQuestion(response.session_id);
      setCurrentQuestion(next);
    } finally {
      setLoadingSession(false);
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
      await loadTimeline();
      window.dispatchEvent(new Event("daily-progress-updated"));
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
      resetSession();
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
    await abortSession(sessionId);
    resetSession();
  };

  const sessionActive = Boolean(sessionId);
  const showModal = sessionActive || loadingSession;
  const disableStart = loadingSession || sessionActive;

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
    if (!showModal || (!submitted && !sessionComplete) || needsConfirmation) {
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
  }, [showModal, submitted, sessionComplete, needsConfirmation, handleNext]);

  useEffect(() => {
    if (!showModal) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      void handleCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showModal, handleCancel]);

  useEffect(() => {
    if (showModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [showModal]);

  useEffect(() => {
    if (currentQuestion) {
      setQuestionStart(Date.now());
    }
  }, [currentQuestion?.id]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="text-3xl font-semibold">Review</div>
        <p className="text-sm text-slate-500">
          Question cards are due if their next review is within 24 hours.
        </p>
      </header>

      <section className="space-y-3">
        <div className="text-sm uppercase tracking-wide text-slate-500">
          Timeline
        </div>
        {timelineLoading ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            Loading timeline...
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {timeline.map((bucket) => (
              <div
                key={bucket.label}
                className="relative overflow-hidden rounded-lg border border-slate-200 bg-white p-4"
              >
                <div
                  className="absolute inset-x-0 bottom-0 bg-emerald-200/70"
                  style={{
                    height: totalTimeline
                      ? `${Math.min((bucket.count / totalTimeline) * 100, 100)}%`
                      : "0%"
                  }}
                />
                <div className="relative z-10 text-xs uppercase tracking-wide text-slate-500">
                  {bucket.label}
                </div>
                <div className="relative z-10 mt-2 text-2xl font-semibold text-slate-900">
                  {bucket.count}
                </div>
                <div className="relative z-10 text-xs text-slate-500">
                  question cards
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <div className="text-sm uppercase tracking-wide text-slate-500">
          Start review session
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            className={[
              "rounded-md px-4 py-2 text-sm font-semibold transition",
              disableStart
                ? "cursor-not-allowed bg-slate-300 text-slate-500"
                : "bg-slate-900 text-white hover:bg-slate-700"
            ].join(" ")}
            onClick={() => startSession("due")}
            disabled={disableStart}
          >
            Review due question cards
          </button>
          <div className="flex flex-1 items-center gap-2">
            <input
              type="number"
              min="1"
              className="w-24 rounded-md border border-slate-200 px-2 py-1 text-sm"
              value={reviewCount}
              onChange={(event) => setReviewCount(event.target.value)}
              disabled={disableStart}
            />
            <button
              className={[
                "rounded-md px-4 py-2 text-sm font-semibold transition",
                disableStart
                  ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-100"
              ].join(" ")}
              onClick={() => startSession("count")}
              disabled={disableStart}
            >
              Review question count
            </button>
          </div>
        </div>
        {notice && <div className="text-sm text-slate-500">{notice}</div>}
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm px-4">
          <div className="relative w-full max-w-3xl space-y-4 overflow-visible rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="text-lg font-semibold">Review Session</div>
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
            {loadingSession && (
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
                Review complete. Press finish to close.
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

export default ReviewPage;
