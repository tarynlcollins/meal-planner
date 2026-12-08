import { Icon } from '../components/Icon'
import { useKv } from '../lib/useKv'

/** Same shape the Alexa endpoint keeps (api/_alexa/access.ts). */
type Account = { userId: string; at: string; label?: string }
type Access = { allowed?: Account[]; pending?: Account[]; blocked?: Account[] }

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
// last few characters, so two accounts can be told apart
const tail = (id: string) => `…${id.slice(-6)}`

export default function AlexaSettings() {
  const [access, setAccess, ready] = useKv<Access>('alexaAccess', {})
  const allowed = access.allowed ?? []
  const pending = access.pending ?? []
  const blocked = access.blocked ?? []
  const without = (list: Account[], a: Account) => list.filter((x) => x.userId !== a.userId)

  const allow = (a: Account) =>
    setAccess({ ...access, pending: without(pending, a), blocked: without(blocked, a), allowed: [...without(allowed, a), { ...a, label: a.label ?? 'My Alexa', at: new Date().toISOString() }] })
  const block = (a: Account) =>
    setAccess({ ...access, pending: without(pending, a), allowed: without(allowed, a), blocked: [...without(blocked, a), { ...a, at: new Date().toISOString() }] })
  const unblock = (a: Account) => setAccess({ ...access, blocked: without(blocked, a) })

  return (
    <div className="page add alexa">
      <header className="add-head">
        <button className="round-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>
        <h1>Alexa</h1>
      </header>
      <section className="alexa-box">
        <p>Say <strong>“Alexa, ask my basil to add milk and eggs.”</strong> The items show up on your Groceries list, marked “Added with Alexa”.</p>
        <p className="muted">Only Amazon accounts you allow here can use Basil. Anyone else is turned away and nothing is added.</p>
      </section>

      {ready && pending.length > 0 && (
        <section className="alexa-box">
          <h3>Waiting for your OK</h3>
          <p className="muted">Only allow one if you just tried Basil yourself at that time.</p>
          <ul className="alexa-list">
            {pending.map((a) => (
              <li key={a.userId}>
                <div><strong>Alexa account {tail(a.userId)}</strong><span>Asked {when(a.at)}</span></div>
                <button className="btn btn-primary" onClick={() => allow(a)}>Allow</button>
                <button className="btn" onClick={() => block(a)}>Block</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="alexa-box">
        <h3>Allowed</h3>
        {ready && allowed.length === 0 && <p className="muted">None yet. Say “Alexa, open my basil” once, then come back here to allow it.</p>}
        <ul className="alexa-list">
          {allowed.map((a) => (
            <li key={a.userId}>
              <div><strong>{a.label ?? 'Alexa'} {tail(a.userId)}</strong><span>Allowed {when(a.at)}</span></div>
              <button className="btn" onClick={() => block(a)}>Remove</button>
            </li>
          ))}
        </ul>
      </section>

      {blocked.length > 0 && (
        <section className="alexa-box">
          <h3>Blocked</h3>
          <ul className="alexa-list">
            {blocked.map((a) => (
              <li key={a.userId}>
                <div><strong>Alexa account {tail(a.userId)}</strong><span>Blocked {when(a.at)}</span></div>
                <button className="btn" onClick={() => unblock(a)}>Unblock</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
