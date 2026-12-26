import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, BarChart2, ChevronDown, Radar, Search, Sparkles, Activity, Layers, Target } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { MarketScene } from '../components/MarketScene'
import type { MarketQuote, ReportSummary } from '../lib/api'

const samples = [
  { symbol: 'TAIEX', name: '台灣加權', price: 22871.9, change_pct: 1.24 },
  { symbol: 'SPX', name: '標普 500', price: 5712.69, change_pct: .56 },
  { symbol: 'IXIC', name: '那斯達克', price: 17948.32, change_pct: -.32 },
  { symbol: 'SOX', name: '費城半導體', price: 5098.72, change_pct: 1.87 },
]
const names: Record<string,string> = { '2330':'台積電', '2454':'聯發科', '0050':'元大台灣50', NVDA:'NVIDIA', AAPL:'Apple' }
const tools = [
  { to:'/scanner', icon:Radar, title:'市場掃描器', text:'從市場訊號篩選下一檔研究標的。' },
  { to:'/backtest', icon:Layers, title:'策略回測', text:'用歷史走勢檢視策略表現與風險。' },
  { to:'/accuracy', icon:Target, title:'預測準確率', text:'對照過去的分析和後續市場表現。' },
]

function Sparkline({ index }: { index: number }) {
  const points = Array.from({length:46}, (_,i) => {
    const y = 27 + Math.sin(i*.53+index)*5 + Math.sin(i*2.4+index*2)*3 + Math.sin(i*.23+index)*4 - i*.42
    return `${i*3},${index === 2 ? 38-y : y}`
  }).join(' ')
  return <svg viewBox="0 0 135 40" aria-hidden>
    <defs><linearGradient id={'fill'+index} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".28"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <polygon points={'0,40 '+points+' 135,40'} fill={`url(#fill${index})`}/>
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/>
  </svg>
}

interface Props {
  quotes: MarketQuote[]
  reports: ReportSummary[]
  loading: boolean
  demo: boolean
}

export default function MarketDesk({quotes, reports, loading, demo}: Props) {
  const navigate = useNavigate()
  const [market, setMarket] = useState('全部')
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const rows = reports.filter(r => market === '全部' || (r.market === 'US' ? '美股' : '台股') === market)
  const indices = quotes.length ? quotes : demo ? samples : []

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.classList.add('entered')
        else if (entry.boundingClientRect.top > 0) entry.target.classList.remove('entered')
      }
    }, { threshold: .07 })
    const nodes = root.current!.querySelectorAll('[data-enter]')
    nodes.forEach(node => {
      node.classList.add('observed')
      observer.observe(node)
    })
    return () => observer.disconnect()
  }, [loading, market, reports.length])

  return <div className="desk" ref={root}>
    <section className="desk-hero">
      <MarketScene/>
      <div className="desk-intro">
        <div className="kicker"><i/> MARKET INTELLIGENCE</div>
        <h1>市場研究室<span>.</span></h1>
        <p>從台股到美股，探索值得深入研究的機會。</p>
        <form role="search" onSubmit={e => {
          e.preventDefault()
          const sym = query.trim().toUpperCase()
          if (sym) navigate('/analysis?'+new URLSearchParams({symbol:sym,market:/^[A-Z]/.test(sym)?'US':'TW'}))
        }}>
          <Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)}
            aria-label="搜尋股票代號" placeholder="輸入股票代號，例如 2330、NVDA" required maxLength={20}/>
          <button aria-label="開始分析"><ArrowRight size={20}/></button>
        </form>
        <div className="picks">快速分析 {['2330','2454','NVDA','AAPL'].map(sym =>
          <Link key={sym} to={`/analysis/${sym}?market=${isNaN(+sym)?'US':'TW'}`}>{sym}</Link>)}</div>
      </div>
      <button className="scroll-hint" onClick={() => document.getElementById('markets')?.scrollIntoView()}>
        <ChevronDown size={16}/> 探索市場
      </button>
    </section>
    <section id="markets">
      <div className="desk-title"><h2><Activity/>市場概況</h2>{demo && <small>示範資料 · 非即時行情</small>}</div>
      <div className="indices">
        {indices.map((q,i) => <article data-enter key={q.symbol} style={{ transitionDelay:i*65+'ms' }}>
          <div>{q.name || q.symbol} <small>{q.symbol}</small></div>
          <strong>{q.price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong>
          <div className={q.change_pct >= 0 ? 'gain' : 'loss'}>
            {q.change_pct >= 0 ? '▲ +' : '▼ '}{q.change_pct.toFixed(2)}%
            {!quotes.length && <Sparkline index={i}/>}
          </div>
        </article>)}
      </div>
      {!indices.length && <p>{loading ? '載入行情中…' : '暫無指數資料'}</p>}
    </section>
    <section data-enter className="desk-panel">
      <div className="desk-title">
        <h2><Sparkles/>焦點研究</h2>
        <div className="filters">{['全部','台股','美股'].map(m =>
          <button key={m} aria-pressed={market===m} onClick={() => setMarket(m)}>{m}</button>)}</div>
      </div>
      <div className="equity headings"><span>股票代號</span><span>分析觀點</span><span>信心度</span><span>目標區間</span><span>報告日期</span></div>
      {rows.map((r,i) => <Link key={r.id} data-enter className="equity"
        style={{ transitionDelay:i*45+'ms' }} to={`/analysis?symbol=${encodeURIComponent(r.symbol)}&market=${encodeURIComponent(r.market)}`}>
        <span><b>{r.symbol}</b> <small>{names[r.symbol] || r.market}</small></span>
        <span className={r.rating === 'bullish'?'gain':r.rating==='bearish'?'loss':''}>
          {r.rating === 'bullish'?'偏多':r.rating==='bearish'?'偏空':r.rating==='neutral'?'中立':r.rating || '—'}</span>
        <span>{r.confidence_score != null ? <>{r.confidence_score}% <meter min="0" max="100" value={r.confidence_score}/></> : '—'}</span>
        <span>{r.target_price_low != null && r.target_price_high != null ? r.target_price_low+' – '+r.target_price_high : '—'}</span>
        <span>{r.created_at?.slice(0,10)}</span><ArrowUpRight size={17}/>
      </Link>)}
      {!rows.length && <p className="p-6">{loading ? '載入研究中…' : '目前沒有符合的報告'}</p>}
    </section>
    <section data-enter>
      <div className="desk-title"><h2><BarChart2/>研究工具</h2></div>
      <div className="desk-tools">{tools.map(({to, icon: Icon, title, text},i) =>
        <Link data-enter to={to} key={to} style={{transitionDelay:i*80+'ms'}}>
          <Icon/><ArrowUpRight/><h3>{title}</h3><p>{text}</p>
        </Link>)}</div>
    </section>
  </div>
}
