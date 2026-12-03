import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { annotateStep } from '../lib/cookText'
import { displayIngredient } from '../lib/ingredients'
import { useRecipe, useRecipeActions } from '../lib/useRecipes'
import type { Recipe } from '../lib/types'

type Progress = { steps: string[]; ings: string[] }
const storeKey = (id: string) => `basil.cook.${id}`
function loadProgress(id: string): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(storeKey(id)) ?? '')
    if (Array.isArray(p.steps) && Array.isArray(p.ings)) return p
  } catch {}
  return { steps: [], ings: [] }
}

/** Keep the screen on while cooking, and ask for landscape where the phone allows it. */
function useCookingScreen() {
  useEffect(() => {
    let lock: any = null
    let gone = false
    const getLock = async () => {
      try {
        if (document.visibilityState === 'visible' && 'wakeLock' in navigator) lock = await (navigator as any).wakeLock.request('screen')
        if (gone) lock?.release()
      } catch {}
    }
    getLock()
    document.addEventListener('visibilitychange', getLock)
    ;(screen.orientation as any)?.lock?.('landscape').catch(() => {})
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', getLock)
      lock?.release?.().catch?.(() => {})
      try { screen.orientation?.unlock?.() } catch {}
    }
  }, [])
}

export default function Cook() {
  const { id } = useParams()
  const recipe = useRecipe(id)
  if (recipe === undefined) return <div className="cook"><div className="cook-loading skeleton" /></div>
  if (recipe === null)
    return (
      <div className="page empty">
        <h2>Recipe not found</h2>
        <Link className="btn" to="/">Back to recipes</Link>
      </div>
    )
  return <Cooking recipe={recipe} />
}

function Cooking({ recipe }: { recipe: Recipe }) {
  useCookingScreen()
  const nav = useNavigate()
  const { patch } = useRecipeActions()
  const [search] = useSearchParams()
  const servings = Number(search.get('servings')) || recipe.servings || 0
  const factor = recipe.servings && servings ? servings / recipe.servings : 1

  const [progress, setProgress] = useState<Progress>(() => loadProgress(recipe.id))
  const [leaving, setLeaving] = useState<string | null>(null)
  const [panel, setPanel] = useState<'steps' | 'ingredients'>('steps')
  const [hintClosed, setHintClosed] = useState(false)
  const [finished, setFinished] = useState(false)
  useEffect(() => {
    try { localStorage.setItem(storeKey(recipe.id), JSON.stringify(progress)) } catch {}
  }, [progress, recipe.id])

  const steps = useMemo(
    () => recipe.steps.map((s, n) => ({ ...s, n: n + 1, parts: annotateStep(s.text, recipe.ingredients, factor) })),
    [recipe, factor],
  )
  const doneSteps = new Set(progress.steps)
  const doneIngs = new Set(progress.ings)
  const left = steps.filter((s) => !doneSteps.has(s.id))
  const total = steps.length
  const pct = total ? Math.round(((total - left.length) / total) * 100) : 0

  function checkStep(sid: string) {
    if (leaving) return
    setLeaving(sid)
    navigator.vibrate?.(10)
    setTimeout(() => {
      setProgress((p) => ({ ...p, steps: [...p.steps, sid] }))
      setLeaving(null)
    }, 260)
  }
  const undo = () => setProgress((p) => ({ ...p, steps: p.steps.slice(0, -1) }))
  const toggleIng = (iid: string) =>
    setProgress((p) => ({ ...p, ings: doneIngs.has(iid) ? p.ings.filter((x) => x !== iid) : [...p.ings, iid] }))
  const startOver = () => setProgress({ steps: [], ings: [] })

  async function markCooked() {
    // a "to try" recipe that went well moves into her recipes
    const keep = recipe.toTry && (!recipe.rating || recipe.rating >= 3)
    await patch(recipe, { timesCooked: (recipe.timesCooked ?? 0) + 1, lastCookedAt: new Date().toISOString(), ...(keep ? { toTry: false } : {}) })
    try { localStorage.removeItem(storeKey(recipe.id)) } catch {}
    setFinished(true)
  }

  return (
    <div className="cook">
      <header className="cook-bar">
        <button className="round-btn" onClick={() => (history.length > 1 ? nav(-1) : nav(`/recipes/${recipe.id}`))} aria-label="Back"><Icon name="back" /></button>
        <div className="cook-title">
          <strong>{recipe.title}</strong>
          <span>{left.length ? `Step ${total - left.length + 1} of ${total}` : 'All steps done'}{servings ? ` · ${servings} servings` : ''}</span>
        </div>
        <div className="seg cook-tabs">
          <button className={panel === 'ingredients' ? 'on' : ''} onClick={() => setPanel('ingredients')}>Ingredients</button>
          <button className={panel === 'steps' ? 'on' : ''} onClick={() => setPanel('steps')}>Steps</button>
        </div>
        {progress.steps.length > 0 && (
          <button className="btn cook-undo" onClick={undo}><Icon name="back" size={16} /> Undo</button>
        )}
      </header>
      <div className="cook-progress"><div style={{ width: `${pct}%` }} /></div>

      <div className={`cook-body show-${panel}`}>
        <aside className="cook-ings">
          <h2>Ingredients</h2>
          <ul>
            {recipe.ingredients.map((i) => {
              const d = displayIngredient(i, factor)
              return (
                <li key={i.id} className={i.section ? 'has-section' : ''}>
                  {i.section && <h3>{i.section}</h3>}
                  <button className={doneIngs.has(i.id) ? 'done' : ''} onClick={() => toggleIng(i.id)}>
                    <span className="tick">{doneIngs.has(i.id) && <Icon name="check" size={14} />}</span>
                    <span><b>{d.amount}</b> {d.text}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>

        <section className="cook-steps">
          {left.length === 0 ? (
            <div className="cook-done">
              <div className="empty-emoji">🎉</div>
              {finished ? (
                <>
                  <h2>Enjoy!</h2>
                  <Link className="btn btn-primary" to={`/recipes/${recipe.id}`}>Back to recipe</Link>
                </>
              ) : (
                <>
                  <h2>All done!</h2>
                  <p className="muted">How was it?</p>
                  <div className="stars big">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} className={n <= recipe.rating ? 'on' : ''} onClick={() => patch(recipe, { rating: n })} aria-label={`${n} stars`}>
                        <Icon name="star" size={34} fill />
                      </button>
                    ))}
                  </div>
                  <div className="cook-done-actions">
                    <button className="btn btn-primary" onClick={markCooked}><Icon name="check" size={18} /> Mark as cooked</button>
                    <button className="btn" onClick={startOver}>Start over</button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <ol>
              {left.map((s, k) => (
                <li key={s.id} className={`${k === 0 ? 'now' : ''} ${leaving === s.id ? 'leaving' : ''}`}>
                  {s.section && (k === 0 || left[k - 1].section !== s.section) && <h3>{s.section}</h3>}
                  <button onClick={() => checkStep(s.id)} aria-label={`Done with step ${s.n}`}>
                    <span className="num">{s.n}</span>
                    <span className="cook-step-text">
                      {s.parts.map((p, j) => (p.amount ? <b key={j} className="step-amt">{p.text}</b> : <span key={j}>{p.text}</span>))}
                    </span>
                    <span className="tick big-tick"><Icon name="check" size={18} /></span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {!hintClosed && (
        <div className="rotate-hint" onClick={() => setHintClosed(true)}>
          <div className="rotate-card">
            <div className="rotate-phone">📱</div>
            <strong>Turn your phone sideways</strong>
            <span>Cooking mode is made for landscape. Tap a step when you finish it.</span>
            <button className="btn">Keep it upright</button>
          </div>
        </div>
      )}
    </div>
  )
}
