// Alexa skill endpoint: https://<your-basil-address>/api/alexa
// The checks and commands live in api/_alexa/ (see handler.ts).
import { supabaseStore } from './_alexa/db.js'
import { handleAlexa } from './_alexa/handler.js'
import { verifyAlexaRequest } from './_alexa/verify.js'

const deps = {
  verify: verifyAlexaRequest,
  store: supabaseStore,
  skillId: process.env.ALEXA_SKILL_ID,
  timeZone: process.env.BASIL_TIME_ZONE || 'America/Los_Angeles',
}

export const config = { maxDuration: 10 }

export async function POST(req: Request) {
  return handleAlexa(req, deps)
}
export async function GET(req: Request) {
  return handleAlexa(req, deps)
}
