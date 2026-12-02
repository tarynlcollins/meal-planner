export default function ComingSoon({ emoji, title, text }: { emoji: string; title: string; text: string }) {
  return (
    <div className="page">
      <div className="empty">
        <div className="empty-emoji">{emoji}</div>
        <h2>{title}</h2>
        <p>{text}</p>
        <span className="pill pill-green">Coming soon</span>
      </div>
    </div>
  )
}
