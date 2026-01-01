import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { ChartPoint } from "../api";

interface MasteryChartProps {
  data: ChartPoint[];
  granularity: string;
  title: string;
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

const MasteryChart = ({ data, granularity, title }: MasteryChartProps) => {
  if (!data.length) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        No snapshot data yet.
      </div>
    );
  }

  return (
    <div className="h-72 w-full">
      <div className="mb-2 text-sm font-semibold text-slate-700">{title}</div>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, left: -10, bottom: 0 }}>
          <defs>
            <linearGradient id="newFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#94a3b8" stopOpacity={0.1} />
            </linearGradient>
            <linearGradient id="learningFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.1} />
            </linearGradient>
            <linearGradient id="masteredFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#22c55e" stopOpacity={0.1} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="bucket"
            tickFormatter={(value) => formatBucket(value, granularity)}
            stroke="#94a3b8"
            fontSize={12}
          />
          <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
          <Tooltip
            formatter={(value: number, name: string) => [value, name]}
            labelFormatter={(label: string) => formatBucket(label, granularity)}
          />
          <Legend />
          <Area
            type="monotone"
            dataKey="new"
            stackId="1"
            stroke="#64748b"
            fill="url(#newFill)"
            name="New"
          />
          <Area
            type="monotone"
            dataKey="learning"
            stackId="1"
            stroke="#0ea5e9"
            fill="url(#learningFill)"
            name="Learning"
          />
          <Area
            type="monotone"
            dataKey="mastered"
            stackId="1"
            stroke="#16a34a"
            fill="url(#masteredFill)"
            name="Mastered"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default MasteryChart;
