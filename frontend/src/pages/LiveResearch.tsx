import { useEffect, useState } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import type { MarketQuote } from '../lib/api'

const api = '/api/preview/gemini'
const initial = '請解讀最近幾個交易日的價格變化，列出值得注意的風險。'

async function request(path: string, signal: AbortSignal, body?: object) {
  const res = await fetch(api + path, {
    signal, cache: 'no-store',
    ...(body && {method: 'POST', headers: {'Content-Type':'application/json', 'X-Preview':'gemini'}, body:JSON.stringify(body)}),
  })
  const data = await res.json()
  if (!res.ok || data.error) throw new Error(data.error || (typeof data.detail === 'string' ? data.detail : '請確認市場及代號。'))
  return data
}

export default function LiveResearch() {
  const [params] = useSearchParams()
  const location = useLocation()
  const symbol = useParams().symbol || params.get('symbol') || '2330'
  const market = params.get('market') || (/^[a-z]/i.test(symbol) ? 'US' : 'TW')
  return <Research key={location.key} symbol={symbol} market={market}/>
}

function Research({symbol, market}: {symbol:string, market:string}) {
  const [code,setCode] = useState(symbol)
  const [region,setRegion] = useState(market)
  const [quote,setQuote] = useState<MarketQuote>()
  const [question,setQuestion] = useState(initial)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [result,setResult] = useState<{answer:string,model:string,tokens?:number}>()
  const [lookup,setLookup] = useState({symbol,market})
  const [job,setJob] = useState<{ticker:string,question:string}>()

  useEffect(() => {
    const controller = new AbortController()
    const ticker = lookup.symbol.trim().toUpperCase() + (lookup.market === 'US' ? '' : '.' + lookup.market)
    setQuote(undefined)
    setError('')
    setResult(undefined)
    const timer = setTimeout(() => {
      request('/quote', controller.signal, {ticker})
        .then(setQuote).catch(e => { if (!controller.signal.aborted) setError(e.message) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [lookup])

  useEffect(() => {
    if (!job) return
    const controller = new AbortController()
    const {signal} = controller
    async function generate() {
      try {
        const {id} = await request('',signal,job)
        while (!signal.aborted) {
          await new Promise(resolve => setTimeout(resolve,1500))
          const response = await request('/'+id,signal)
          if (!response.pending) { setResult(response); break }
        }
      } catch (e) {
        if (!signal.aborted) setError(e instanceof Error ? e.message : '連線失敗')
      } finally {
        if (!signal.aborted) setBusy(false)
      }
    }
    void generate()
    return () => controller.abort()
  }, [job])

  return <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
    <div className="kicker"><i/> EQUITY RESEARCH</div>
    <h1 className="text-3xl font-bold">個股行情與 Gemini 解讀</h1>
    <form className="glass-card p-4 flex flex-wrap gap-3" onSubmit={e => {
      e.preventDefault()
      setLookup({symbol:code,market:region})
    }}>
      <select aria-label="市場" className="rounded-lg bg-slate-900 p-2" value={region} disabled={busy} onChange={e => setRegion(e.target.value)}>
        <option value="TW">台股上市</option><option value="TWO">台股上櫃</option><option value="US">美股</option>
      </select>
      <input aria-label="股票代號" className="rounded-lg bg-slate-900 p-2 min-w-0 w-24 flex-1" value={code} required maxLength={10} disabled={busy} onChange={e=>setCode(e.target.value.toUpperCase())}/>
      <button className="btn-primary" disabled={busy}>查詢行情</button>
    </form>
    {quote ? <section className="glass-card p-5 space-y-4">
      <h2 className="text-lg font-bold">{quote.symbol} · {quote.as_of}</h2>
      <div className="flex gap-4 items-baseline flex-wrap">
        <strong className="text-3xl">{quote.price.toLocaleString('zh-TW')} {quote.symbol.includes('.') ? 'TWD' : 'USD'}</strong>
        <span className={quote.change_pct >= 0 ? 'gain':'loss'}>{quote.change_pct > 0 ? '+':''}{quote.change_pct}%</span>
        <span>前收 {quote.prev_close}</span>
      </div>
      <p>近 {quote.closes?.length} 個交易日 · 由舊至新</p>
      <div className="font-mono">{quote.closes?.join(' → ')}</div>
      <p className="text-sm text-slate-400">Yahoo Finance 日線，報價可能延遲，盤中數值仍會變動。</p>
      <label className="block" htmlFor="question">想問 Gemini 什麼？</label>
      <textarea id="question" className="w-full rounded-lg bg-slate-900 p-3" rows={3} maxLength={300} disabled={busy} value={question} onChange={e=>setQuestion(e.target.value)}/>
      <p className="text-sm text-slate-400">送出時會將 {quote.symbol} 的報價與問題傳給 Google，使用 Gemini API 額度。請勿輸入個資。服務忙碌時最多重試一次。預覽站每 24 小時最多 10 次請求，含重試。</p>
      <button className="btn-primary" disabled={busy || !question.trim() || code !== lookup.symbol || region !== lookup.market} onClick={()=>{
        setBusy(true); setResult(undefined); setError(''); setJob({ticker:quote.symbol,question})
      }}><Sparkles size={16}/>{busy ? 'Gemini 解讀中…' : '用 Gemini 解讀'}</button>
      {(code !== lookup.symbol || region !== lookup.market) && <p>請先查詢新代號。</p>}
    </section> : !error && <p role="status">讀取 Yahoo Finance 行情中…</p>}
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    {result && <section aria-label="Gemini 回覆" className="glass-card p-5 space-y-4">
      <h2 className="text-lg font-bold">{result.model} · {quote?.symbol}</h2>
      <p className="whitespace-pre-wrap leading-7">{result.answer}</p>
      <small>{result.tokens ? result.tokens+' tokens · ' : ''}AI 生成內容可能有誤，不構成投資建議。</small>
    </section>}
  </div>
}
