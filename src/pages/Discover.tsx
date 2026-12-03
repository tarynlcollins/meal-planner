import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { activeFeeds, DEFAULT_SOURCES, librarySites, loadIdeas, sameLink, type Sources } from '../lib/discover'
import { feedUrlFor, siteName, type Idea } from '../lib/feeds'
import { fetchRecipeFromUrl, ImportError, keepPhoto } from '../lib/importer'
import { IDEA_FILTERS, scoreIdea, tasteProfile } from '../lib/taste'
import { useKv } from '../lib/useKv'
import { useRecipeActions, useRecipes } from '../lib/useRecipes'

type SaveState = { status: 'saving' } | { status: 'saved'; id: string } | { status: 'failed'; message: string; blocked: boolean }

export default function Discover() {
  const { recipes } = useRecipes()
  const { save } = useRecipeActions()
  const [sources, setSources, sourcesReady] = useKv<Sources>('discoverSources', DEFAULT_SOURCES)
  const [hidden, setHidden] = useKv<string[]>('discoverHidden', [])
  const [data, setData] = useState<{ ideas: Idea[]; failed: string[] } | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState<Record<string, SaveState>>({})
  const [managing, setManaging] = useState(false)
  const [shown, setShown] = useState(40)
  const cols = useColumns()

  const feeds = useMemo(() => (recipes ? activeFeeds(sources, recipes) : null), [sources, recipes])
  const feedKey = feeds?.join(',')

  const refresh = (fresh = false) => {
    if (!feeds) return
    setError('')
    if (fresh) setData(null)
    loadIdeas(feeds, fresh).then(setData).catch((e) => setError(e.message))
  }
  useEffect(() => {
    if (sourcesReady) refresh()
  }, [feedKey, sourcesReady])

  const taste = useMemo(() => tasteProfile(recipes ?? []), [recipes])
  const list = useMemo(() => {
    if (!data || !recipes) return []
    const hide = new Set(hidden)
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const re = IDEA_FILTERS.find((f) => f.id === filter)?.re
    const seen = new Set<string>()
    return data.ideas
      .filter((i) => {
        if (hide.has(i.url) || seen.has(i.url)) return false
        seen.add(i.url)
        if (saving[i.url]?.status === 'saved') return true
        if (recipes.some((r) => sameLink(r.sourceUrl, i.url))) return false
        if (re && !re.test(i.title)) return false
        const hay = `${i.title} ${i.summary ?? ''} ${i.site}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
      .map((i) => ({ i, s: scoreIdea(i, taste) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.i)
  }, [data, recipes, hidden, q, filter, taste])

  async function saveIdea(idea: Idea) {
    setSaving((s) => ({ ...s, [idea.url]: { status: 'saving' } }))
    try {
      const draft = await fetchRecipeFromUrl(idea.url)
      draft.photoUrl = await keepPhoto(draft.photoUrl ?? idea.image)
      const saved = await save({ ...draft, toTry: true })
      setSaving((s) => ({ ...s, [idea.url]: { status: 'saved', id: saved.id } }))
    } catch (e) {
      const err = e instanceof ImportError ? e : new ImportError('Something went wrong. Please try again.')
      setSaving((s) => ({ ...s, [idea.url]: { status: 'failed', message: err.message, blocked: err.blocked } }))
    }
  }
  const hideIdea = (i: Idea) => setHidden([i.url, ...hidden].slice(0, 1000))

  return (
    <div className="page discover">
      <header className="plan-head">
        <div>
          <p className="eyebrow">New ideas, picked for you</p>
          <h1>Discover</h1>
        </div>
        <button className="btn" onClick={() => setManaging(true)}><Icon name="book" size={18} /> Blogs</button>
      </header>

      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ideas" aria-label="Search ideas" />
      </div>
      <div className="chips">
        {IDEA_FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      {error ? (
        <div className="empty">
          <div className="empty-emoji">🌱</div>
          <h2>Couldn’t load ideas</h2>
          <p>{error}</p>
          <button className="btn btn-primary" onClick={() => refresh(true)}>Try again</button>
        </div>
      ) : !data ? (
        <div className="ideas">{Array.from({ length: 8 }, (_, k) => <div key={k} className="idea skeleton" style={{ height: 180 + (k % 3) * 60 }} />)}</div>
      ) : list.length === 0 ? (
        <div className="empty">
          <div className="empty-emoji">🔍</div>
          <h2>No ideas here</h2>
          <p>Try another filter, or add more blogs.</p>
        </div>
      ) : (
        <>
          <div className="ideas-grid">
            {Array.from({ length: cols }, (_, c) => (
              <div key={c} className="ideas-col">
                {list.slice(0, shown).filter((_, k) => k % cols === c).map((i) => (
                  <IdeaCard key={i.url} idea={i} state={saving[i.url]} onSave={() => saveIdea(i)} onHide={() => hideIdea(i)} />
                ))}
              </div>
            ))}
          </div>
          {list.length > shown && (
            <div className="center-text"><button className="btn" onClick={() => setShown(shown + 40)}>Show more</button></div>
          )}
        </>
      )}

      {managing && (
        <ManageBlogs
          sources={sources}
          active={feeds ?? []}
          fromLibrary={librarySites(recipes ?? [])}
          failed={data?.failed ?? []}
          onChange={setSources}
          onClose={() => setManaging(false)}
          onUnhideAll={hidden.length ? () => setHidden([]) : undefined}
        />
      )}
    </div>
  )
}

/** Best ideas go across the top row first, like Pinterest. */
function useColumns() {
  const calc = () => (innerWidth <= 820 ? 2 : Math.min(5, Math.max(2, Math.floor((innerWidth - 300) / 250))))
  const [n, setN] = useState(calc)
  useEffect(() => {
    const on = () => setN(calc())
    addEventListener('resize', on)
    return () => removeEventListener('resize', on)
  }, [])
  return n
}

function IdeaCard({ idea, state, onSave, onHide }: { idea: Idea; state?: SaveState; onSave: () => void; onHide: () => void }) {
  const [imgOk, setImgOk] = useState(!!idea.image)
  return (
    <article className="idea">
      <a href={idea.url} target="_blank" rel="noreferrer" className="idea-link">
        {imgOk ? (
          <img src={idea.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
        ) : (
          <div className="idea-noimg">🍽️</div>
        )}
        <div className="idea-text">
          <strong>{idea.title}</strong>
          <span>{idea.site}</span>
        </div>
      </a>
      <div className="idea-actions">
        {state?.status === 'saved' ? (
          <Link className="btn btn-primary idea-save" to={`/recipes/${state.id}?imported=1`}><Icon name="check" size={16} /> In To try</Link>
        ) : (
          <button className="btn btn-primary idea-save" onClick={onSave} disabled={state?.status === 'saving'}>
            <Icon name="plus" size={16} /> {state?.status === 'saving' ? 'Saving…' : 'To try'}
          </button>
        )}
        <button className="icon-btn" onClick={onHide} aria-label="Not for me" title="Not for me"><Icon name="x" size={16} /></button>
      </div>
      {state?.status === 'failed' && (
        <p className="idea-error">
          {state.blocked ? 'This site doesn’t let apps read it. ' : state.message + ' '}
          {state.blocked && <Link to="/add#paste-text">Paste the recipe text instead</Link>}
        </p>
      )}
    </article>
  )
}

function ManageBlogs({ sources, active, fromLibrary, failed, onChange, onClose, onUnhideAll }: {
  sources: Sources; active: string[]; fromLibrary: string[]; failed: string[]
  onChange: (s: Sources) => void; onClose: () => void; onUnhideAll?: () => void
}) {
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const host = (f: string) => siteName(f)
  function add(e: React.FormEvent) {
    e.preventDefault()
    const f = feedUrlFor(input)
    if (!f) return setErr('That doesn’t look like a web address.')
    onChange({ feeds: [...sources.feeds.filter((x) => host(x) !== host(f)), f], removed: sources.removed.filter((x) => host(x) !== host(f)) })
    setInput('')
    setErr('')
  }
  const remove = (f: string) => onChange({ feeds: sources.feeds.filter((x) => x !== f), removed: [...sources.removed, f] })
  const restore = (f: string) => onChange({ ...sources, removed: sources.removed.filter((x) => x !== f) })
  const failedHosts = new Set(failed.map(host))
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="picker manage-blogs" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Your blogs">
        <div className="picker-head">
          <h2>Your blogs</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <form className="add-item" onSubmit={add}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add a blog, e.g. pinchofyum.com" aria-label="Add a blog" />
          <button className="btn btn-primary" disabled={!input.trim()}><Icon name="plus" size={18} /></button>
        </form>
        {err && <p className="error">{err}</p>}
        <ul className="blog-list">
          {active.map((f) => (
            <li key={f}>
              <div>
                <strong>{host(f)}</strong>
                <span>{failedHosts.has(host(f)) ? 'Couldn’t read this one right now' : fromLibrary.includes(f) && !sources.feeds.includes(f) ? 'You save recipes from here' : ''}</span>
              </div>
              <button className="move-btn" onClick={() => remove(f)}>Remove</button>
            </li>
          ))}
          {sources.removed.map((f) => (
            <li key={'r' + f} className="removed">
              <div><strong>{host(f)}</strong><span>Removed</span></div>
              <button className="move-btn" onClick={() => restore(f)}>Add back</button>
            </li>
          ))}
        </ul>
        {onUnhideAll && <button className="done-toggle" onClick={onUnhideAll}>Bring back ideas I said “not for me” to</button>}
      </div>
    </div>
  )
}
