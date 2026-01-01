import { useCallback, useEffect, useMemo, useState } from "react";
import { DailyProgressResponse, fetchDailyProgress } from "../api";

const defaultProgress: DailyProgressResponse = {
  goal: 0,
  learned_today: 0,
  review_done_today: false,
  streak: 0
};

const formatTimeLeft = (ms: number) => {
  if (ms <= 0) {
    return "0h 0m";
  }
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
};

const StreakIndicator = () => {
  const [progress, setProgress] = useState<DailyProgressResponse>(defaultProgress);
  const [status, setStatus] = useState("");
  const [now, setNow] = useState(Date.now());

  const loadProgress = useCallback(async () => {
    try {
      const data = await fetchDailyProgress();
      setProgress(data);
      setStatus("");
    } catch (err) {
      setStatus("Streak unavailable");
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const safeLoad = async () => {
      if (!mounted) {
        return;
      }
      await loadProgress();
    };
    void safeLoad();
    const onFocus = () => void safeLoad();
    const onRefresh = () => void safeLoad();
    window.addEventListener("focus", onFocus);
    window.addEventListener("daily-progress-updated", onRefresh);
    return () => {
      mounted = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("daily-progress-updated", onRefresh);
    };
  }, [loadProgress]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = Math.max(progress.goal - progress.learned_today, 0);
  const goalMet = progress.goal === 0 ? true : remaining <= 0;
  const fulfilledToday = goalMet && progress.review_done_today;

  const timeLeft = useMemo(() => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return formatTimeLeft(end.getTime() - now);
  }, [now]);

  return (
    <div className="group relative flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
        <path
          d="M12 2C9 5.6 6.5 8.9 6.5 12.6a5.5 5.5 0 0 0 11 0C17.5 8.9 15 5.6 12 2z"
          className={
            fulfilledToday
              ? "fill-amber-500"
              : "fill-none stroke-amber-500 stroke-2"
          }
        />
        {fulfilledToday && (
          <path
            d="M12 8c-1.7 2.2-2.6 3.7-2.6 5.2a2.6 2.6 0 0 0 5.2 0c0-1.5-.9-3-2.6-5.2z"
            className="fill-amber-200"
          />
        )}
      </svg>
      <span>{progress.streak}</span>
      {status && <span className="text-xs text-amber-700">{status}</span>}
      <div className="pointer-events-none absolute right-0 top-full z-20 mt-2 w-60 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 opacity-0 shadow-lg transition group-hover:opacity-100">
        <div className="text-[11px] uppercase tracking-wide text-slate-500">
          Streak today
        </div>
        <div className="mt-2 space-y-1">
          <div>
            Learn {remaining} more word{remaining === 1 ? "" : "s"}{" "}
            <span className="text-slate-500">
              ({progress.learned_today}/{progress.goal})
            </span>
          </div>
          <div>
            Review session:{" "}
            <span className="font-semibold text-slate-800">
              {progress.review_done_today ? "Done" : "Not yet"}
            </span>
          </div>
          <div className="text-slate-500">Time left: {timeLeft}</div>
        </div>
      </div>
    </div>
  );
};

export default StreakIndicator;
