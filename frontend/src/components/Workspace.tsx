import { createContext, useContext, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Activity, BookMarked, Gauge, Radar, ShieldCheck, UserRound } from 'lucide-react'

export const ClassicMode = createContext(false)

const pages = {
  '/scanner': ['MARKET SCANNER', '市場掃描器', '按市場、評級與信心度篩選股票，點選標的查看分析。', Radar],
  '/accuracy': ['SIGNAL ACCURACY', '預測準確率', '比較每週趨勢與個股表現，檢視已驗證的預測。', Gauge],
  '/backtest': ['HISTORICAL REVIEW', '回測研究', '切換市場或輸入股票代號，對照預測與實際走勢。', Activity],
  '/watchlist': ['WATCHLIST', '自選股', '集中追蹤關注的股票與最新研究。', BookMarked],
  '/profile': ['ACCOUNT', '會員中心', '管理分析額度、投資組合與價格提醒。', UserRound],
  '/admin': ['OPERATIONS', '管理後台', '檢視營運指標、服務用量與待處理申請。', ShieldCheck],
} as const

export function Workspace({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const page = pages[pathname.toLowerCase().replace(/\/$/, '') as keyof typeof pages]
  const classic = useContext(ClassicMode)
  if (classic || !page) return <>{children}</>
  const [label, title, description, Icon] = page
  return <div key={pathname} className="workspace">
    <header className="work-banner">
      <div className="kicker"><i/>{label}</div>
      {document.querySelector('meta[name="demo-preview"]') && <small>互動預覽 · 示範資料</small>}
      <h1>{title}</h1><p>{description}</p>
      <div className="work-orbit" aria-hidden>
        <span/><span/><span/><Icon strokeWidth={1.25}/>
      </div>
    </header>
    {children}
  </div>
}

// Keep the original page-specific header and its copy available in classic mode.
export function ClassicOnly({ children }: { children: ReactNode }) {
  return useContext(ClassicMode) ? <>{children}</> : null
}
