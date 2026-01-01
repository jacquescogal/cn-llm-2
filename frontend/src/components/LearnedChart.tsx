import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { LearnedPoint } from "../api";

interface LearnedChartProps {
  data: LearnedPoint[];
  granularity: string;
  title: string;
  goal?: number;
}

const formatBucket = (value: string, granularity: string) => {
  if (!value) {
    return "";
  }
  if (granularity === "year") {
    return value.slice(0, 4);
  }
  if (granularity === "month") {
    return value.slice(0, 7);
  }
  return value.slice(5);
};

const LearnedChart = ({ data, granularity, title, goal }: LearnedChartProps) => {
  if (!data.length) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        No learned card data yet.
      </div>
    );
  }

  return (
    <div className="h-72 w-full">
      <div className="mb-2 text-sm font-semibold text-slate-700">{title}</div>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 12, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="bucket"
            tickFormatter={(value) => formatBucket(value, granularity)}
            stroke="#94a3b8"
            fontSize={12}
          />
          <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
          <Tooltip
            formatter={(value: number) => [value, "Words learned"]}
            labelFormatter={(label: string) => formatBucket(label, granularity)}
          />
          <Legend />
          {goal && goal > 0 && (
            <ReferenceLine
              y={goal}
              stroke="#94a3b8"
              strokeDasharray="4 4"
              label={{ value: "Goal", position: "insideTopRight", fill: "#64748b" }}
            />
          )}
          <Line
            type="monotone"
            dataKey="count"
            stroke="#2563eb"
            strokeWidth={2}
            dot={{ r: 3 }}
            name="Words learned"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default LearnedChart;
