/**
 * The Alexa request pipeline. Every request goes through the same checks, in order:
 *   1. it's genuinely from Amazon (signature + certificate + fresh timestamp)  -> else 400
 *   2. it's for Basil's own skill (skill id matches ALEXA_SKILL_ID)            -> else 400
 *   3. it's from an Amazon account Taryn has allowed                            -> else a spoken "not allowed"
 *   4. it hasn't been handled already (request id recorded once)                -> else nothing is added twice
 * and only then reaches a command in intents/.
 */
import type { BasilStore } from './db.js'
import { checkAccess } from './access.js'
import { intents, LAUNCH_PROMPT } from './intents/index.js'
import { ask, say, silent, type AlexaReply } from './response.js'
import { VerifyError } from './verify.js'

export interface AlexaDeps {
  verify(headers: Headers, body: string, timestamp: string | undefined): Promise<void>
  store(): BasilStore
  skillId: string | undefined
  timeZone: string
  now?: () => Date
  log?: (...a: unknown[]) => void
}

interface Envelope {
  session?: { application?: { applicationId?: string }; user?: { userId?: string } }
  context?: { System?: { application?: { applicationId?: string }; user?: { userId?: string } } }
  request?: {
    type?: string
    requestId?: string
    timestamp?: string
    intent?: { name?: string; slots?: Record<string, { value?: string }> }
  }
}

const reply = (body: AlexaReply) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json;charset=UTF-8' } })
const reject = (why: string) => new Response(JSON.stringify({ error: why }), { status: 400, headers: { 'content-type': 'application/json' } })

export const NOT_ALLOWED =
  'This Alexa account isn’t allowed to use Basil yet. If it’s yours, open the Basil app, tap Alexa at the bottom of the Recipes page, and allow it.'
export const FAILED = 'Sorry, Basil had a problem, so nothing was added. Please try again in a minute.'

function dayIn(timeZone: string, d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export async function handleAlexa(req: Request, deps: AlexaDeps): Promise<Response> {
  const log = deps.log ?? console.log
  if (req.method !== 'POST') return new Response('Basil’s Alexa endpoint is running.', { status: 200 })
  const body = await req.text()
  let env: Envelope
  try {
    env = JSON.parse(body)
  } catch {
    return reject('bad json')
  }

  // 1. from Amazon?
  try {
    await deps.verify(req.headers, body, env.request?.timestamp)
  } catch (e) {
    log('alexa: rejected', e instanceof VerifyError ? e.message : e)
    return reject('request could not be verified')
  }
  // 2. for Basil's skill?
  const appId = env.context?.System?.application?.applicationId ?? env.session?.application?.applicationId
  if (!deps.skillId) {
    log('alexa: ALEXA_SKILL_ID is not set')
    return reject('skill not configured')
  }
  if (appId !== deps.skillId) return reject('wrong skill')

  const type = env.request?.type
  if (type === 'SessionEndedRequest') return reply(silent())

  let store: BasilStore
  try {
    store = deps.store()
  } catch (e) {
    log('alexa: store', e)
    return reply(say(FAILED))
  }
  const requestId = env.request?.requestId
  let claimed = false
  try {
    // 3. an allowed account?
    const userId = env.context?.System?.user?.userId ?? env.session?.user?.userId
    const access = await checkAccess(store, userId)
    if (access !== 'allowed') return reply(say(NOT_ALLOWED))

    // 4. not a repeat of a request we've already handled?
    if (!requestId) return reject('missing request id')
    if (!(await store.claimRequest(requestId))) return reply(say('That’s already done.'))
    claimed = true

    if (type === 'LaunchRequest') return reply(ask(LAUNCH_PROMPT, 'You can say, add milk and eggs.'))
    if (type === 'IntentRequest') {
      const name = env.request?.intent?.name ?? ''
      const handler = intents[name] ?? intents['AMAZON.FallbackIntent']
      const now = deps.now?.() ?? new Date()
      const slots = env.request?.intent?.slots ?? {}
      return reply(
        await handler({ store, now, today: dayIn(deps.timeZone, now), addDays, slot: (n) => slots[n]?.value?.trim() || undefined }),
      )
    }
    return reply(silent())
  } catch (e) {
    log('alexa: failed', e)
    // let her simply say it again
    if (claimed && requestId) await store.releaseRequest(requestId)
    return reply(say(FAILED))
  }
}
