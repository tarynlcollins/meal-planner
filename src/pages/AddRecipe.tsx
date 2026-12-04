import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { clipperCode, fetchRecipeFromUrl, firstUrl, ImportError, keepPhoto, recipeFromClip } from '../lib/importer'
import { parsePlanToEatCsv, type PlanToEatRecipe } from '../lib/plantoeat'
import { recipeFromText } from '../lib/pasteText'
import { repo } from '../lib/repo'
import { isDemo } from '../lib/supabase'
import { useRecipeActions, useRecipes } from '../lib/useRecipes'

export default function AddRecipe() {
  const [params] = useSearchParams()
  const shared = firstUrl([params.get('url'), params.get('text'), params.get('title')].filter(Boolean).join(' '))
  const [failedUrl, setFailedUrl] = useState<string>()

  return (
    <div className="page add">
      <header className="add-head">
        <button className="round-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>
        <h1>Add a recipe</h1>
      </header>
      <LinkImport initialUrl={shared} onFail={(u) => setFailedUrl(u)} />
      <PasteText linkFromFailure={failedUrl} />
      <div className="add-grid">
        <Link to="/recipes/new" className="add-option">
          <span className="add-icon"><Icon name="edit" size={22} /></span>
          <div><h3>Type it in</h3><p>Grandma's card, a cookbook, your own creation.</p></div>
        </Link>
        <PlanToEatImport />
      </div>
      <Clipper />
    </div>
  )
}

/* ---------------- paste the recipe text ---------------- */

function PasteText({ linkFromFailure }: { linkFromFailure?: string }) {
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [err, setErr] = useState('')
  const nav = useNavigate()
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (linkFromFailure) {
      setLink(linkFromFailure)
    }
  }, [linkFromFailure])

  function read() {
    const r = recipeFromText(text, link.trim() || undefined)
    if (!r.ingredients?.length && !r.steps?.length) {
      setErr('Couldn’t spot ingredients or steps in that text. Try copying from the recipe’s name down to the end of the steps.')
      return
    }
    nav('/recipes/new', { state: { prefill: r } })
  }

  return (
    <section className="paste-card" id="paste-text" ref={ref}>
      <div className="paste-head">
        <span className="add-icon"><Icon name="book" size={22} /></span>
        <div>
          <h2>Paste the recipe text</h2>
          <p>For sites that won’t share their link. On the recipe page, select from the recipe name down to the last step, copy, and paste here.</p>
        </div>
      </div>
      <textarea
        rows={6}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setErr('')
        }}
        placeholder={'Creamy Tuscan Chicken\nServes 4\nIngredients\n2 chicken breasts\n…\nInstructions\n1. Season the chicken…'}
        aria-label="Recipe text"
      />
      <div className="paste-row">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Recipe link (optional)" inputMode="url" aria-label="Recipe link" />
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              const t = await navigator.clipboard.readText()
              if (t) setText(t)
            } catch {
              /* she can long-press and paste instead */
            }
          }}
        >
          Paste
        </button>
        <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={read}>Read recipe</button>
      </div>
      {err && <p className="error">{err}</p>}
    </section>
  )
}

/* ---------------- "Save to Basil" browser button ---------------- */

function Clipper() {
  const ref = useRef<HTMLAnchorElement>(null)
  const code = clipperCode(location.origin)
  const [copied, setCopied] = useState(false)
  // React won't render javascript: links itself, so set it directly
  useEffect(() => ref.current?.setAttribute('href', code), [code])
  return (
    <details className="clipper" id="save-button">
      <summary>
        <h2>Optional: a “Save to Basil” browser button</h2>
      </summary>
      <p>
        Some sites don’t let apps read their pages. For those, use this button from the recipe page itself. It works on any site,
        because it uses the page your own browser already opened.
      </p>
      <div className="clip-ways">
        <div>
          <h3>On a computer</h3>
          <p>Drag this green button up to your bookmarks bar. On a recipe page, click it.</p>
          <a ref={ref} className="btn btn-primary clip-btn" onClick={(e) => e.preventDefault()} draggable>
            <Icon name="plus" size={16} /> Save to Basil
          </a>
        </div>
        <div>
          <h3>On iPhone (Safari)</h3>
          <ol>
            <li>
              <button
                className="inline-link as-button"
                onClick={async () => {
                  await navigator.clipboard.writeText(code)
                  setCopied(true)
                }}
              >
                {copied ? 'Copied ✓' : 'Copy the button code'}
              </button>
            </li>
            <li>Bookmark any page (Share › Add Bookmark), name it <b>Save to Basil</b>.</li>
            <li>Open Bookmarks, tap <b>Edit</b>, tap that bookmark, and replace its address with the copied code.</li>
            <li>On a recipe page, tap the address bar, type <b>Save</b>, and tap the bookmark.</li>
          </ol>
        </div>
      </div>
    </details>
  )
}

/* ---------------- paste a link ---------------- */

function LinkImport({ initialUrl, onFail }: { initialUrl?: string; onFail: (url: string) => void }) {
  const [url, setUrl] = useState(initialUrl ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ImportError | null>(null)
  const { recipes } = useRecipes()
  const { save } = useRecipeActions()
  const nav = useNavigate()
  const started = useRef(false)

  async function go(raw = url) {
    const link = firstUrl(raw) ?? raw.trim()
    if (!link) return
    const clean = link.replace(/[?#].*$/, '')
    const dupe = recipes?.find((r) => r.externalId === clean || r.sourceUrl === link)
    if (dupe) return nav(`/recipes/${dupe.id}`)
    setBusy(true)
    setErr(null)
    try {
      const draft = await fetchRecipeFromUrl(link)
      draft.photoUrl = await keepPhoto(draft.photoUrl)
      const saved = await save(draft)
      nav(`/recipes/${saved.id}?imported=1`, { replace: true })
    } catch (e) {
      setErr(e instanceof ImportError ? e : new ImportError('Something went wrong. Please try again.'))
      setBusy(false)
      onFail(link)
    }
  }

  useEffect(() => {
    if (started.current || !recipes) return
    const clip = location.hash.includes('clip=') ? recipeFromClip(location.hash) : undefined
    if (location.hash.includes('clip=')) {
      started.current = true
      history.replaceState(null, '', location.pathname)
      if (!clip) {
        setErr(new ImportError('The Save to Basil button couldn’t read a recipe from that page.'))
        return
      }
      const dupe = recipes.find((r) => r.externalId === clip.externalId)
      if (dupe) {
        nav(`/recipes/${dupe.id}`, { replace: true })
        return
      }
      setBusy(true)
      keepPhoto(clip.photoUrl)
        .then((photoUrl) => save({ ...clip, photoUrl }))
        .then((saved) => nav(`/recipes/${saved.id}?imported=1`, { replace: true }))
        .catch(() => {
          setErr(new ImportError('Couldn’t save that recipe. Please try again.'))
          setBusy(false)
        })
    } else if (initialUrl) {
      started.current = true
      go(initialUrl)
    }
  }, [initialUrl, recipes])

  async function pasteFromClipboard() {
    try {
      const t = await navigator.clipboard.readText()
      if (t) {
        setUrl(t)
        go(t)
      }
    } catch {
      /* clipboard not allowed; she can paste by hand */
    }
  }

  return (
    <section className="link-card">
      <span className="add-icon"><Icon name="link" size={22} /></span>
      <h2>Paste a recipe link</h2>
      <p>From any recipe website. Basil grabs the photo, ingredients and steps.</p>
      <form
        className="link-row"
        onSubmit={(e) => {
          e.preventDefault()
          go()
        }}
      >
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Recipe link" disabled={busy} />
        {url ? (
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : 'Import'}</button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={pasteFromClipboard}>Paste</button>
        )}
      </form>
      {busy && <p className="muted">Reading the recipe…</p>}
      {err && (
        <div className="error">
          {err.message}
          <div className="err-actions">
            <a href="#paste-text" className="inline-link">Paste the recipe text instead ↓</a>
            {err.partial && <Link to="/recipes/new" state={{ prefill: err.partial }} className="inline-link">Fill it in myself</Link>}
          </div>
        </div>
      )}
      {isDemo && <p className="muted">Link import needs the online version of the app.</p>}
    </section>
  )
}

/* ---------------- Plan to Eat export ---------------- */

type Phase = { kind: 'pick' } | { kind: 'preview'; items: PlanToEatRecipe[] } | { kind: 'running'; done: number; total: number } | { kind: 'done'; count: number; failed: string[] }

function PlanToEatImport() {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const { recipes, reload } = useRecipes()
  useEffect(() => {
    if (phase.kind !== 'pick') panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [phase.kind])

  const existing = useMemo(() => new Set(recipes?.filter((r) => r.source === 'plantoeat').map((r) => r.externalId)), [recipes])

  async function onFile(f?: File) {
    if (!f) return
    setErr('')
    try {
      const items = parsePlanToEatCsv(await f.text())
      if (!items.length) return setErr('No recipes found in that file. It should be the CSV from Plan to Eat’s Export Recipes.')
      setPicked(new Set(items.map((it, i) => (it.flaggedDelete || existing.has(it.draft.externalId) ? -1 : i)).filter((i) => i >= 0)))
      setPhase({ kind: 'preview', items })
    } catch {
      setErr('Couldn’t read that file.')
    }
  }

  async function run(items: PlanToEatRecipe[]) {
    const todo = items.filter((_, i) => picked.has(i)).map((it) => it.draft)
    const failed: string[] = []
    let done = 0
    setPhase({ kind: 'running', done, total: todo.length })
    const queue = [...todo]
    const worker = async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        try {
          await repo.save({ ...d, photoUrl: await keepPhoto(d.photoUrl) })
        } catch {
          failed.push(d.title)
        }
        setPhase({ kind: 'running', done: ++done, total: todo.length })
      }
    }
    await Promise.all([worker(), worker(), worker()])
    await reload()
    setPhase({ kind: 'done', count: todo.length - failed.length, failed })
  }

  if (phase.kind === 'pick')
    return (
      <button className="add-option" onClick={() => fileRef.current?.click()}>
        <span className="add-icon pte"><Icon name="book" size={22} /></span>
        <div>
          <h3>Import from Plan to Eat</h3>
          <p>Choose the file from Plan to Eat’s <b>Account › Export Recipes</b>.</p>
          {err && <p className="error">{err}</p>}
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </button>
    )

  if (phase.kind === 'running')
    return (
      <section className="pte-panel" ref={panelRef}>
        <h3>Bringing your recipes over…</h3>
        <div className="progress"><div style={{ width: `${(phase.done / phase.total) * 100}%` }} /></div>
        <p className="muted">{phase.done} of {phase.total} · copying photos too, so keep this screen open</p>
      </section>
    )

  if (phase.kind === 'done')
    return (
      <section className="pte-panel center" ref={panelRef}>
        <div className="empty-emoji">🎉</div>
        <h3>{phase.count} recipes imported</h3>
        {phase.failed.length > 0 && <p className="error">These didn’t make it: {phase.failed.join(', ')}</p>}
        <Link to="/recipes" className="btn btn-primary">See my recipes</Link>
      </section>
    )

  const { items } = phase
  const flagged = items.filter((i) => i.flaggedDelete).length
  const already = items.filter((i) => existing.has(i.draft.externalId)).length
  const toggle = (i: number) => setPicked((p) => {
    const n = new Set(p)
    if (n.has(i)) n.delete(i)
    else n.add(i)
    return n
  })

  return (
    <section className="pte-panel" ref={panelRef}>
      <div className="pte-top">
        <div>
          <h3>{items.length} recipes found</h3>
          <p className="muted">
            {[flagged && `${flagged} tagged “Delete?” left unticked`, already && `${already} already in Basil`].filter(Boolean).join(' · ') || 'Untick any you don’t want.'}
          </p>
        </div>
        <button className="btn btn-primary" disabled={!picked.size} onClick={() => run(items)}>
          Import {picked.size}
        </button>
      </div>
      <ul className="pte-list">
        {items.map((it, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
              <div className="pte-thumb"><Photo src={it.draft.photoUrl} title={it.draft.title} /></div>
              <div className="pte-text">
                <strong>{it.draft.title}</strong>
                <span>
                  {it.draft.ingredients.length} ingredients · {it.draft.steps.length} steps
                  {it.flaggedDelete && <em className="tag-warn">Delete?</em>}
                  {existing.has(it.draft.externalId) && <em className="tag-ok">Already in Basil</em>}
                </span>
              </div>
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}
