import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChartPoint,
  DailyProgressResponse,
  LearnedPoint,
  ReviewTimelineBucket,
  fetchCardMastery,
  fetchCardsLearned,
  fetchDailyProgress,
  fetchReviewTimeline,
  fetchWordDistribution,
  fetchWordMastery
} from "../api";
import LearnedChart from "../components/LearnedChart";
import MasteryChart from "../components/MasteryChart";
import WordDistributionPie from "../components/WordDistributionPie";

const StatsPage = () => {
  const [timeline, setTimeline] = useState<ReviewTimelineBucket[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [chartMode, setChartMode] = useState<"card" | "word">("card");
  const [granularity, setGranularity] = useState("month");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [learnedGranularity, setLearnedGranularity] = useState("month");
  const [learnedStart, setLearnedStart] = useState("");
  const [learnedEnd, setLearnedEnd] = useState("");
  const [cardMastery, setCardMastery] = useState<ChartPoint[]>([]);
  const [wordMastery, setWordMastery] = useState<ChartPoint[]>([]);
  const [learnedData, setLearnedData] = useState<LearnedPoint[]>([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [learnedLoading, setLearnedLoading] = useState(false);
  const [wordDistribution, setWordDistribution] = useState({
    not_learned: 0,
    new: 0,
    learning: 0,
    mastered: 0
  });
  const [distributionLoading, setDistributionLoading] = useState(false);
  const [dailyProgress, setDailyProgress] = useState<DailyProgressResponse>({
    goal: 0,
    learned_today: 0,
    review_done_today: false,
    streak: 0
  });
  const [dailyStatus, setDailyStatus] = useState("");

  const loadTimeline = useCallback(async () => {
    setTimelineLoading(true);
    try {
      const data = await fetchReviewTimeline();
      setTimeline(data);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  const loadDailyProgress = useCallback(async () => {
    try {
      const data = await fetchDailyProgress();
      setDailyProgress(data);
      setDailyStatus("");
    } catch (err) {
      setDailyStatus("Daily goal unavailable.");
    }
  }, []);

  const loadMastery = useCallback(async () => {
    setChartLoading(true);
    try {
      const hasWindow = Boolean(start && end);
      const params = {
        start: hasWindow ? start : undefined,
        end: hasWindow ? end : undefined,
        granularity
      };
      const [cards, words] = await Promise.all([
        fetchCardMastery(params),
        fetchWordMastery(params)
      ]);
      setCardMastery(cards);
      setWordMastery(words);
    } finally {
      setChartLoading(false);
    }
  }, [end, granularity, start]);

  const loadLearned = useCallback(async () => {
    setLearnedLoading(true);
    try {
      const hasWindow = Boolean(learnedStart && learnedEnd);
      const params = {
        start: hasWindow ? learnedStart : undefined,
        end: hasWindow ? learnedEnd : undefined,
        granularity: learnedGranularity
      };
      const data = await fetchCardsLearned(params);
      setLearnedData(data);
    } finally {
      setLearnedLoading(false);
    }
  }, [learnedEnd, learnedGranularity, learnedStart]);

  const loadDistribution = useCallback(async () => {
    setDistributionLoading(true);
    try {
      const data = await fetchWordDistribution();
      setWordDistribution(data);
    } finally {
      setDistributionLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTimeline().catch(() => null);
  }, [loadTimeline]);

  useEffect(() => {
    loadDailyProgress().catch(() => null);
  }, [loadDailyProgress]);

  useEffect(() => {
    loadMastery().catch(() => null);
  }, [loadMastery]);

  useEffect(() => {
    loadLearned().catch(() => null);
  }, [loadLearned]);

  useEffect(() => {
    loadDistribution().catch(() => null);
  }, [loadDistribution]);

  const totalTimeline = useMemo(
    () => timeline.reduce((sum, bucket) => sum + bucket.count, 0),
    [timeline]
  );

  const activeMastery = chartMode === "card" ? cardMastery : wordMastery;

  const masteryTotals = useMemo(() => {
    if (!activeMastery.length) {
      return { total: 0, new: 0, learning: 0, mastered: 0 };
    }
    const last = activeMastery[activeMastery.length - 1];
    return {
      total: last.new + last.learning + last.mastered,
      new: last.new,
      learning: last.learning,
      mastered: last.mastered
    };
  }, [activeMastery]);

  const learnedTotal = useMemo(
    () => learnedData.reduce((sum, point) => sum + point.count, 0),
    [learnedData]
  );

  const distributionTotal = useMemo(
    () =>
      wordDistribution.not_learned +
      wordDistribution.new +
      wordDistribution.learning +
      wordDistribution.mastered,
    [wordDistribution]
  );

  const weeklyGoal = dailyProgress.goal * 7;
  const monthlyGoal = dailyProgress.goal * 30;
  const yearlyGoal = dailyProgress.goal * 365;

  const learnedGoal = useMemo(() => {
    if (!dailyProgress.goal) {
      return 0;
    }
    if (learnedGranularity === "day") {
      return dailyProgress.goal;
    }
    if (learnedGranularity === "year") {
      return dailyProgress.goal * 365;
    }
    return dailyProgress.goal * 30;
  }, [dailyProgress.goal, learnedGranularity]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="text-3xl font-semibold">Statistics</div>
        <p className="text-sm text-slate-500">
          Progress snapshots update after learn or review sessions.
        </p>
      </header>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <div className="text-sm uppercase tracking-wide text-slate-500">
          Daily goals
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">Daily</div>
            <div className="mt-2 text-2xl font-semibold text-slate-900">
              {dailyProgress.goal}
            </div>
            <div className="text-xs text-slate-500">goal</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">
              Weekly
            </div>
            <div className="mt-2 text-2xl font-semibold text-slate-900">
              {weeklyGoal}
            </div>
            <div className="text-xs text-slate-500">goal</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">
              Monthly
            </div>
            <div className="mt-2 text-2xl font-semibold text-slate-900">
              {monthlyGoal}
            </div>
            <div className="text-xs text-slate-500">goal</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">
              Yearly
            </div>
            <div className="mt-2 text-2xl font-semibold text-slate-900">
              {yearlyGoal}
            </div>
            <div className="text-xs text-slate-500">goal</div>
          </div>
        </div>
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              Words learned today:{" "}
              <span className="font-semibold text-slate-900">
                {dailyProgress.learned_today}
              </span>
            </div>
            <div>
              Review done:{" "}
              <span className="font-semibold text-slate-900">
                {dailyProgress.review_done_today ? "Yes" : "No"}
              </span>
            </div>
            <div>
              Streak:{" "}
              <span className="font-semibold text-slate-900">
                {dailyProgress.streak} days
              </span>
            </div>
            <div className="flex-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{
                    width:
                      dailyProgress.goal > 0
                        ? `${Math.min(
                            (dailyProgress.learned_today / dailyProgress.goal) * 100,
                            100
                          )}%`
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
      </section>

      <section className="space-y-3">
        <div className="text-sm uppercase tracking-wide text-slate-500">Timeline</div>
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

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm uppercase tracking-wide text-slate-500">
              Mastery
            </div>
            <div className="text-xl font-semibold text-slate-900">
              {chartMode === "card" ? "Question mastery" : "Word mastery"}
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-slate-100 p-1 text-sm">
            <button
              className={[
                "rounded-full px-3 py-1 text-sm font-semibold transition",
                chartMode === "card"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              ].join(" ")}
              onClick={() => setChartMode("card")}
            >
              Questions
            </button>
            <button
              className={[
                "rounded-full px-3 py-1 text-sm font-semibold transition",
                chartMode === "word"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              ].join(" ")}
              onClick={() => setChartMode("word")}
            >
              Words
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-sm text-slate-600">
          <label className="flex flex-col gap-1">
            Start date
            <input
              type="date"
              className="rounded-md border border-slate-200 px-2 py-1"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            End date
            <input
              type="date"
              className="rounded-md border border-slate-200 px-2 py-1"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            Granularity
            <select
              className="rounded-md border border-slate-200 bg-white px-2 py-1"
              value={granularity}
              onChange={(event) => setGranularity(event.target.value)}
            >
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
              <option value="year">Year</option>
            </select>
          </label>
          <div className="ml-auto flex flex-wrap gap-2 text-xs text-slate-500">
            <span>Total: {masteryTotals.total}</span>
            <span>New: {masteryTotals.new}</span>
            <span>Learning: {masteryTotals.learning}</span>
            <span>Mastered: {masteryTotals.mastered}</span>
          </div>
        </div>

        {chartLoading ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            Loading mastery...
          </div>
        ) : (
          <MasteryChart
            data={activeMastery}
            granularity={granularity}
            title={chartMode === "card" ? "Question mastery" : "Word mastery"}
          />
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm uppercase tracking-wide text-slate-500">
              Words learned
            </div>
            <div className="text-xl font-semibold text-slate-900">
              Words learned per {learnedGranularity}
            </div>
          </div>
          <div className="text-xs text-slate-500">Total in range: {learnedTotal}</div>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-sm text-slate-600">
          <label className="flex flex-col gap-1">
            Start date
            <input
              type="date"
              className="rounded-md border border-slate-200 px-2 py-1"
              value={learnedStart}
              onChange={(event) => setLearnedStart(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            End date
            <input
              type="date"
              className="rounded-md border border-slate-200 px-2 py-1"
              value={learnedEnd}
              onChange={(event) => setLearnedEnd(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            Granularity
            <select
              className="rounded-md border border-slate-200 bg-white px-2 py-1"
              value={learnedGranularity}
              onChange={(event) => setLearnedGranularity(event.target.value)}
            >
              <option value="day">Day</option>
              <option value="month">Month</option>
              <option value="year">Year</option>
            </select>
          </label>
          <div className="ml-auto text-xs text-slate-500">
            Goal line: {learnedGoal}
          </div>
        </div>
        {learnedLoading ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            Loading learned words...
          </div>
        ) : (
          <LearnedChart
            data={learnedData}
            granularity={learnedGranularity}
            title="Words learned"
            goal={learnedGoal}
          />
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm uppercase tracking-wide text-slate-500">
              Word distribution
            </div>
            <div className="text-xl font-semibold text-slate-900">
              Learned vs unlearned
            </div>
          </div>
          <div className="text-xs text-slate-500">Total words: {distributionTotal}</div>
        </div>
        {distributionLoading ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            Loading distribution...
          </div>
        ) : (
          <WordDistributionPie distribution={wordDistribution} />
        )}
      </section>
    </div>
  );
};

export default StatsPage;
