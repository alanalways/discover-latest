import { memo, useEffect, useRef } from 'react'

// Render the illustration once. Scroll only transforms its two depth layers.
export const MarketScene = memo(function MarketScene() {
  const root = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = root.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    const draw = () => {
      frame = 0
      const y = motion.matches ? 0 : Math.max(0, Math.min(scrollY, 600))
      el.style.setProperty('--drift', y * .24 + 'px')
      el.style.setProperty('--lift', -y * .13 + 'px')
    }
    const update = () => { if (!frame) frame = requestAnimationFrame(draw) }
    draw()
    window.addEventListener('scroll', update, { passive: true })
    motion.addEventListener('change', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      motion.removeEventListener('change', update)
    }
  }, [])
  const candles = [245,229,237,210,187,205,183,171,147,120,139,164,156,174,143,114,85,97,69,43,58]
  return <svg ref={root} className="market-scene" viewBox="0 0 800 360" aria-hidden>
    <defs>
      <linearGradient id="ribbon">
        <stop stopColor="#6554fb" stopOpacity="0"/><stop offset=".4" stopColor="#7860ff"/>
        <stop offset=".72" stopColor="#cfacff"/><stop offset="1" stopColor="#5086ff"/>
      </linearGradient>
      <linearGradient id="wick" x2="0" y2="1">
        <stop stopColor="#f2eaff"/><stop offset="1" stopColor="#9477ff"/>
      </linearGradient>
      <pattern id="grid" width="46" height="46" patternUnits="userSpaceOnUse">
        <path d="M46 0H0V46" fill="none" stroke="#baadff" strokeOpacity=".135"/>
        <circle r="1.6" fill="#cec0ff" opacity=".55"/>
      </pattern>
    </defs>
    <g style={{ transform: 'translateY(var(--drift))' }}>
      <rect width="800" height="360" fill="url(#grid)"/>
      {Array.from({length: 63}, (_, i) => <path key={i}
        d={`M-30 ${178+i*2} C190 ${440-i*5} 265 ${30+i*6} 470 ${213+i*1.7} S695 ${-25+i*7} 866 ${102+i*2}`}
        fill="none" stroke="url(#ribbon)" strokeWidth=".9" opacity={.75-i*.009}/>)}
      {Array.from({length: 100}, (_, i) => <circle key={i} cx={(i*121)%800} cy={(i*i*17)%349}
        r={i%7 === 0 ? 1.7 : .8} fill="#dbceff" opacity={.2+(i%6)/10}/>)}
    </g>
    <g style={{ transform: 'translateY(var(--lift))' }}>
      {candles.slice(1).map((to, i) => {
        const from = candles[i], top = Math.min(from,to), h = Math.abs(from-to)
        const color = to < from ? 'url(#wick)' : '#7361db'
        return <g key={i} transform={`translate(${168+i*27} ${top})`}>
          <g className="candle" style={{ animationDelay: i*38+'ms' }}>
            <path d={`M0 -${9+i%4*4} V${h+14+i%3*3}`} stroke={color} strokeWidth="1.5"/>
            <rect x="-6" width="12" height={h+3} rx="1.5" fill={color}/>
          </g>
        </g>
      })}
    </g>
  </svg>
})
