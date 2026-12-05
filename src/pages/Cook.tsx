import { useEffect, useMemo, useState } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { annotateStep } from '../lib/cookText'
import { displayIngredient, parseIngredient } from '../lib/ingredients'
import { useRecipe, useRecipeActions } from '../lib/useRecipes'
import type { Recipe } from '../lib/types'

function CookStep({ id, n, className, children }: { id: string; n: number; className: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`${className}${isDragging ? ' is-dragging' : ''}`}>
      {children}
      <button ref={setActivatorNodeRef} className="cook-edit step-grip-cook" {...attributes} {...listeners} aria-label={`Move step ${n}`} title="Drag to reorder">
        <Icon name="grip" size={16} /> Move
      </button>
    </li>
  )
}

type Editing = { kind: 'step' | 'ing' | 'notes'; id: string; n?: number; text: string }

function EditSheet({ title, initial, hint, onSave, onDelete, onClose }: { title: string; initial: string; hint?: string; onSave: (t: string) => void; onDelete?: () => void; onClose: () => void }) {
  const [text, setText] = useState(initial)
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="picker cook-edit-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Edit ${title}`}>
        <div className="picker-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={4} />
        {hint && <p className="muted small">{hint}</p>}
        <div className="cook-edit-actions">
          {onDelete && <button className="btn" onClick={onDelete}><Icon name="trash" size={16} /> Remove</button>}
          <button className="btn btn-primary" onClick={() => onSave(text)}>Save</button>
        </div>
      </div>
    </div>
  )
}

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
export function useCookingScreen() {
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
        <Link className="btn" to="/recipes">Back to recipes</Link>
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
  const [editing, setEditing] = useState<Editing | null>(null)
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

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  function onStepDrop(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return
    const from = recipe.steps.findIndex((s) => s.id === e.active.id)
    const to = recipe.steps.findIndex((s) => s.id === e.over!.id)
    const next = arrayMove(recipe.steps, from, to)
    const near = next[to - 1] ?? next[to + 1]
    next[to] = { ...next[to], section: near?.section }
    patch(recipe, { steps: next })
  }
  const [removed, setRemoved] = useState<{ ing: Recipe['ingredients'][number]; at: number } | null>(null)
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(null), 6000)
    return () => clearTimeout(t)
  }, [removed])
  function removeIng(id: string) {
    const at = recipe.ingredients.findIndex((x) => x.id === id)
    setRemoved({ ing: recipe.ingredients[at], at })
    patch(recipe, { ingredients: recipe.ingredients.filter((x) => x.id !== id) })
  }

  // quick fixes while cooking; they change the recipe itself
  function saveEdit(text: string) {
    if (!editing) return
    const t = text.trim()
    if (editing.kind === 'notes') patch(recipe, { notes: t || undefined })
    else if (!t) return deleteEdit()
    else if (editing.kind === 'step') patch(recipe, { steps: recipe.steps.map((s) => (s.id === editing.id ? { ...s, text: t } : s)) })
    else patch(recipe, { ingredients: recipe.ingredients.map((i) => (i.id === editing.id ? { ...parseIngredient(t, i.section), id: i.id } : i)) })
    setEditing(null)
  }
  function deleteEdit() {
    if (!editing) return
    if (editing.kind === 'step') patch(recipe, { steps: recipe.steps.filter((s) => s.id !== editing.id) })
    if (editing.kind === 'ing') patch(recipe, { ingredients: recipe.ingredients.filter((i) => i.id !== editing.id) })
    setEditing(null)
  }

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
        <button className="btn cook-undo" onClick={() => setEditing({ kind: 'notes', id: 'notes', text: recipe.notes ?? '' })}><Icon name="edit" size={16} /> Notes</button>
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
                  <button className="cook-edit" onClick={() => setEditing({ kind: 'ing', id: i.id, text: i.raw })} aria-label={`Edit ${i.name}`}><Icon name="edit" size={15} /></button>
                  <button className="cook-edit cook-x" onClick={() => removeIng(i.id)} aria-label={`Remove ${i.name} from this recipe`}><Icon name="x" size={15} /></button>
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
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onStepDrop}>
            <SortableContext items={left.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol>
              {left.map((s, k) => (
                <CookStep key={s.id} id={s.id} n={s.n} className={`${k === 0 ? 'now' : ''} ${leaving === s.id ? 'leaving' : ''}`}>
                  {s.section && (k === 0 || left[k - 1].section !== s.section) && <h3>{s.section}</h3>}
                  <button onClick={() => checkStep(s.id)} aria-label={`Done with step ${s.n}`}>
                    <span className="num">{s.n}</span>
                    <span className="cook-step-text">
                      {s.parts.map((p, j) => (p.amount ? <b key={j} className="step-amt">{p.text}</b> : <span key={j}>{p.text}</span>))}
                    </span>
                    <span className="tick big-tick"><Icon name="check" size={18} /></span>
                  </button>
                  <button className="cook-edit step-edit" onClick={() => setEditing({ kind: 'step', id: s.id, n: s.n, text: s.text })} aria-label={`Edit step ${s.n}`}><Icon name="edit" size={15} /> Edit</button>
                </CookStep>
              ))}
            </ol>
            </SortableContext>
            </DndContext>
          )}
        </section>
      </div>

      {removed && (
        <div className="toast" role="status">
          <span><Icon name="check" size={16} /> Removed {removed.ing.name}</span>
          <button onClick={() => { const l = [...recipe.ingredients]; l.splice(Math.min(removed.at, l.length), 0, removed.ing); patch(recipe, { ingredients: l }); setRemoved(null) }}>Undo</button>
        </div>
      )}
      {editing && (
        <EditSheet
          title={editing.kind === 'step' ? `Step ${editing.n}` : editing.kind === 'ing' ? 'Ingredient' : 'My notes'}
          initial={editing.text}
          hint={editing.kind === 'ing' ? 'Write it the way you would on a card, e.g. “1/2 tsp smoked paprika”.' : undefined}
          onClose={() => setEditing(null)}
          onSave={saveEdit}
          onDelete={editing.kind === 'notes' ? undefined : deleteEdit}
        />
      )}
    </div>
  )
}
