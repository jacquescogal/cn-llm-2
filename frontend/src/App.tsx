import { BrowserRouter, NavLink, Route, Routes } from "react-router-dom";
import CardPage from "./pages/CardPage";
import ReviewPage from "./pages/ReviewPage";
import SettingsPage from "./pages/SettingsPage";
import StatsPage from "./pages/StatsPage";
import StreakIndicator from "./components/StreakIndicator";

const App = () => {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      "rounded-full px-4 py-1.5 text-sm font-semibold transition",
      isActive ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
    ].join(" ");

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-100">
        <nav className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <div className="text-lg font-semibold">Hanzi Learning</div>
            <div className="flex items-center gap-3">
              <StreakIndicator />
              <div className="flex items-center gap-2 rounded-full bg-slate-100 p-1">
              <NavLink to="/" end className={linkClass}>
                Words
              </NavLink>
              <NavLink to="/review" className={linkClass}>
                Review
              </NavLink>
              <NavLink to="/stats" className={linkClass}>
                Stats
              </NavLink>
              <NavLink to="/settings" className={linkClass}>
                Settings
              </NavLink>
              </div>
            </div>
          </div>
        </nav>
        <main className="px-6 py-8">
          <Routes>
            <Route path="/" element={<CardPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
};

export default App;
