import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'

// Keep the space reserved until the chart module and its container are ready.
export function WhenNear({ children }: { children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!('IntersectionObserver' in window)) {
      setReady(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setReady(true)
        observer.disconnect()
      }
    }, { rootMargin: '180px' })
    observer.observe(target.current!)
    return () => observer.disconnect()
  }, [])
  const placeholder = <div className="chart-loader" role="status">載入圖表中…</div>
  return <div ref={target}>
    {ready ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder}
  </div>
}
