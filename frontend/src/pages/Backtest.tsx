import { ClassicOnly } from '../components/Workspace'
import { useState, useEffect, useRef } from 'react'
import { BarChart2, Filter, Search } from 'lucide-react'
import {
  getAccuracyStats, getWeeklyTrend, getAccuracyHistory, getPredictions,
} from '../lib/api'
import type {
  AccuracyStats, WeeklyTrend as WeeklyTrendType, AccuracyRecord, PredictionRecord,
} from '../lib/api'
import { Spinner } from '../components/ui'

import { WeeklyChart, AccuracyTable, PendingPredictions, HistoryTable } from '../components/BacktestPanels'

export default function Backtest() {
  const [stats, setStats]               = useState<AccuracyStats | null>(null)
  const [trend, setTrend]               = useState<WeeklyTrendType | null>(null)
  const [predictions, setPredictions]   = useState<PredictionRecord[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [records, setRecords]           = useState<AccuracyRecord[]>([])
  const [loading, setLoading]           = useState(true)
  const [histLoading, setHistLoading]   = useState(false)
  const [market, setMarket]             = useState<string>('')
  const [symbol, setSymbol]             = useState('')
  const [histMkt, setHistMkt]           = useState('TW')
  const [activeTab, setActiveTab]       = useState<'overview' | 'search'>('overview')

  const searchId = useRef(0)
  useEffect(() => {
    searchId.current++
    setHistLoading(false)
    let current = true
    setLoading(true)
    async function load() {
      try {
        const [s, t, p] = await Promise.allSettled([
          getAccuracyStats(market || undefined),
          getWeeklyTrend(12),
          getPredictions({ market: market || undefined, status: 'all', limit: 100 }),
        ])
        if (!current) return
        setStats(s.status === 'fulfilled' ? s.value : null)
        setTrend(t.status === 'fulfilled' ? t.value : null)
        setPredictions(p.status === 'fulfilled' ? p.value.predictions || [] : [])
        setPendingCount(p.status === 'fulfilled' ? p.value.pending_count || 0 : 0)
      } catch {
        // silent
      } finally {
        if (current) setLoading(false)
      }
    }
    load()
    return () => { current = false }
  }, [market])

  const searchHistory = async () => {
    if (!symbol.trim()) return
    const id = ++searchId.current
    setHistLoading(true)
    try {
      const [hist, preds] = await Promise.allSettled([
        getAccuracyHistory(symbol.trim().toUpperCase(), histMkt, 50),
        getPredictions({ symbol: symbol.trim().toUpperCase(), market: histMkt, status: 'all', limit: 50 }),
      ])
      if (id !== searchId.current) return
      setRecords(hist.status === 'fulfilled' ? hist.value.records || [] : [])
      setPredictions(preds.status === 'fulfilled' ? preds.value.predictions || [] : [])
      setActiveTab('search')
    } catch {
      setRecords([])
    } finally {
      if (id === searchId.current) setHistLoading(false)
    }
  }

  const totalPredictions = (stats?.total_predictions ?? 0) + pendingCount
  const statsBySymbol = stats?.by_symbol ?? []
  const trendWeeks = trend?.weeks ?? []
  const trendPcts = trend?.accuracy_pcts ?? []
  const pendingPreds = predictions.filter(p => !p.is_verified)
  const primaryPendingPreds = pendingPreds.slice(0, 40)
  const earliestVerifyDate = pendingPreds
    .map((item) => item.verify_date)
    .filter(Boolean)
    .sort()[0]

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-5 py-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <ClassicOnly><div>
          <h1 className="text-xl font-bold flex items-center gap-2.5">
            <BarChart2 size={20} style={{ color: 'var(--accent-2)' }} />
            <span className="text-gradient">回測系統</span>
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--t4)' }}>
            AI 預測追蹤 · 100% 透明公開 · 無需登入
          </p>
        </div></ClassicOnly>
        <div className="flex items-center gap-2">
          <Filter size={12} style={{ color: 'var(--t4)' }} />
          {['全部', 'TW', 'US'].map(m => (
            <button
              key={m}
              onClick={() => { setMarket(m === '全部' ? '' : m); setActiveTab('overview') }}
              className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-all"
              style={{
                background: (m === '全部' ? '' : m) === market
                  ? 'var(--accent-glow)' : 'rgba(148,163,184,0.06)',
                color: (m === '全部' ? '' : m) === market
                  ? 'var(--accent-2)' : 'var(--t3)',
                border: `1px solid ${(m === '全部' ? '' : m) === market ? 'var(--accent-bdr)' : 'var(--bdr-1)'}`,
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Spinner size={24} />
        </div>
      ) : (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                label: '整體準確率',
                value: stats?.total_predictions
                  ? `${stats.overall_accuracy_pct}%`
                  : '待驗證',
                color: (stats?.overall_accuracy_pct ?? 0) >= 55 ? 'var(--bull)' : 'var(--accent-2)',
              },
              {
                label: '已驗證預測',
                value: (stats?.total_predictions ?? 0) > 0 ? stats?.total_predictions ?? 0 : '累積中',
                color: 'var(--accent-2)',
              },
              {
                label: '待驗證預測',
                value: pendingCount > 0 ? pendingCount : '累積中',
                color: 'var(--warn)',
              },
              {
                label: '追蹤股數',
                value: statsBySymbol.length > 0 ? statsBySymbol.length : '累積中',
                color: 'var(--gold)',
              },
            ].map((s, i) => (
              <div key={i} className="stat-card flex flex-col gap-2">
                <span className="label">{s.label}</span>
                <span className="font-mono text-xl font-bold" style={{ color: s.color }}>
                  {s.value}
                </span>
              </div>
            ))}
          </div>

          {/* Weekly Chart */}
          {trendWeeks.length > 0 ? (
            <WeeklyChart weeks={trendWeeks} pcts={trendPcts} />
          ) : (
            <div className="glass-card p-5 space-y-3">
              <div className="label">回測進度說明</div>
              <p className="text-sm" style={{ color: 'var(--t3)' }}>
                目前有 {pendingCount} 筆預測正在等市場驗證。最快預計會在 {earliestVerifyDate || '下一個驗證日'} 開始轉成可看的準確率，不是 AI 沒算，而是市場時間還沒走完。
              </p>
            </div>
          )}

          {/* By Symbol Table (verified) */}
          {statsBySymbol.length > 0 && (
            <AccuracyTable data={statsBySymbol} />
          )}

          {/* Pending Predictions */}
          {activeTab === 'overview' && primaryPendingPreds.length > 0 && (
            <PendingPredictions predictions={primaryPendingPreds} />
          )}

          {activeTab === 'overview' && pendingPreds.length > primaryPendingPreds.length && (
            <div className="soft-status-note">
              目前待驗證預測共 {pendingPreds.length} 筆，畫面先顯示最新 {primaryPendingPreds.length} 筆，避免單頁過長；剩餘資料會在驗證完成後回流到歷史記錄。
            </div>
          )}

          {/* Empty state when nothing at all */}
          {activeTab === 'overview' && !statsBySymbol.length && pendingPreds.length === 0 && (
            <div className="glass-card p-10 text-center animate-fade-in">
              <div className="flex flex-col items-center gap-3">
                <div className="relative">
                  <BarChart2 size={40} style={{ color: 'var(--t4)', opacity: 0.3 }} />
                  <div
                    className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full animate-pulse"
                    style={{ background: 'var(--accent-2)' }}
                  />
                </div>
                <p className="text-sm font-medium" style={{ color: 'var(--t3)' }}>
                  回測資料累積中
                </p>
                <p className="text-xs max-w-sm" style={{ color: 'var(--t4)' }}>
                  系統每次產生分析報告時會自動建立預測紀錄。
                  當預測到期後，回測引擎會自動驗證結果。
                  請先使用「深度分析」功能分析幾檔股票。
                </p>
                <a
                  href="/analysis"
                  className="btn-primary text-xs no-underline mt-2"
                  role="button"
                >
                  前往分析
                </a>
              </div>
            </div>
          )}

          {/* Search Section */}
          <div className="glass-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Search size={12} style={{ color: 'var(--accent-2)' }} />
              <span className="label">查詢特定股票預測記錄</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={symbol}
                onChange={e => setSymbol(e.target.value)}
                placeholder="輸入股票代號，例如 2330"
                className="input-field flex-1 font-mono"
                onKeyDown={e => e.key === 'Enter' && searchHistory()}
              />
              <select
                value={histMkt}
                onChange={e => setHistMkt(e.target.value)}
                className="input-field sm:w-24"
              >
                <option value="TW">台股</option>
                <option value="US">美股</option>
              </select>
              <button
                onClick={searchHistory}
                disabled={histLoading || !symbol.trim()}
                className="btn-primary sm:w-24 flex items-center justify-center gap-1.5"
              >
                {histLoading ? <Spinner size={12} /> : <Search size={12} />}
                <span>查詢</span>
              </button>
            </div>
          </div>

          {/* Search Results */}
          {activeTab === 'search' && (
            <>
              {histLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Spinner size={20} />
                </div>
              ) : (
                <>
                  {/* Show pending predictions for searched symbol */}
                  {predictions.filter(p => !p.is_verified).length > 0 && (
                    <PendingPredictions predictions={predictions.filter(p => !p.is_verified)} />
                  )}
                  {/* Show verified history */}
                  {records.length > 0 && <HistoryTable records={records} />}
                  {/* Nothing found */}
                  {records.length === 0 && predictions.filter(p => !p.is_verified).length === 0 && (
                    <div className="glass-card py-12 text-center">
                      <p className="text-sm" style={{ color: 'var(--t3)' }}>
                        未找到 <span className="font-mono font-bold">{symbol.toUpperCase()}</span> 的預測記錄
                      </p>
                      <p className="text-xs mt-1" style={{ color: 'var(--t4)' }}>
                        請先到「深度分析」頁面分析此股票，系統會自動產生預測
                      </p>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
