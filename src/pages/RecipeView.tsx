import { useEffect, useState } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { addToNextOpenNight, parseDay } from '../lib/planRepo'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { displayIngredient } from '../lib/ingredients'
import { annotateStep } from '../lib/cookText'
import { useRecipe, useRecipeActions } from '../lib/useRecipes'
import { COURSES, formatMinutes, totalTime, type Ingredient, type Nutrition, type Step } from '../lib/types'

export default function RecipeView() {
  const { id } = useParams()
  const recipe = useRecipe(id)
  const { patch, remove } = useRecipeActions()
  const nav = useNavigate()
  const [servings, setServings] = useState<number | null>(null)
  const [tab, setTab] = useState<'ingredients' | 'steps'>('ingredients')
  const [search] = useSearchParams()
  const justImported = search.get('imported') === '1'
  const [added, setAdded] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [removedIng, setRemovedIng] = useState<{ ing: Ingredient; at: number } | null>(null)
  useEffect(() => {
    if (!removedIng) return
    const t = setTimeout(() => setRemovedIng(null), 6000)
    return () => clearTimeout(t)
  }, [removedIng])
  useEffect(() => {
    if (!added) return
    const t = setTimeout(() => setAdded(null), 6000)
    return () => clearTimeout(t)
  }, [added])

  if (recipe === undefined) return <div className="page"><div className="hero skeleton" /></div>
  if (recipe === null)
    return (
      <div className="page empty">
        <h2>Recipe not found</h2>
        <Link className="btn" to="/recipes">Back to recipes</Link>
      </div>
    )

  const base = recipe.servings || 0
  const current = servings ?? base
  const factor = base && current ? current / base : 1
  const t = totalTime(recipe)
  const course = COURSES.find((c) => c.id === recipe.course)?.label

  return (
    <div className="page recipe">
      <div className="hero">
        <Photo src={recipe.photoUrl} title={recipe.title} />
        <div className="hero-bar">
          <button className="round-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/recipes'))} aria-label="Back">
            <Icon name="back" />
          </button>
          <div className="hero-actions">
            {recipe.steps.length > 0 && (
              <Link className="cook-top" to={`/recipes/${recipe.id}/cook${current && current !== base ? `?servings=${current}` : ''}`}>
                <Icon name="chef" size={18} /> Start cooking
              </Link>
            )}
            <button
              className={`round-btn ${recipe.favorite ? 'heart-on' : ''}`}
              onClick={() => patch(recipe, { favorite: !recipe.favorite })}
              aria-label="Favorite"
            >
              <Icon name="heart" fill={recipe.favorite} />
            </button>
            <Link className="round-btn" to={`/recipes/${recipe.id}/edit`} aria-label="Edit recipe">
              <Icon name="edit" />
            </Link>
          </div>
        </div>
      </div>

      <div className="sheet">
        <div className="title-row">
          {course && <span className="pill pill-green">{course}</span>}
          {recipe.tags.map((t) => <span key={t} className="pill">{t}</span>)}
        </div>
        {justImported && (
          <p className="imported-note">
            <Icon name="sparkle" size={16} /> Imported! Give it a quick look, and tap <Icon name="edit" size={14} /> if anything needs fixing.
          </p>
        )}
        {recipe.toTry && (
          <div className="try-note">
            <span><Icon name="sparkle" size={16} /> <b>To try.</b> Basil will plan one new recipe a week. Once you cook it and like it, it moves into your recipes.</span>
            <div>
              <button className="btn" onClick={() => patch(recipe, { toTry: false })}>Keep it now</button>
              <button className="btn" onClick={async () => { if (confirm('Remove this recipe from Basil?')) { await remove(recipe.id); nav('/recipes') } }}>Not for me</button>
            </div>
          </div>
        )}
        <h1>{recipe.title}</h1>
        {recipe.description && <p className="lede">{recipe.description}</p>}

        <div className="stats">
          {t ? <Stat icon="clock" value={formatMinutes(t)} label={recipe.prepMinutes ? `${recipe.prepMinutes} min prep` : 'Total'} /> : null}
          {base ? (
            <div className="stat servings">
              <div className="stepper">
                <button onClick={() => setServings(Math.max(1, current - 1))} aria-label="Fewer servings"><Icon name="minus" size={16} /></button>
                <strong>{current}</strong>
                <button onClick={() => setServings(current + 1)} aria-label="More servings"><Icon name="plus" size={16} /></button>
              </div>
              <span>servings</span>
            </div>
          ) : null}
          <div className="stat">
            <Stars value={recipe.rating} onChange={(n) => patch(recipe, { rating: n === recipe.rating ? 0 : n })} />
            <span>{recipe.timesCooked ? `cooked ${recipe.timesCooked}×` : 'not cooked yet'}</span>
          </div>
        </div>

        <div className="recipe-actions">
          <button
            className="btn cook-btn"
            disabled={adding}
            onClick={async () => {
              setAdding(true)
              try { setAdded(await addToNextOpenNight(recipe.id)) } catch (e: any) { alert(`Couldn’t add it: ${e?.message ?? e}`) }
              setAdding(false)
            }}
          >
            <Icon name="calendar" size={18} /> Add to menu
          </button>
        </div>
        {removedIng && (
          <div className="toast" role="status">
            <span><Icon name="check" size={16} /> Removed {removedIng.ing.name}</span>
            <button
              onClick={() => {
                const list = [...recipe.ingredients]
                list.splice(Math.min(removedIng.at, list.length), 0, removedIng.ing)
                patch(recipe, { ingredients: list })
                setRemovedIng(null)
              }}
            >
              Undo
            </button>
          </div>
        )}
        {added && (
          <div className="toast" role="status">
            <span><Icon name="check" size={16} /> Added to {parseDay(added).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            <Link to="/">See plan</Link>
          </div>
        )}

        <div className="seg show-mobile-flex">
          <button className={tab === 'ingredients' ? 'on' : ''} onClick={() => setTab('ingredients')}>Ingredients</button>
          <button className={tab === 'steps' ? 'on' : ''} onClick={() => setTab('steps')}>Steps</button>
        </div>

        <div className="cols">
          <section className={`col-ing ${tab === 'ingredients' ? 'tab-on' : ''}`}>
            <h2>Ingredients <small>{recipe.ingredients.length} items</small></h2>
            <Grouped items={recipe.ingredients} render={(i: Ingredient) => {
              const d = displayIngredient(i, factor)
              return (
                <li key={i.id} className="ing">
                  <span className="amt">{d.amount}</span>
                  <span className="ing-text">{d.text}</span>
                  <button
                    className="ing-x"
                    aria-label={`Remove ${i.name} from this recipe`}
                    onClick={() => {
                      const at = recipe.ingredients.findIndex((x) => x.id === i.id)
                      setRemovedIng({ ing: i, at })
                      patch(recipe, { ingredients: recipe.ingredients.filter((x) => x.id !== i.id) })
                    }}
                  >
                    <Icon name="x" size={15} />
                  </button>
                </li>
              )
            }} />
          </section>
          <section className={`col-steps ${tab === 'steps' ? 'tab-on' : ''}`}>
            <h2>Steps</h2>
            <SortableSteps
              steps={recipe.steps}
              onReorder={(steps) => patch(recipe, { steps })}
              render={(s: Step) => annotateStep(s.text, recipe.ingredients, factor).map((p, j) => (p.amount ? <b key={j} className="step-amt">{p.text}</b> : <span key={j}>{p.text}</span>))}
            />
          </section>
        </div>

        {recipe.notes && (
          <section className="notes">
            <h2>My notes</h2>
            <p>{recipe.notes}</p>
          </section>
        )}
        {recipe.nutrition && <NutritionRow n={recipe.nutrition} />}
        {recipe.sourceUrl && (
          <a className="source" href={recipe.sourceUrl} target="_blank" rel="noreferrer">
            <Icon name="external" size={16} /> {recipe.sourceName || new URL(recipe.sourceUrl).hostname.replace(/^www\./, '')}
          </a>
        )}
      </div>
    </div>
  )
}

function Grouped<T extends { section?: string; id: string }>({ items, render, ordered }: { items: T[]; render: (x: T, n: number) => React.ReactNode; ordered?: boolean }) {
  const groups: { section?: string; items: T[] }[] = []
  for (const it of items) {
    const g = groups[groups.length - 1]
    if (g && g.section === it.section) g.items.push(it)
    else groups.push({ section: it.section, items: [it] })
  }
  let n = 0
  const List = ordered ? 'ol' : 'ul'
  return (
    <>
      {groups.map((g, gi) => (
        <div key={gi} className="group">
          {g.section && <h3>{g.section}</h3>}
          <List>{g.items.map((x) => render(x, n++))}</List>
        </div>
      ))}
    </>
  )
}

/** Steps you can drag into a new order (by the handle); the new order is saved to the recipe. */
function SortableSteps({ steps, onReorder, render }: { steps: Step[]; onReorder: (s: Step[]) => void; render: (s: Step) => React.ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return
    const from = steps.findIndex((s) => s.id === e.active.id)
    const to = steps.findIndex((s) => s.id === e.over!.id)
    const next = arrayMove(steps, from, to)
    // a moved step joins the section it lands in
    const near = next[to - 1] ?? next[to + 1]
    next[to] = { ...next[to], section: near?.section }
    navigator.vibrate?.(10)
    onReorder(next)
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <ol className="sortable-steps">
          {steps.map((s, n) => (
            <SortableStep key={s.id} step={s} n={n} heading={s.section && s.section !== steps[n - 1]?.section ? s.section : undefined}>
              {render(s)}
            </SortableStep>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function SortableStep({ step, n, heading, children }: { step: Step; n: number; heading?: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: step.id })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`step-wrap${isDragging ? ' is-dragging' : ''}`}>
      {heading && <h3 className="step-section">{heading}</h3>}
      <div className="step">
        <span className="num">{n + 1}</span>
        <p>{children}</p>
        <button ref={setActivatorNodeRef} className="step-grip" {...attributes} {...listeners} aria-label={`Move step ${n + 1}`} title="Drag to reorder">
          <Icon name="grip" size={18} />
        </button>
      </div>
    </li>
  )
}

function Stat({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <div className="stat">
      <strong><Icon name={icon} size={16} /> {value}</strong>
      <span>{label}</span>
    </div>
  )
}

export function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <div className="stars" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} role="radio" aria-checked={value === n} className={n <= value ? 'on' : ''} onClick={() => onChange?.(n)} aria-label={`${n} stars`}>
          <Icon name="star" size={18} fill={n <= value} />
        </button>
      ))}
    </div>
  )
}

function NutritionRow({ n }: { n: Nutrition }) {
  const items: [string, string | undefined][] = [
    ['Calories', n.calories], ['Protein', n.protein], ['Carbs', n.carbohydrate], ['Fat', n.fat], ['Fiber', n.fiber], ['Sugar', n.sugar], ['Sodium', n.sodium],
  ]
  const shown = items.filter(([, v]) => v)
  if (!shown.length) return null
  return (
    <section className="nutrition">
      <h2>Nutrition <small>per serving</small></h2>
      <div className="nut-grid">
        {shown.map(([k, v]) => (
          <div key={k}><strong>{v}</strong><span>{k}</span></div>
        ))}
      </div>
    </section>
  )
}
