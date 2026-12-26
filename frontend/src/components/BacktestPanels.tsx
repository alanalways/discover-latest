import { useState } from 'react'
import { Target, CheckCircle2, XCircle, TrendingUp, TrendingDown, Calendar, Clock, AlertCircle } from 'lucide-react'
import type { AccuracyStats, AccuracyRecord, PredictionRecord } from '../lib/api'
import { ChangePct } from './ui'

// ── Weekly Bar Chart (pure CSS) ────────────────────────

export function WeeklyChart({ weeks, pcts }: { weeks: string[]; pcts: number[] }) {
  const [selected, select] = useState<string>()
  const active = selected && weeks.includes(selected) ? selected : weeks[weeks.length - 1]
  if (!weeks.length) return null
  const max = Math.max(...pcts, 60)

  return (
    <div className="glass-card p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Calendar size={12} style={{ color: 'var(--accent-2)' }} />
        <span className="label">週準確率趨勢</span>
        <output className="ml-auto text-xs text-right font-mono">{active} · {pcts[weeks.indexOf(active)]}%</output>
      </div>
      <div className="flex items-end gap-1 h-40 overflow-x-auto">
        {weeks.map((w, i) => {
          const h = (pcts[i] / max) * 100
          const color = pcts[i] >= 60 ? 'var(--bull)' : pcts[i] >= 45 ? 'var(--warn)' : 'var(--bear)'
          return (
            <button key={w} type="button" onClick={() => select(w)} aria-pressed={active === w}
              aria-label={`${w} 準確率 ${pcts[i]}%`} className="week-bar flex-1 min-w-9 h-full flex flex-col justify-end items-center gap-1" title={`${w}: ${pcts[i]}%`}>
              <span className="text-[9px] font-mono" style={{ color }}>{pcts[i]}%</span>
              <span
                className="w-full rounded-t transition-all"
                style={{
                  height: `${h * 0.72}%`,
                  background: `linear-gradient(to top, transparent -20%, ${color})`,
                  minHeight: 4,
                }}
              />
              <span className="text-[8px] font-mono" style={{ color: 'var(--t4)' }}>
                {w.slice(5)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Symbol Accuracy Table ──────────────────────────────

export function AccuracyTable({ data }: { data: AccuracyStats['by_symbol'] }) {
  if (!data.length) return null
  return (
    <div className="glass-card overflow-hidden">
      <div className="section-header" style={{ borderBottom: '1px solid var(--bdr-1)' }}>
        <div className="flex items-center gap-2">
          <Target size={12} style={{ color: 'var(--gold)' }} />
          <span className="label">各股準確率</span>
        </div>
        <span className="text-[11px] font-mono" style={{ color: 'var(--t4)' }}>
          {data.length} 檔追蹤中
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bdr-1)' }}>
              {['代號', '市場', '週期', '預測數', '正確', '準確率', '追蹤起始'].map(h => (
                <th key={h} className="px-4 py-2.5 text-left font-medium" style={{ color: 'var(--t4)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => {
              const accColor = row.accuracy_pct >= 60 ? 'var(--bull)' : row.accuracy_pct >= 45 ? 'var(--warn)' : 'var(--bear)'
              return (
                <tr
                  key={i}
                  className="transition-colors"
                  style={{ borderBottom: '1px solid var(--bdr-1)' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(148,163,184,0.04)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <td className="px-4 py-2.5 font-mono font-semibold" style={{ color: 'var(--t1)' }}>
                    {row.symbol}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: 'rgba(148,163,184,0.06)', color: 'var(--t3)' }}
                    >
                      {row.market}
                    </span>
                  </td>
                  <td className="px-4 py-2.5" style={{ color: 'var(--t3)' }}>{row.timeframe}</td>
                  <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--t2)' }}>{row.total_predictions}</td>
                  <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--bull)' }}>{row.correct_count}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-mono font-bold" style={{ color: accColor }}>
                      {row.accuracy_pct}%
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--t4)' }}>
                    {row.tracking_since}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Pending Predictions Table ──────────────────────────

export function PendingPredictions({ predictions }: { predictions: PredictionRecord[] }) {
  if (!predictions.length) return null

  return (
    <div className="glass-card overflow-hidden">
      <div className="section-header" style={{ borderBottom: '1px solid var(--bdr-1)' }}>
        <div className="flex items-center gap-2">
          <Clock size={12} style={{ color: 'var(--warn)' }} />
          <span className="label">待驗證預測</span>
        </div>
        <span
          className="text-[10px] font-mono px-1.5 py-0.5 rounded-full"
          style={{ background: 'var(--warn-glow)', color: 'var(--warn)' }}
        >
          {predictions.length} 筆
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bdr-1)' }}>
              {['代號', '市場', '預測方向', '目標價區間', '週期', '預測日', '驗證日', '狀態'].map(h => (
                <th key={h} className="px-3 py-2.5 text-left font-medium" style={{ color: 'var(--t4)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {predictions.map((p) => {
              const isBull = p.predicted_direction?.includes('bull') || p.predicted_direction?.includes('buy')
              const verifyDate = new Date(p.verify_date)
              const now = new Date()
              const daysLeft = Math.ceil((verifyDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))

              return (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--bdr-1)' }}>
                  <td className="px-3 py-2.5 font-mono font-semibold" style={{ color: 'var(--t1)' }}>
                    {p.symbol}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: 'rgba(148,163,184,0.06)', color: 'var(--t3)' }}
                    >
                      {p.market}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1">
                      {isBull
                        ? <TrendingUp size={11} style={{ color: 'var(--bull)' }} />
                        : <TrendingDown size={11} style={{ color: 'var(--bear)' }} />
                      }
                      <span style={{ color: isBull ? 'var(--bull)' : 'var(--bear)' }}>
                        {p.predicted_direction}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono" style={{ color: 'var(--t2)' }}>
                    {p.predicted_target_low && p.predicted_target_high
                      ? `${+p.predicted_target_low.toFixed(3)}–${+p.predicted_target_high.toFixed(3)}`
                      : '—'
                    }
                  </td>
                  <td className="px-3 py-2.5" style={{ color: 'var(--t3)' }}>{p.timeframe}</td>
                  <td className="px-3 py-2.5 font-mono" style={{ color: 'var(--t3)' }}>
                    {p.prediction_date}
                  </td>
                  <td className="px-3 py-2.5 font-mono" style={{ color: 'var(--t3)' }}>
                    {p.verify_date}
                  </td>
                  <td className="px-3 py-2.5">
                    {p.is_verified ? (
                      <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--bull)' }}>
                        <CheckCircle2 size={11} /> 已驗證
                      </span>
                    ) : daysLeft > 0 ? (
                      <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--warn)' }}>
                        <Clock size={11} /> {daysLeft} 天後驗證
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--accent-2)' }}>
                        <AlertCircle size={11} /> 待回測
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── History Records ────────────────────────────────────

export function HistoryTable({ records }: { records: AccuracyRecord[] }) {
  return (
    <div className="glass-card overflow-hidden">
      <div className="section-header" style={{ borderBottom: '1px solid var(--bdr-1)' }}>
        <div className="flex items-center gap-2">
          <Target size={12} style={{ color: 'var(--accent-2)' }} />
          <span className="label">歷史驗證記錄</span>
        </div>
        <span className="text-[11px] font-mono" style={{ color: 'var(--t4)' }}>
          {records.length} 筆
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bdr-1)' }}>
              {['預測日', '驗證日', '預測方向', '實際方向', '漲跌幅', '正確', '評分'].map(h => (
                <th key={h} className="px-3 py-2.5 text-left font-medium" style={{ color: 'var(--t4)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr
                key={r.prediction_id}
                style={{ borderBottom: '1px solid var(--bdr-1)' }}
              >
                <td className="px-3 py-2 font-mono" style={{ color: 'var(--t3)' }}>{r.prediction_date}</td>
                <td className="px-3 py-2 font-mono" style={{ color: 'var(--t3)' }}>{r.verify_date}</td>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-1">
                    {r.predicted_direction?.includes('bull') || r.predicted_direction?.includes('buy')
                      ? <TrendingUp size={11} style={{ color: 'var(--bull)' }} />
                      : <TrendingDown size={11} style={{ color: 'var(--bear)' }} />
                    }
                    <span style={{ color: 'var(--t2)' }}>{r.predicted_direction}</span>
                  </span>
                </td>
                <td className="px-3 py-2" style={{ color: 'var(--t2)' }}>
                  {r.actual_direction || '—'}
                </td>
                <td className="px-3 py-2">
                  <ChangePct value={r.actual_change_pct} />
                </td>
                <td className="px-3 py-2">
                  {r.direction_correct === true && <CheckCircle2 size={14} style={{ color: 'var(--bull)' }} />}
                  {r.direction_correct === false && <XCircle size={14} style={{ color: 'var(--bear)' }} />}
                  {r.direction_correct == null && <span style={{ color: 'var(--t4)' }}>—</span>}
                </td>
                <td className="px-3 py-2 font-mono font-semibold" style={{ color: 'var(--t1)' }}>
                  {r.score != null ? r.score.toFixed(2) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────
