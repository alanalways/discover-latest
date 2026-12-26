import { useEffect, useState } from 'react'
import { getMarketIndices, getLatestReports, getTopBullish, type MarketQuote, type ReportSummary } from '../lib/api'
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
  const [pending, setPending] = useState(true)
  useEffect(() => {
    let current = true
    const start = setTimeout(async () => {
      void getMarketIndices().then(({ tw = [], us = [] }) => {
        if (current) setQuotes([...tw.slice(0, 1), ...us, ...tw.slice(1)].slice(0, 4))
      }).catch(() => {
        if (current) setQuotes([])
      }).finally(() => { if (current) setPending(false) })
      const [top, recent] = await Promise.allSettled([
        getTopBullish(undefined, 4), getLatestReports(undefined, 5),
      ])
      if (!current) return
      setReports(mergeReports([
        ...(top.status === 'fulfilled' ? top.value.items || [] : []),
        ...(recent.status === 'fulfilled' ? recent.value.reports || [] : []),
      ]))
      setLoading(false)
    }, 0)
    return () => { current = false; clearTimeout(start) }
  }, [])
  return <MarketDesk quotes={quotes} reports={reports} loading={loading} pending={pending}/>
}
