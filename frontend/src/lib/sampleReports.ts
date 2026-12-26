import type { ReportSummary } from './api'

export const DEMO_BULLISH: ReportSummary[] = [
  {
    id: 'demo-bullish-2330',
    symbol: '2330',
    market: 'TW',
    rating: 'bullish',
    confidence_score: 83,
    target_price_low: 960,
    target_price_high: 1010,
    created_at: '2026-04-10',
    final_report: 'AI 判斷短線仍偏強，但要留意美國科技股震盪。',
  },
  {
    id: 'demo-bullish-2454',
    symbol: '2454',
    market: 'TW',
    rating: 'bullish',
    confidence_score: 78,
    target_price_low: 1180,
    target_price_high: 1240,
    created_at: '2026-04-10',
    final_report: '高階晶片題材延續，適合先追蹤而不是盲目追價。',
  },
  {
    id: 'demo-bullish-nvda',
    symbol: 'NVDA',
    market: 'US',
    rating: 'bullish',
    confidence_score: 80,
    target_price_low: 118,
    target_price_high: 126,
    created_at: '2026-04-10',
    final_report: 'AI 伺服器需求仍強，但財報前波動會放大。',
  },
]

export const DEMO_LATEST: ReportSummary[] = [
  {
    id: 'demo-latest-0050',
    symbol: '0050',
    market: 'TW',
    rating: 'neutral',
    confidence_score: 74,
    target_price_low: 181,
    target_price_high: 188,
    created_at: '2026-04-10',
    final_report: '適合拿來當穩健型資產觀察，不是暴衝型標的。',
  },
  {
    id: 'demo-latest-aapl',
    symbol: 'AAPL',
    market: 'US',
    rating: 'neutral',
    confidence_score: 71,
    target_price_low: 208,
    target_price_high: 218,
    created_at: '2026-04-09',
    final_report: '短線觀察財報與服務營收表現，先看風險再決定要不要研究。',
  },
]
