import { useEffect, useState } from 'react'
import { getMarketIndices, getLatestReports, getTopBullish, type MarketQuote, type ReportSummary } from '../lib/api'
import { DEMO_BULLISH, DEMO_LATEST } from '../lib/sampleReports'
import MarketDesk from './MarketDesk'

function mergeReports(rows: ReportSummary[]) {
  const latest = new Map<string, ReportSummary>()
  for (const row of rows) {
    const key = row.market + '/' + row.symbol
    const previous = latest.get(key)
    if (previous && previous.created_at >= row.created_at) continue
    latest.set(key, { ...row, confidence_score: row.confidence_score != null && row.confidence_score <= 1
      ? Math.round(row.confidence_score * 100) : row.confidence_score })
  }
  return [...latest.values()]
}

export default function MarketHome() {
  const [quotes, setQuotes] = useState<MarketQuote[]>([])
  const [reports, setReports] = useState<ReportSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [demo, setDemo] = useState(false)
  useEffect(() => {
    let current = true
    const start = setTimeout(async () => {
      const [indices, top, recent] = await Promise.allSettled([
        getMarketIndices(), getTopBullish(undefined, 4), getLatestReports(undefined, 5),
      ])
      if (!current) return
      if (indices.status === 'fulfilled') {
        const { tw = [], us = [] } = indices.value
        setQuotes([...tw.slice(0, 1), ...us, ...tw.slice(1)].slice(0, 4))
      }
      const offline = [indices, top, recent].every(r => r.status === 'rejected')
      setDemo(offline)
      setReports(mergeReports(offline ? [...DEMO_BULLISH, ...DEMO_LATEST] : [
        ...(top.status === 'fulfilled' ? top.value.items || [] : []),
        ...(recent.status === 'fulfilled' ? recent.value.reports || [] : []),
      ]))
      setLoading(false)
    }, 0)
    return () => { current = false; clearTimeout(start) }
  }, [])
  return <MarketDesk quotes={quotes} reports={reports} loading={loading} demo={demo}/>
}
