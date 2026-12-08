/**
 * Proves a request really came from Amazon's Alexa service, as Amazon requires for
 * skills hosted outside AWS Lambda:
 *  1. the signing-certificate URL points at Amazon's own certificate store,
 *  2. the certificate is current, issued for echo-api.amazon.com and chains to a trusted root,
 *  3. the request body was signed with that certificate (Signature-256, SHA-256 RSA),
 *  4. the request is fresh (timestamp within 150 seconds), so a recorded request can't be replayed later.
 */
import { X509Certificate, verify as cryptoVerify } from 'node:crypto'
import { rootCertificates } from 'node:tls'

export const MAX_AGE_SECONDS = 150

export class VerifyError extends Error {}

/** Step 1: Amazon's rules for the SignatureCertChainUrl header. */
export function checkCertUrl(raw: string | null): URL {
  if (!raw) throw new VerifyError('missing certificate url')
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new VerifyError('bad certificate url')
  }
  // URL() already lowercases the host and resolves "/echo.api/../" style paths
  if (u.protocol !== 'https:') throw new VerifyError('certificate url must be https')
  if (u.hostname !== 's3.amazonaws.com') throw new VerifyError('certificate url host')
  if (!u.pathname.startsWith('/echo.api/')) throw new VerifyError('certificate url path')
  if (u.port && u.port !== '443') throw new VerifyError('certificate url port')
  return u
}

const PEM = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g
const roots = rootCertificates.map((pem) => new X509Certificate(pem))

/** Step 2: the certificate chain is valid now, for the right name, and trusted. Returns the signing certificate. */
export function checkChain(pemChain: string, now = new Date()): X509Certificate {
  const certs = (pemChain.match(PEM) ?? []).map((p) => new X509Certificate(p))
  if (!certs.length) throw new VerifyError('no certificate')
  const leaf = certs[0]
  for (const c of certs) {
    if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new VerifyError('certificate expired or not yet valid')
  }
  const names = (leaf.subjectAltName ?? '').split(/,\s*/)
  if (!names.includes('DNS:echo-api.amazon.com')) throw new VerifyError('certificate is not for echo-api.amazon.com')
  for (let i = 0; i < certs.length - 1; i++) {
    if (!certs[i].checkIssued(certs[i + 1]) || !certs[i].verify(certs[i + 1].publicKey)) throw new VerifyError('broken certificate chain')
  }
  // Trusted once any certificate in the chain is a known root, or was signed by one.
  // (Amazon's chain can include cross-signed roots, so don't only look at the last one.)
  const trusted = certs.some((c) => roots.some((r) => r.fingerprint256 === c.fingerprint256 || (c.checkIssued(r) && c.verify(r.publicKey))))
  if (!trusted) throw new VerifyError('certificate is not from a trusted authority')
  return leaf
}

/** Step 3: the body was signed by that certificate. */
export function checkSignature(body: string, signatureB64: string | null, leaf: X509Certificate) {
  if (!signatureB64) throw new VerifyError('missing signature')
  const ok = cryptoVerify('sha256', Buffer.from(body, 'utf8'), leaf.publicKey, Buffer.from(signatureB64, 'base64'))
  if (!ok) throw new VerifyError('signature does not match')
}

/** Step 4: the request is recent. */
export function checkTimestamp(timestamp: string | undefined, now = Date.now()) {
  const t = Date.parse(timestamp ?? '')
  if (!Number.isFinite(t)) throw new VerifyError('missing timestamp')
  if (Math.abs(now - t) > MAX_AGE_SECONDS * 1000) throw new VerifyError('request is too old')
}

// Certificates rarely change; keep them while this server instance is warm.
const certCache = new Map<string, { leaf: X509Certificate; until: number }>()

/** All of the above. Throws VerifyError when the request must be rejected. */
export async function verifyAlexaRequest(headers: Headers, body: string, timestamp: string | undefined): Promise<void> {
  const url = checkCertUrl(headers.get('signaturecertchainurl'))
  let cached = certCache.get(url.href)
  if (!cached || cached.until < Date.now()) {
    const r = await fetch(url.href)
    if (!r.ok) throw new VerifyError('could not download certificate')
    const leaf = checkChain(await r.text())
    cached = { leaf, until: Math.min(Date.now() + 60 * 60 * 1000, new Date(leaf.validTo).getTime()) }
    certCache.set(url.href, cached)
  }
  checkSignature(body, headers.get('signature-256'), cached.leaf)
  checkTimestamp(timestamp)
}
