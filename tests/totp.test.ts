import { describe, expect, it } from 'vitest'
import { base32Decode, base32Encode, newSecret, otpauthUrl, totp, verifyTotp } from '@/lib/totp'

// RFC 6238 test secret "12345678901234567890" (SHA-1).
const RFC_SECRET = base32Encode(new TextEncoder().encode('12345678901234567890'))

describe('TOTP (RFC 6238)', () => {
  it('matches the RFC test vectors (last 6 digits)', async () => {
    expect(await totp(RFC_SECRET, 59_000)).toBe('287082')
    expect(await totp(RFC_SECRET, 1_111_111_109_000)).toBe('081804')
    expect(await totp(RFC_SECRET, 1_234_567_890_000)).toBe('005924')
  })

  it('round-trips base32', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(20))
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes)
  })

  it('accepts the current code and the one before, rejects others', async () => {
    const s = newSecret()
    const now = 1_800_000_000_000
    expect(await verifyTotp(s, await totp(s, now), now)).toBe(true)
    expect(await verifyTotp(s, await totp(s, now - 30_000), now)).toBe(true)
    expect(await verifyTotp(s, await totp(s, now - 120_000), now)).toBe(false)
    expect(await verifyTotp(s, 'abcdef', now)).toBe(false)
  })

  it('builds an otpauth link authenticator apps understand', () => {
    expect(otpauthUrl('ABC', 'a@b.co')).toMatch(/^otpauth:\/\/totp\/ClientDesk:a%40b\.co\?secret=ABC&issuer=ClientDesk/)
  })
})
