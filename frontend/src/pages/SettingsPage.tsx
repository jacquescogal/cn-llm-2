import { useEffect, useState } from "react";
import { fetchDailyGoal, saveDailyGoal } from "../api";

const SettingsPage = () => {
  const [goal, setGoal] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchDailyGoal()
      .then((data) => setGoal(String(data.goal)))
      .catch(() => setStatus("Unable to load daily goal."));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatus("");
    try {
      const nextGoal = Number.parseInt(goal || "0", 10);
      const response = await saveDailyGoal(
        Number.isFinite(nextGoal) && nextGoal >= 0 ? nextGoal : 0
      );
      setGoal(String(response.goal));
      setStatus("Saved.");
    } catch (err) {
      setStatus("Save failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="space-y-2">
        <div className="text-3xl font-semibold">Settings</div>
        <div className="text-sm text-slate-500">
          Set your daily learning target for new cards.
        </div>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="text-sm uppercase tracking-wide text-slate-500">
          Daily goal
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="number"
            min="0"
            className="w-32 rounded-md border border-slate-200 px-3 py-2 text-sm"
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
          />
          <button
            className={[
              "rounded-md px-4 py-2 text-sm font-semibold transition",
              saving
                ? "cursor-not-allowed bg-slate-200 text-slate-500"
                : "bg-slate-900 text-white hover:bg-slate-700"
            ].join(" ")}
            onClick={handleSave}
            disabled={saving}
          >
            Save
          </button>
          {status && <span className="text-sm text-slate-500">{status}</span>}
        </div>
      </section>
    </div>
  );
};

export default SettingsPage;
