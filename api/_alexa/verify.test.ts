import { describe, expect, it } from 'vitest'
import { checkCertUrl, checkTimestamp } from './verify'

describe('certificate url rules', () => {
  it.each([
    'https://s3.amazonaws.com/echo.api/echo-api-cert.pem',
    'https://s3.amazonaws.com:443/echo.api/echo-api-cert.pem',
    'https://s3.amazonaws.com/echo.api/../echo.api/echo-api-cert.pem',
    'https://S3.AMAZONAWS.COM/echo.api/echo-api-cert.pem',
  ])('accepts %s', (u) => expect(() => checkCertUrl(u)).not.toThrow())
  it.each([
    'http://s3.amazonaws.com/echo.api/echo-api-cert.pem',
    'https://notamazon.com/echo.api/echo-api-cert.pem',
    'https://s3.amazonaws.com/EcHo.aPi/echo-api-cert.pem',
    'https://s3.amazonaws.com/invalid.path/echo-api-cert.pem',
    'https://s3.amazonaws.com:563/echo.api/echo-api-cert.pem',
    'https://s3.amazonaws.com/echo.api/../evil/cert.pem',
  ])('rejects %s', (u) => expect(() => checkCertUrl(u)).toThrow())
})

describe('timestamp', () => {
  it('accepts a fresh request and rejects an old one', () => {
    const now = Date.parse('2026-12-08T12:00:00Z')
    expect(() => checkTimestamp('2026-12-08T11:59:00Z', now)).not.toThrow()
    expect(() => checkTimestamp('2026-12-08T11:57:00Z', now)).toThrow()
    expect(() => checkTimestamp(undefined, now)).toThrow()
  })
})

import { readFileSync } from 'node:fs'
import { checkChain } from './verify'

describe('certificate chain', () => {
  // Amazon's real (public) 2023 signing certificate chain
  const pem = readFileSync(new URL('./fixtures/amazon-echo-api-cert-2023.pem', import.meta.url), 'utf8')
  it('accepts Amazon’s chain while it is valid', () => {
    expect(checkChain(pem, new Date('2023-06-01')).subjectAltName).toContain('echo-api.amazon.com')
  })
  it('rejects it once expired', () => {
    expect(() => checkChain(pem, new Date('2026-12-08'))).toThrow(/expired/)
  })
  it('rejects a chain without Amazon’s certificate', () => {
    const withoutLeaf = pem.split('-----END CERTIFICATE-----').slice(1).join('-----END CERTIFICATE-----')
    expect(() => checkChain(withoutLeaf, new Date('2023-06-01'))).toThrow()
  })
})
