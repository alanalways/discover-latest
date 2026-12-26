import Markdown from 'react-markdown'

export default function ReportBody({ displayReport }: { displayReport: string }) {
  return (
    <article
      className="report-content max-w-none text-sm leading-relaxed"
      aria-label="AI 分析報告"
    >
      <Markdown
        components={{
          h1: ({ children }) => <h2 className="report-h2">{children}</h2>,
          h2: ({ children }) => <h2 className="report-h2">{children}</h2>,
          h3: ({ children }) => <h3 className="report-h3">{children}</h3>,
          h4: ({ children }) => <h4 className="report-h4">{children}</h4>,
          p: ({ children }) => <p className="report-p">{children}</p>,
          ul: ({ children }) => <ul className="report-ul">{children}</ul>,
          ol: ({ children }) => <ol className="report-ol">{children}</ol>,
          li: ({ children }) => <li className="report-li">{children}</li>,
          strong: ({ children }) => <strong className="report-strong">{children}</strong>,
          hr: () => <div className="report-divider" />,
          blockquote: ({ children }) => <blockquote className="report-quote">{children}</blockquote>,
        }}
      >
        {displayReport}
      </Markdown>
    </article>
  )
}
