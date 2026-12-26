import { MarketScene } from '../components/MarketScene'
import { lazy, Suspense, useState, useRef, useCallback, useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  Search, Loader2, AlertCircle, FileText,
  Shield, Brain, TrendingUp, Activity, Target,
  ChevronDown, ChevronUp, Sparkles, CheckCircle2, X
} from 'lucide-react'
import { streamAnalysis, AnalysisResponse } from '../lib/api'
import { RatingBadge, DirectionIcon, ConfidenceGauge, Spinner } from '../components/ui'
import { BetaFeedbackCard } from '../components/BetaFeedbackCard'

const ReportBody = lazy(() => import('../components/ReportBody'))
const ANALYSIS_TIMEOUT_MS = 180_000
function getToken(): string | null {
  return localStorage.getItem('dl_token')
}

// ── Collapsible Section ───────────────────────────────────────────────────────

function Section({
  title, icon: Icon, children, defaultOpen = true,
}: {
  title: string
  icon: React.ComponentType<{ size?: number | string }>
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="glass-card overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="section-header w-full cursor-pointer"
        style={{
          background: 'none',
          border: 'none',
          borderBottom: open ? '1px solid var(--bdr-1)' : 'none',
        }}
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <Icon size={12} aria-hidden />
          <span className="label">{title}</span>
        </div>
        {open
          ? <ChevronUp size={12} style={{ color: 'var(--t4)' }} aria-hidden />
          : <ChevronDown size={12} style={{ color: 'var(--t4)' }} aria-hidden />
        }
      </button>
      {open && <div className="p-5">{children}</div>}
    </div>
  )
}

// ── Analysis Progress ─────────────────────────────────────────────────────────

const STEPS = [
  { name: '抓取市場資料與最近事件', icon: Activity },
  { name: '整理技術面、基本面、風險訊號', icon: Brain },
  { name: '壓縮成快速結論', icon: TrendingUp },
  { name: '補上理由與風險提醒', icon: Shield },
  { name: '輸出完整分析報告', icon: Sparkles },
]

function AnalysisProgress({ step, text }: { step: number; text: string }) {
  return (
    <div className="glass-card p-6 space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <Loader2 size={26} className="animate-spin" style={{ color: 'var(--accent-2)' }} aria-label="分析進行中" />
          <div
            className="absolute inset-0 rounded-full"
            style={{ background: 'radial-gradient(circle, var(--accent-glow), transparent 70%)' }}
          />
        </div>
        <div>
          <p className="font-semibold text-sm" style={{ color: 'var(--t1)' }}>正在整理快速結論</p>
          <p className="text-xs" style={{ color: 'var(--t4)' }}>先給方向，再補理由與風險 · 約 20–45 秒</p>
        </div>
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {STEPS.map(({ name, icon: Icon }, i) => {
          const isDone   = i < step
          const isActive = i === step
          return (
            <div key={i} className="flex items-center gap-3">
              <div
                className="w-6 h-6 rounded flex items-center justify-center shrink-0"
                style={{
                  background: isDone
                    ? 'var(--bull-glow)'
                    : isActive
                    ? 'var(--accent-glow)'
                    : 'rgba(148,163,184,0.05)',
                  border: `1px solid ${isDone ? 'var(--bull-bdr)' : isActive ? 'var(--accent-bdr)' : 'var(--bdr-1)'}`,
                }}
              >
                {isDone
                  ? <CheckCircle2 size={11} style={{ color: 'var(--bull)' }} aria-label="完成" />
                  : isActive
                  ? <Loader2 size={11} className="animate-spin" style={{ color: 'var(--accent-2)' }} />
                  : <Icon size={11} style={{ color: 'var(--t4)' }} aria-hidden />
                }
              </div>
              <span
                className="text-xs"
                style={{
                  color: isDone ? 'var(--bull)' : isActive ? 'var(--t1)' : 'var(--t4)',
                  fontWeight: isActive ? 600 : 400,
                }}
              >
                {name}
              </span>
            </div>
          )
        })}
      </div>

      {/* Progress bar */}
      <div className="h-0.5 rounded-full overflow-hidden" style={{ background: 'var(--bdr-1)' }}>
        <div
          className="h-full rounded-full transition-all duration-1000"
          style={{
            width: `${Math.min(100, ((step + 1) / STEPS.length) * 100)}%`,
            background: 'linear-gradient(90deg, var(--accent), var(--sky))',
          }}
          role="progressbar"
          aria-valuenow={step + 1}
          aria-valuemax={STEPS.length}
        />
      </div>

      {/* Live stream preview */}
      {text && (
        <div
          className="report-content p-3.5 rounded-lg text-xs leading-relaxed max-h-36 overflow-y-auto"
          style={{
            background: 'rgba(2,6,23,0.7)',
            border: '1px solid var(--bdr-1)',
          }}
          aria-live="polite"
          aria-label="即時分析輸出"
        >
          <span className="whitespace-pre-wrap">{text.slice(-600)}</span>
          <span className="animate-pulse" style={{ color: 'var(--accent-2)' }}>█</span>
        </div>
      )}
    </div>
  )
}

// ── Quick Symbols ─────────────────────────────────────────────────────────────

const QUICK = [
  { sym: '2330', mkt: 'TW' },
  { sym: 'AAPL', mkt: 'US' },
  { sym: '2454', mkt: 'TW' },
  { sym: 'NVDA', mkt: 'US' },
  { sym: '0050', mkt: 'TW' },
]

// ── Main Analysis Page ────────────────────────────────────────────────────────

export default function Analysis({ classic }: { classic: boolean }) {
  const [searchParams] = useSearchParams()
  const { symbol: pathSymbol } = useParams()
  const [symbol, setSymbol]   = useState('')
  const [market, setMarket]   = useState('TW')
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<AnalysisResponse | null>(null)
  const [error, setError]     = useState<string | null>(null)
  const [streamText, setStreamText] = useState('')
  const [activeStep, setActiveStep] = useState(0)

  const active = useRef<AbortController | null>(null)
  const formRef = useRef<HTMLFormElement | null>(null)
  const resultRef = useRef<HTMLDivElement | null>(null)

  const stop = useCallback(() => {
    active.current?.abort()
    active.current = null
  }, [])

  const startAnalysis = useCallback(async (sym: string, mkt: string) => {
    if (!sym) return
    stop()
    const controller = new AbortController()
    const { signal } = controller
    active.current = controller
    setLoading(true)
    setError(null)
    setResult(null)
    setStreamText('')
    setActiveStep(0)
    window.requestAnimationFrame(() => {
      if (!signal.aborted) formRef.current?.scrollIntoView({ block: 'nearest' })
    })

    let timer: ReturnType<typeof setTimeout> | undefined
    const resetGuard = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (signal.aborted) return
        stop()
        setLoading(false)
        setStreamText('')
        setError('分析逾時（3 分鐘），請稍後重試')
      }, ANALYSIS_TIMEOUT_MS)
    }
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    resetGuard()
    try {
      const result = await streamAnalysis(sym, mkt, signal, chunk => {
        if (signal.aborted) return
        resetGuard()
        setStreamText(prev => prev + chunk)
        setActiveStep(4)
      }, stage => {
        if (signal.aborted) return
        resetGuard()
        const steps: Record<string, number> = { data: 0, grounding: 1, agents: 2, arbitration: 3, report: 4 }
        if (stage in steps) setActiveStep(steps[stage])
      }, getToken() || undefined)
      if (signal.aborted) return
      setResult(result)
      window.requestAnimationFrame(() => {
        if (!signal.aborted) resultRef.current?.scrollIntoView({ block: 'start' })
      })
    } catch (err) {
      if (signal.aborted) return
      setStreamText('')
      setError(err instanceof Error ? err.message : '分析失敗')
    } finally {
      clearTimeout(timer)
      if (!signal.aborted) setLoading(false)
    }
  }, [stop])

  const routeSymbol = (searchParams.get('symbol') || pathSymbol || '').trim().toUpperCase()
  const routeMarket = (searchParams.get('market') || 'TW').toUpperCase()
  useEffect(() => {
    setSymbol(routeSymbol)
    setMarket(routeMarket)
    setLoading(false)
    setResult(null)
    setStreamText('')
    setError(null)
    // StrictMode 的首次測試掛載會在下一個事件迴圈前清理，避免重複送出。
    const timer = setTimeout(() => {
      if (routeSymbol) void startAnalysis(routeSymbol, routeMarket)
    }, 0)
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [routeSymbol, routeMarket, startAnalysis, stop])

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault()
    void startAnalysis(symbol.trim().toUpperCase(), market)
  }, [symbol, market, startAnalysis])

  const handleCancel = useCallback(() => {
    stop()
    setLoading(false)
    setStreamText('')
    setError(null)
  }, [stop])

  const displayReport = result?.final_report || streamText || null

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-5 py-6 space-y-6">

      {/* Header */}
      <section className="analysis-hero-panel">
        <div className="analysis-hero-panel__copy">
          {!classic && <MarketScene/>}
          {!classic ? <div className="kicker"><i/> EQUITY RESEARCH</div> : <div className="hero-badge-row">
            <span className="hero-badge hero-badge--accent">30 秒先看結論</span>
            <span className="hero-badge">先結論後理由</span>
          </div>}
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2.5">
              <Search size={22} style={{ color: 'var(--accent-2)' }} aria-hidden />
              <span className="text-gradient">股票深度分析</span>
            </h1>
            <p className="text-sm mt-2" style={{ color: 'var(--t3)', maxWidth: '56ch' }}>
              選擇市場與代號，查看趨勢、風險和分析依據。
            </p>
          </div>

          <form ref={formRef} onSubmit={handleSubmit} className="glass-card p-4" role="search">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--t4)' }}
                  aria-hidden
                />
                <input
                  type="text"
                  value={symbol}
                  disabled={loading}
                  onChange={e => setSymbol(e.target.value)}
                  placeholder="輸入股票代號，例如 2330 或 AAPL"
                  className="input-field pl-9 font-mono"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-label="股票代號"
                />
              </div>
              <select
                value={market}
                disabled={loading}
                onChange={e => setMarket(e.target.value)}
                className="input-field sm:w-24"
                aria-label="市場選擇"
              >
                <option value="TW">台股</option>
                <option value="TWO">上櫃</option>
                <option value="US">美股</option>
              </select>
              {loading ? (
                <button
                  key="cancel"
                  type="button"
                  onClick={event => { event.preventDefault(); handleCancel() }}
                  className="sm:w-32 flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all cursor-pointer"
                  style={{ background: 'rgba(248,81,73,0.12)', color: 'var(--bear)', border: '1px solid rgba(248,81,73,0.25)' }}
                >
                  <X size={14} aria-hidden /> 取消分析
                </button>
              ) : (
                <button
                  key="submit"
                  type="submit"
                  disabled={!symbol.trim()}
                  className="btn-primary sm:w-32 flex items-center justify-center gap-2"
                >
                  <Sparkles size={14} aria-hidden /> AI 分析
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <span className="text-[11px]" style={{ color: 'var(--t4)' }}>快速：</span>
              {QUICK.map(({ sym, mkt }) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => { handleCancel(); setResult(null); setSymbol(sym); setMarket(mkt) }}
                  className="px-2.5 py-0.5 rounded font-mono text-xs cursor-pointer transition-all"
                  style={{
                    background: 'rgba(148,163,184,0.06)',
                    color: 'var(--t3)',
                    border: '1px solid var(--bdr-1)',
                  }}
                >
                  {sym}
                </button>
              ))}
            </div>
          </form>

          <div className="analysis-quick-grid analysis-quick-grid--compact">
            <div className="analysis-quick-card">
              <div className="analysis-quick-card__icon"><Brain size={16} /></div>
              <h3>先結論</h3>
              <p>先告訴你現在偏多、觀望還是等，幫你快速過濾不值得看的標的。</p>
            </div>
            <div className="analysis-quick-card">
              <div className="analysis-quick-card__icon"><Shield size={16} /></div>
              <h3>再講風險</h3>
              <p>把追高風險、財報前波動與外部市場影響放前面，不讓結論看起來太夢幻。</p>
            </div>
            <div className="analysis-quick-card">
              <div className="analysis-quick-card__icon"><Target size={16} /></div>
              <h3>最後才看細節</h3>
              <p>真的有興趣再往下看完整報告；第一屏不適合就直接換下一檔。</p>
            </div>
          </div>
          {classic && pathSymbol && !loading && !result && !error && !streamText && (
            <div className="soft-status-note">
              目前還沒有 {pathSymbol.toUpperCase()} 的現成報告，已幫你把代號帶進來；直接按 AI 分析就能開始。
            </div>
          )}
        </div>
        <div className="analysis-hero-panel__media">
          <div className="preview-mock-card">
            <div className="preview-mock-card__top">
              <div>
                <div className="preview-mock-card__eyebrow">快速結論範例</div>
                <div className="preview-mock-card__symbol">2330 ・ 偏多，但不追高</div>
              </div>
              <RatingBadge rating="bullish" />
            </div>
            <p className="preview-mock-card__summary">先看結論：趨勢還在，但現在比較適合等拉回再研究，不是看到紅就追。</p>
            <div className="preview-mock-card__meta">
              <span>建議動作：等拉回</span>
              <span>信心度：78%</span>
              <span>風險：美股科技震盪</span>
            </div>
          </div>
        </div>
      </section>
      {/* Progress */}
      {loading && (
        <div className="space-y-3">
          <div className="soft-status-note">分析中，畫面會自動帶你往下看目前進度。</div>
          <AnalysisProgress step={activeStep} text={streamText} />
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          className="glass-card p-4 flex items-center gap-3"
          style={{ borderColor: 'var(--bear-bdr)' }}
          role="alert"
        >
          <AlertCircle size={16} style={{ color: 'var(--bear)' }} aria-hidden />
          <span className="text-sm" style={{ color: 'var(--bear-bright)' }}>{error}</span>
        </div>
      )}

      {/* Result */}
      {(result?.status === 'completed' || displayReport) && (
        <div ref={resultRef} className="scroll-mt-20 space-y-4 animate-slide-up">

          {/* Rating Summary */}
          {(result?.rating || result?.confidence != null || result?.report_id) && <div className="glass-card p-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 flex-wrap">
                {result?.rating && (
                  <>
                    <DirectionIcon rating={result.rating} size={22} />
                    <RatingBadge rating={result.rating} />
                  </>
                )}
                {result?.confidence != null && (
                  <div className="flex items-center gap-3">
                    <ConfidenceGauge value={result.confidence} size={52} />
                    <div>
                      <p className="label mb-0.5">AI 信心度</p>
                      <p className="font-mono font-bold text-lg" style={{ color: 'var(--t1)' }}>
                        {Math.round(result.confidence * 100)}%
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {result?.report_id && (
                <span
                  className="font-mono text-xs px-2 py-1 rounded"
                  style={{
                    background: 'rgba(148,163,184,0.06)',
                    color: 'var(--t4)',
                    border: '1px solid var(--bdr-1)',
                  }}
                >
                  Report #{result.report_id.slice(0, 8)}
                </span>
              )}
            </div>
          </div>}

          {/* Full Report */}
          {displayReport && (
            <Section title="完整分析報告" icon={FileText}>
              <Suspense fallback={<p className="whitespace-pre-wrap">{displayReport}</p>}>
                <ReportBody displayReport={displayReport}/>
              </Suspense>
            </Section>
          )}
        </div>
      )}

      {/* Empty state */}
      {!loading && !result && !error && !streamText && (
        <div className="glass-card py-20 text-center animate-fade-in">
          <div className="animate-float mb-6">
            <div
              className="w-14 h-14 rounded-xl mx-auto flex items-center justify-center"
              style={{
                background: 'linear-gradient(135deg, var(--accent-glow), var(--sky-glow))',
                border: '1px solid var(--bdr-2)',
              }}
            >
              <Search size={24} style={{ color: 'var(--accent-2)' }} aria-hidden />
            </div>
          </div>
          <p className="font-medium text-sm" style={{ color: 'var(--t2)' }}>
            輸入股票代號，啟動 AI 深度分析
          </p>
          <p className="text-xs mt-1.5" style={{ color: 'var(--t4)' }}>
            支援台股（上市／上櫃）及美股 · 分析約需 30–60 秒
          </p>
          <div className="flex items-center justify-center gap-2 mt-5 flex-wrap">
            {QUICK.map(({ sym, mkt }) => (
              <button
                key={sym}
                onClick={() => { handleCancel(); setResult(null); setSymbol(sym); setMarket(mkt) }}
                className="btn-ghost font-mono text-xs"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      )}

      <BetaFeedbackCard
        page="analysis"
        compact
        title="分析頁哪裡最需要修？"
        subtitle="像是：重點不夠前面、字太多、等待過程太久、結果不夠白話，都可以直接講。"
      />
    </div>
  )
}
