import {
  Cell,
  Label,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip
} from "recharts";
import { WordDistribution } from "../api";

interface WordDistributionPieProps {
  distribution: WordDistribution;
}

const COLORS = ["#94a3b8", "#fbbf24", "#38bdf8", "#22c55e"];

const CustomTooltip = ({
  active,
  payload
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; payload?: any }>;
}) => {
  if (!active || !payload || !payload.length) {
    return null;
  }
  const entry = payload[0];
  const percent = entry.payload?.percent ?? 0;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg">
      <div className="text-[11px] uppercase tracking-wide text-slate-400">
        {entry.name}
      </div>
      <div className="mt-1 text-sm font-semibold text-slate-900">
        {entry.value} words
      </div>
      <div className="text-[11px] text-slate-500">{percent}% of total</div>
    </div>
  );
};

const WordDistributionPie = ({ distribution }: WordDistributionPieProps) => {
  const data = [
    { name: "Not learned", value: distribution.not_learned },
    { name: "New", value: distribution.new },
    { name: "Learning", value: distribution.learning },
    { name: "Mastered", value: distribution.mastered }
  ];
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const chartData = data.map((item, index) => ({
    ...item,
    color: COLORS[index % COLORS.length],
    percent: total ? Math.round((item.value / total) * 100) : 0
  }));

  if (!total) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        No word distribution data yet.
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="name"
            innerRadius={62}
            outerRadius={105}
            paddingAngle={3}
            stroke="#ffffff"
            strokeWidth={2}
          >
            {chartData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
            <Label
              content={({ viewBox }) => {
                if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) {
                  return null;
                }
                const { cx, cy } = viewBox as { cx: number; cy: number };
                return (
                  <>
                    <text
                      x={cx}
                      y={cy - 6}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#0f172a"
                      fontSize="20"
                      fontWeight="600"
                    >
                      {total}
                    </text>
                    <text
                      x={cx}
                      y={cy + 14}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#64748b"
                      fontSize="11"
                    >
                      total words
                    </text>
                  </>
                );
              }}
            />
          </Pie>
          <Tooltip content={<CustomTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      </div>
      <div className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
        {chartData.map((entry) => (
          <div key={entry.name} className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            <span className="font-semibold text-slate-800">{entry.name}</span>
            <span className="ml-auto text-xs text-slate-500">
              {entry.value} · {entry.percent}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default WordDistributionPie;
