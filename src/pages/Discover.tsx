import { useEffect, useMemo, useRef, useState } from 'react'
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
  const { save, remove } = useRecipeActions()
  const [sources, setSources, sourcesReady] = useKv<Sources>('discoverSources', DEFAULT_SOURCES)
  const [hidden, setHidden] = useKv<string[]>('discoverHidden', [])
  const [data, setData] = useState<{ ideas: Idea[]; failed: string[] } | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState<Record<string, SaveState>>({})
  const [managing, setManaging] = useState(false)
  const [shown, setShown] = useState(40)
  const [blog, setBlog] = useState('')
  const [sort, setSort] = useState<'foryou' | 'newest'>('foryou')
  const [view, setView] = useState<'grid' | 'swipe'>(() => { try { return localStorage.getItem('basil.discoverView') === 'swipe' ? 'swipe' : 'grid' } catch { return 'grid' } })
  const [found, setFound] = useState<{ q: string; ideas: Idea[] } | null>(null)
  const [searching, setSearching] = useState(false)
  const [page, setPage] = useState(1)
  const [digging, setDigging] = useState(false)
  const cols = useColumns()
  useEffect(() => { try { localStorage.setItem('basil.discoverView', view) } catch {} }, [view])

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

  // look through each blog's whole archive, not just its newest posts
  const term = q.trim()
  useEffect(() => {
    if (!feeds || term.length < 3) return setFound(null)
    setSearching(true)
    const t = setTimeout(() => {
      loadIdeas(feeds, true, term)
        .then((d) => setFound({ q: term, ideas: d.ideas }))
        .catch(() => setFound({ q: term, ideas: [] }))
        .finally(() => setSearching(false))
    }, 600)
    return () => { clearTimeout(t); setSearching(false) }
  }, [term, feedKey])
  const blogs = useMemo(() => [...new Set([...(feeds ?? []).map(siteName), ...(data?.ideas ?? []).map((i) => i.site)])].sort(), [feeds, data])

  const taste = useMemo(() => tasteProfile(recipes ?? []), [recipes])
  const list = useMemo(() => {
    if (!data || !recipes) return []
    const hide = new Set(hidden)
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const re = IDEA_FILTERS.find((f) => f.id === filter)?.re
    const seen = new Set<string>()
    const fromSearch = new Set(found && found.q === term ? found.ideas.map((i) => i.url) : [])
    const pool = [...(found && found.q === term ? found.ideas : []), ...data.ideas]
    return pool
      .filter((i) => {
        if (hide.has(i.url) || seen.has(i.url)) return false
        seen.add(i.url)
        if (saving[i.url]?.status === 'saved') return true
        const t = i.title.trim().toLowerCase()
        if (recipes.some((r) => sameLink(r.sourceUrl, i.url) || r.title.trim().toLowerCase() === t)) return false
        if (blog && i.site !== blog) return false
        if (re && !re.test(i.title)) return false
        if (fromSearch.has(i.url)) return true
        const hay = `${i.title} ${i.summary ?? ''} ${i.site}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
      .map((i) => ({ i, s: sort === 'newest' ? Date.parse(i.published ?? '') || 0 : scoreIdea(i, taste) + (fromSearch.has(i.url) && keywordHit(i, words) ? 5 : 0) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.i)
  }, [data, recipes, hidden, q, filter, taste, found, blog, sort])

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
  /** Put away everything on screen and go further back in each blog for more. */
  async function clearAndFindMore() {
    if (!feeds || !data) return
    setDigging(true)
    setHidden([...list.map((i) => i.url), ...hidden].slice(0, 3000))
    setSaving({})
    let next = page
    let fresh: Idea[] = []
    // keep going back until something new turns up (at most a few pages)
    for (let tries = 0; tries < 3 && !fresh.length; tries++) {
      next += 1
      const got = await loadIdeas(feeds, true, '', next).catch(() => ({ ideas: [] as Idea[], failed: [] }))
      const known = new Set(data.ideas.map((i) => i.url))
      fresh = got.ideas.filter((i) => !known.has(i.url))
    }
    setPage(next)
    setData({ ...data, ideas: [...data.ideas, ...fresh] })
    setShown(40)
    setDigging(false)
    scrollTo({ top: 0, behavior: 'smooth' })
  }
  const hideIdea = (i: Idea) => setHidden([i.url, ...hidden].slice(0, 1000))
  /** take back a swipe: un-skip it, or take it back out of To try */
  async function undoIdea(i: Idea, saved: boolean) {
    if (!saved) return setHidden(hidden.filter((u) => u !== i.url))
    const st = saving[i.url]
    if (st?.status === 'saved') await remove(st.id).catch(() => {})
    setSaving((s) => { const n = { ...s }; delete n[i.url]; return n })
  }

  return (
    <div className="page discover">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Picked for you</p>
          <h1>Discover</h1>
        </div>
        <div className="disc-tools">
          <button className="round-btn" onClick={() => { setFound(null); setSaving({}); refresh(true) }} aria-label="Load new recipes" title="Load new recipes"><Icon name="refresh" /></button>
          <button className="btn" onClick={() => setManaging(true)}><Icon name="book" size={18} /> Blogs</button>
        </div>
      </header>
      <div className="seg view-toggle">
        <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}><Icon name="grid" size={16} /> Browse</button>
        <button className={view === 'swipe' ? 'on' : ''} onClick={() => setView('swipe')}><Icon name="cards" size={16} /> Swipe</button>
      </div>

      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search every blog, e.g. potato leek soup" aria-label="Search ideas" type="search" />
        {searching && <span className="searching">Searching…</span>}
      </div>
      <div className="disc-selects">
        <select value={blog} onChange={(e) => setBlog(e.target.value)} aria-label="Blog">
          <option value="">All blogs</option>
          {blogs.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as 'foryou' | 'newest')} aria-label="Sort">
          <option value="foryou">Best for you</option>
          <option value="newest">Newest</option>
        </select>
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
          <button className="btn btn-primary" onClick={clearAndFindMore} disabled={digging}><Icon name="refresh" size={18} /> {digging ? 'Finding more…' : 'Find more'}</button>
        </div>
      ) : view === 'swipe' ? (
        <SwipeDeck ideas={list.filter((i) => !saving[i.url])} saving={saving} onSave={saveIdea} onHide={hideIdea} onUndo={undoIdea} onMore={clearAndFindMore} />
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
          <div className="center-text more-row">
            {list.length > shown && <button className="btn" onClick={() => setShown(shown + 40)}>Show more</button>}
            <button className="btn btn-primary" onClick={clearAndFindMore} disabled={digging}>
              <Icon name="refresh" size={18} /> {digging ? 'Finding more…' : 'Clear all & find more'}
            </button>
          </div>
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

function keywordHit(i: Idea, words: string[]) {
  const t = i.title.toLowerCase()
  return words.length > 0 && words.every((w) => t.includes(w))
}

/** One card at a time: swipe right for To try, left for not for me. */
function SwipeDeck({ ideas, saving, onSave, onHide, onUndo, onMore }: { ideas: Idea[]; saving: Record<string, SaveState>; onSave: (i: Idea) => void; onHide: (i: Idea) => void; onUndo: (i: Idea, saved: boolean) => void; onMore: () => void }) {
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [drag, setDrag] = useState<{ x: number; y: number; startX: number; startY: number } | null>(null)
  const [fly, setFly] = useState<{ url: string; dir: 1 | -1 } | null>(null)
  const [history, setHistory] = useState<{ idea: Idea; saved: boolean }[]>([])
  const last = history[history.length - 1] ?? null
  function undo() {
    if (!last || fly) return
    onUndo(last.idea, last.saved)
    setGone((g) => { const n = new Set(g); n.delete(last.idea.url); return n })
    setHistory((h) => h.slice(0, -1))
    setFront(last.idea)
  }
  const [front, setFront] = useState<Idea | null>(null)
  const deck = (() => {
    const d = ideas.filter((i) => !gone.has(i.url) && i.url !== front?.url)
    return front && !gone.has(front.url) ? [front, ...d] : d
  })()
  const box = useRef<HTMLDivElement>(null)
  // on a phone, bring the cards and buttons fully into view
  useEffect(() => { if (innerWidth <= 820) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [])
  const top = deck[0]

  function decide(dir: 1 | -1) {
    if (!top || fly) return
    navigator.vibrate?.(12)
    if (front?.url === top.url) setFront(null)
    setFly({ url: top.url, dir })
    setTimeout(() => {
      if (dir === 1) onSave(top)
      else onHide(top)
      setGone((g) => new Set(g).add(top.url))
      setHistory((h) => [...h, { idea: top, saved: dir === 1 }])
      setFly(null)
      setDrag(null)
    }, 250)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') decide(1); if (e.key === 'ArrowLeft') decide(-1) }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  })

  if (!top)
    return (
      <div className="empty">
        <div className="empty-emoji">🎉</div>
        <h2>You’ve seen them all</h2>
        <p>Tap refresh later for new posts, or add more blogs.</p>
        <button className="btn btn-primary" onClick={onMore}><Icon name="refresh" size={18} /> Find more</button>
        {last && <button className="btn" onClick={undo}><Icon name="undo" size={18} /> Undo last swipe</button>}
      </div>
    )

  const dx = fly?.url === top.url ? fly.dir * 600 : drag ? drag.x - drag.startX : 0
  const dy = drag && !fly ? (drag.y - drag.startY) * 0.3 : 0
  const hint = dx > 40 ? 'yes' : dx < -40 ? 'no' : ''
  return (
    <div className="swipe" ref={box}>
      <div className="swipe-stack">
        {deck.slice(1, 3).reverse().map((i, k) => (
          <div key={i.url} className={`swipe-card under u${k}`}><SwipeFace idea={i} /></div>
        ))}
        <div
          key={top.url}
          className={`swipe-card top ${drag && !fly ? 'dragging' : ''}`}
          style={{ transform: `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)` }}
          onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); setDrag({ x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY }) }}
          onPointerMove={(e) => drag && setDrag({ ...drag, x: e.clientX, y: e.clientY })}
          onPointerUp={() => {
            if (!drag) return
            const d = drag.x - drag.startX
            if (Math.abs(d) > 90) decide(d > 0 ? 1 : -1)
            else if (Math.abs(d) < 6 && Math.abs(drag.y - drag.startY) < 6) { setDrag(null); open(top.url, '_blank', 'noopener') }
            else setDrag(null)
          }}
          onPointerCancel={() => setDrag(null)}
        >
          <SwipeFace idea={top} />
          <span className={`swipe-stamp yes ${hint === 'yes' ? 'show' : ''}`}>To try</span>
          <span className={`swipe-stamp no ${hint === 'no' ? 'show' : ''}`}>Nope</span>
        </div>
      </div>
      <div className="swipe-buttons">
        <button className="swipe-btn no" onClick={() => decide(-1)} aria-label="Not for me"><Icon name="x" size={30} /></button>
        <button className="swipe-btn open" onClick={undo} disabled={!last} aria-label="Undo last swipe" title="Undo"><Icon name="undo" size={22} /></button>
        <button className="swipe-btn open" onClick={() => open(top.url, '_blank', 'noopener')} aria-label="Open the recipe"><Icon name="external" size={22} /></button>
        <button className="swipe-btn yes" onClick={() => decide(1)} aria-label="Add to To try"><Icon name="heart" size={30} fill /></button>
      </div>
      <p className="muted center-text swipe-help">
        {!last ? 'Swipe right to add to To try, left to skip. Tap the card to open the recipe.'
          : !last.saved ? `Skipped “${last.idea.title}”.`
          : saving[last.idea.url]?.status === 'failed' ? <>Couldn’t read “{last.idea.title}”. <a href={last.idea.url} target="_blank" rel="noreferrer">Open it</a> and use <Link to="/add#paste-text">Paste the recipe text</Link>.</>
          : saving[last.idea.url]?.status === 'saved' ? `Added “${last.idea.title}” to To try.`
          : `Adding “${last.idea.title}”…`}
      </p>
    </div>
  )
}

function SwipeFace({ idea }: { idea: Idea }) {
  const [imgOk, setImgOk] = useState(!!idea.image)
  return (
    <>
      {imgOk ? <img src={idea.image} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setImgOk(false)} /> : <div className="idea-noimg">🍽️</div>}
      <div className="swipe-text">
        <strong>{idea.title}</strong>
        <span>{idea.site}</span>
        {idea.summary && <p>{idea.summary}</p>}
      </div>
    </>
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
