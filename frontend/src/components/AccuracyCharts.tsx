import { BarChart2, TrendingUp } from 'lucide-react'
import { EmptyState, SectionHeader } from './ui'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Cell
} from 'recharts'

// ── Custom Tooltip ────────────────────────────────────────────────────────────

const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div
      className="px-3 py-2 rounded-lg text-xs font-mono"
      style={{
        background: 'var(--bg-3)',
        border: '1px solid var(--bdr-2)',
        color: 'var(--t2)',
      }}
    >
      <p style={{ color: 'var(--t4)', marginBottom: 2 }}>{label}</p>
      <p style={{ color: 'var(--accent-2)' }}>
        準確率: <strong>{Number(payload[0].value).toFixed(1)}%</strong>
      </p>
    </div>
  )
}

interface ChartProps {
  trendData: { week: string; accuracy: number }[]
  symbolData: { name: string; accuracy: number }[]
}

export default function AccuracyCharts({ trendData, symbolData }: ChartProps) {
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 stagger-children">

      {/* Weekly Trend */}
      <div className="glass-card overflow-hidden">
        <SectionHeader title="每週準確率趨勢" />
        <div className="p-5">
          {trendData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={trendData} margin={{ top: 8, right: 0, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="accGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor="var(--accent-2)" stopOpacity={0.3} />
                    <stop offset="90%"  stopColor="var(--accent-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.06)" />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 10, fill: 'var(--t4)', fontFamily: 'Fira Code' }}
                  axisLine={false} tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: 'var(--t4)', fontFamily: 'Fira Code' }}
                  axisLine={false} tickLine={false}
                  tickFormatter={v => `${v}%`}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area isAnimationActive={motion}
                  type="monotone" dataKey="accuracy"
                  stroke="var(--accent-2)" fill="url(#accGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={TrendingUp}
              title="首批趨勢資料累積中"
              subtitle="目前已有預測進入等待驗證階段。第一批結果出來後，這裡會從空白狀態變成可追蹤的趨勢圖。"
            />
          )}
        </div>
      </div>

      {/* Symbol Bar Chart */}
      <div className="glass-card overflow-hidden">
        <SectionHeader title="個股準確率排行" />
        <div className="p-5">
          {symbolData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={symbolData}
                layout="vertical"
                margin={{ top: 0, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.06)" horizontal={false} />
                <XAxis
                  type="number" domain={[0, 100]}
                  tick={{ fontSize: 10, fill: 'var(--t4)', fontFamily: 'Fira Code' }}
                  axisLine={false} tickLine={false}
                  tickFormatter={v => `${v}%`}
                />
                <YAxis
                  type="category" dataKey="name" width={52}
                  tick={{ fontSize: 11, fill: 'var(--t3)', fontFamily: 'Fira Code' }}
                  axisLine={false} tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Bar isAnimationActive={motion} dataKey="accuracy" radius={[0, 5, 5, 0]} barSize={14}>
                  {symbolData.map((entry, i) => (
                    <Cell
                      key={i}
                      fill={
                        entry.accuracy >= 70 ? 'var(--bull)'
                        : entry.accuracy >= 50 ? 'var(--warn)'
                        : 'var(--bear)'
                      }
                      fillOpacity={0.75}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState
              icon={BarChart2}
              title="尚無個股資料"
              subtitle="需要至少 3 筆預測的個股"
            />
          )}
        </div>
      </div>
    </div>
  )
}
