import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { ingredientsToText, parseIngredientBlock, parseStepBlock, stepsToText } from '../lib/ingredients'
import { repo } from '../lib/repo'
import { useRecipe, useRecipeActions } from '../lib/useRecipes'
import { COURSES, type Course, type Recipe, type RecipeDraft } from '../lib/types'

interface Form {
  title: string
  description: string
  photoUrl: string
  course: Course | ''
  tags: string
  servings: string
  prepMinutes: string
  cookMinutes: string
  sourceUrl: string
  ingredients: string
  steps: string
  notes: string
}

const EMPTY: Form = {
  title: '', description: '', photoUrl: '', course: 'dinner', tags: '', servings: '4',
  prepMinutes: '', cookMinutes: '', sourceUrl: '', ingredients: '', steps: '', notes: '',
}

function toForm(r: Recipe): Form {
  return {
    title: r.title,
    description: r.description ?? '',
    photoUrl: r.photoUrl ?? '',
    course: r.course ?? '',
    tags: r.tags.join(', '),
    servings: r.servings ? String(r.servings) : '',
    prepMinutes: r.prepMinutes ? String(r.prepMinutes) : '',
    cookMinutes: r.cookMinutes ? String(r.cookMinutes) : '',
    sourceUrl: r.sourceUrl ?? '',
    ingredients: ingredientsToText(r.ingredients),
    steps: stepsToText(r.steps),
    notes: r.notes ?? '',
  }
}

const num = (s: string) => {
  const n = parseFloat(s)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export default function RecipeEdit() {
  const { id } = useParams()
  const isNew = !id
  const existing = useRecipe(id)
  const { save, remove } = useRecipeActions()
  const nav = useNavigate()
  const [f, setF] = useState<Form>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const prefill = (useLocation().state as { prefill?: Partial<Recipe> } | null)?.prefill

  useEffect(() => {
    if (existing) setF(toForm(existing))
    else if (isNew && prefill)
      setF({
        ...EMPTY,
        title: prefill.title ?? '',
        description: prefill.description ?? '',
        photoUrl: prefill.photoUrl ?? '',
        sourceUrl: prefill.sourceUrl ?? '',
        servings: prefill.servings ? String(prefill.servings) : EMPTY.servings,
        prepMinutes: prefill.prepMinutes ? String(prefill.prepMinutes) : '',
        cookMinutes: prefill.cookMinutes ? String(prefill.cookMinutes) : '',
        ingredients: prefill.ingredients ? ingredientsToText(prefill.ingredients) : '',
        steps: prefill.steps ? stepsToText(prefill.steps) : '',
      })
  }, [existing])

  const set = <K extends keyof Form>(k: K) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))

  async function onPhoto(file?: File) {
    if (!file) return
    setBusy(true)
    try {
      const url = await repo.uploadPhoto(file)
      setF((p) => ({ ...p, photoUrl: url }))
    } catch (e: any) {
      setErr(e.message ?? 'Photo upload failed')
    } finally {
      setBusy(false)
    }
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Give the recipe a name')
    setBusy(true)
    setErr('')
    const draft: RecipeDraft = {
      // keep anything the form doesn't show (cook history, import ids…)
      ...(existing ?? { source: prefill?.sourceUrl ? 'link' : 'manual', rating: 0, favorite: false, timesCooked: 0 }),
      id: existing?.id,
      title: f.title.trim(),
      description: f.description.trim() || undefined,
      photoUrl: f.photoUrl.trim() || undefined,
      course: f.course || undefined,
      tags: f.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
      servings: num(f.servings),
      prepMinutes: num(f.prepMinutes),
      cookMinutes: num(f.cookMinutes),
      totalMinutes: undefined,
      sourceUrl: f.sourceUrl.trim() || undefined,
      ingredients: parseIngredientBlock(f.ingredients),
      steps: parseStepBlock(f.steps),
      notes: f.notes.trim() || undefined,
    }
    try {
      const saved = await save(draft)
      nav(`/recipes/${saved.id}`, { replace: true })
    } catch (e: any) {
      setErr(e.message ?? 'Could not save')
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!existing) return
    setBusy(true)
    await remove(existing.id)
    nav('/recipes', { replace: true })
  }

  if (!isNew && existing === undefined) return <div className="page"><div className="hero skeleton" /></div>

  return (
    <form className="page edit" onSubmit={onSave}>
      <header className="edit-head">
        <button type="button" className="round-btn" onClick={() => nav(-1)} aria-label="Cancel">
          <Icon name="x" />
        </button>
        <h1>{isNew ? 'New recipe' : 'Edit recipe'}</h1>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </header>

      {err && <p className="error">{err}</p>}

      <div className="edit-grid">
        <div className="edit-side">
          <button type="button" className="photo-pick" onClick={() => fileRef.current?.click()}>
            {f.photoUrl ? <Photo src={f.photoUrl} title={f.title} /> : (
              <div className="photo-empty"><Icon name="camera" size={32} /><span>Add a photo</span></div>
            )}
            {f.photoUrl && <span className="photo-change"><Icon name="camera" size={16} /> Change</span>}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <label className="field">
            <span>…or paste a photo link</span>
            <input value={f.photoUrl.startsWith('data:') ? '' : f.photoUrl} onChange={set('photoUrl')} placeholder="https://" inputMode="url" />
          </label>

          <div className="row3">
            <label className="field"><span>Serves</span><input value={f.servings} onChange={set('servings')} inputMode="numeric" /></label>
            <label className="field"><span>Prep (min)</span><input value={f.prepMinutes} onChange={set('prepMinutes')} inputMode="numeric" /></label>
            <label className="field"><span>Cook (min)</span><input value={f.cookMinutes} onChange={set('cookMinutes')} inputMode="numeric" /></label>
          </div>
          <label className="field">
            <span>Meal</span>
            <select value={f.course} onChange={set('course')}>
              <option value="">—</option>
              {COURSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="field"><span>Tags</span><input value={f.tags} onChange={set('tags')} placeholder="quick, chicken, kid friendly" /></label>
          <label className="field"><span>Original recipe link</span><input value={f.sourceUrl} onChange={set('sourceUrl')} placeholder="https://" inputMode="url" /></label>
        </div>

        <div className="edit-main">
          <label className="field big"><span>Recipe name</span><input value={f.title} onChange={set('title')} placeholder="Grandma's lasagna" autoFocus={isNew} /></label>
          <label className="field"><span>Short description</span><input value={f.description} onChange={set('description')} placeholder="Optional" /></label>
          <label className="field">
            <span>Ingredients <em>one per line · end a line with “:” to start a section</em></span>
            <textarea rows={10} value={f.ingredients} onChange={set('ingredients')} placeholder={'2 cups flour\n1/2 tsp salt\n\nFor the glaze:\n1 cup powdered sugar'} />
          </label>
          <label className="field">
            <span>Steps <em>one per line</em></span>
            <textarea rows={10} value={f.steps} onChange={set('steps')} placeholder={'Heat the oven to 350°F.\nMix the dry ingredients.'} />
          </label>
          <label className="field"><span>My notes</span><textarea rows={3} value={f.notes} onChange={set('notes')} placeholder="Tweaks, swaps, what the kids thought…" /></label>

          {!isNew && (
            <div className="danger">
              {confirmDelete ? (
                <>
                  <span>Delete this recipe for good?</span>
                  <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>Keep it</button>
                  <button type="button" className="btn btn-danger" onClick={onDelete}>Delete</button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost-danger" onClick={() => setConfirmDelete(true)}>
                  <Icon name="trash" size={16} /> Delete recipe
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </form>
  )
}
