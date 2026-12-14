import type { Role } from './types'

/** Where each role lands after sign-in. */
export const homeFor = (r: Role) => (r === 'client' ? '/home' : '/clients')

/** Full link to an invite, for the admin to copy and send. */
export function inviteUrl(token: string) {
  const { origin, pathname } = window.location
  return import.meta.env.VITE_ROUTER === 'hash' ? `${origin}${pathname}#/invite/${token}` : `${origin}/invite/${token}`
}
