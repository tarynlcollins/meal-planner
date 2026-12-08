import { useEffect, useMemo, useState } from 'react'
import type { Recipe } from '../lib/types'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { RecipeCard } from '../components/RecipeCard'
import { useRecipeActions, useRecipes } from '../lib/useRecipes'
import { COURSES, type Course } from '../lib/types'

type Filter = 'all' | 'favorites' | 'totry' | Course

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Library() {
  const { recipes, error } = useRecipes()
  const { patch, remove, save } = useRecipeActions()
  const [removed, setRemoved] = useState<Recipe | null>(null)
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(null), 6000)
    return () => clearTimeout(t)
  }, [removed])
  const removeToTry = async (r: Recipe) => {
    setRemoved(r)
    await remove(r.id)
  }
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const toTryCount = recipes?.filter((r) => r.toTry).length ?? 0
  const shownCourses = useMemo(() => COURSES.filter((c) => recipes?.some((r) => r.course === c.id)), [recipes])

  const list = useMemo(() => {
    if (!recipes) return []
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return recipes.filter((r) => {
      if ((filter === 'totry') !== !!r.toTry) return false
      if (filter === 'favorites' && !r.favorite) return false
      if (filter !== 'all' && filter !== 'favorites' && filter !== 'totry' && r.course !== filter) return false
      if (!words.length) return true
      const hay = [r.title, r.cuisine, ...r.tags, ...r.ingredients.map((i) => i.name)].join(' ').toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [recipes, q, filter])

  return (
    <div className="page library">
      <header className="lib-head">
        <div>
          <p className="eyebrow">{greeting()}{import.meta.env.VITE_OWNER_NAME ? `, ${import.meta.env.VITE_OWNER_NAME}` : ""}</p>
          <h1>What are we cooking?</h1>
        </div>
        <Link to="/add" className="btn btn-primary hide-mobile">
          <Icon name="plus" size={18} /> Add recipe
        </Link>
      </header>

      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes or ingredients" aria-label="Search recipes" />
        {q && (
          <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      <div className="chips" role="tablist">
        <Chip on={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
        <Chip on={filter === 'favorites'} onClick={() => setFilter('favorites')}>
          <Icon name="heart" size={14} fill={filter === 'favorites'} /> Favorites
        </Chip>
        <Chip on={filter === 'totry'} onClick={() => setFilter('totry')}>
          <Icon name="sparkle" size={14} /> To try{toTryCount ? ` (${toTryCount})` : ''}
        </Chip>
        {shownCourses.map((c) => (
          <Chip key={c.id} on={filter === c.id} onClick={() => setFilter(c.id)}>{c.label}</Chip>
        ))}
      </div>

      {error && <p className="error">Couldn't load recipes: {error}</p>}

      {recipes === null && !error ? (
        <div className="grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="card skeleton" />)}</div>
      ) : list.length ? (
        <>
          <p className="count">{list.length} {list.length === 1 ? 'recipe' : 'recipes'}</p>
          <div className="grid">
            {list.map((r) => (
              <RecipeCard key={r.id} recipe={r} onToggleFavorite={(x) => patch(x, { favorite: !x.favorite })} onRemove={r.toTry ? removeToTry : undefined} />
            ))}
          </div>
        </>
      ) : (
        <div className="empty">
          <div className="empty-emoji">🥕</div>
          <h2>{recipes?.length ? 'Nothing matches that' : 'Your recipe box is empty'}</h2>
          <p>{recipes?.length ? 'Try another word or filter.' : 'Add your first recipe to get started.'}</p>
          {!recipes?.length && <Link to="/add" className="btn btn-primary">Add or import recipes</Link>}
        </div>
      )}

      <Link to="/add" className="fab show-mobile" aria-label="Add recipe">
        <Icon name="plus" size={26} />
      </Link>
      <p className="build-stamp"><Link to="/settings/alexa" className="alexa-link">Alexa</Link> · Basil version {new Date(__BUILD__).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
      {removed && (
        <div className="toast" role="status">
          <span><Icon name="check" size={16} /> Removed {removed.title}</span>
          <button onClick={async () => { const { id, createdAt, updatedAt, ...draft } = removed; setRemoved(null); await save(draft) }}>Undo</button>
        </div>
      )}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="tab" aria-selected={on} className={`chip ${on ? 'on' : ''}`} onClick={onClick}>
      {children}
    </button>
  )
}
