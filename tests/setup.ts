import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'

// jsdom's crypto has no `subtle`; TOTP needs HMAC-SHA1.
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
if (!window.matchMedia)
  window.matchMedia = (q: string) =>
    ({
      matches: false,
      media: q,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList
Element.prototype.scrollIntoView ??= function () {}
URL.createObjectURL = () => 'blob:test'
