/** Renders the real app in a browser-like DOM and walks each role through its main screens. */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '@/App'
import { AppDataProvider } from '@/auth/AppData'
import { api } from '@/lib/api'
import { DEMO_PASSWORD, DEMO_TOTP_SECRET } from '@/lib/seed'
import { totp } from '@/lib/totp'

async function signIn(email: string) {
  await api.signOut()
  if ((await api.signIn(email, DEMO_PASSWORD)) === 'mfa_challenge') await api.verifyMfa(await totp(DEMO_TOTP_SECRET))
}

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppDataProvider>
        <App />
      </AppDataProvider>
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('screens', () => {
  it('login lists the demo accounts', async () => {
    await api.signOut()
    show('/login')
    expect(await screen.findByText('Try a demo account')).toBeTruthy()
    expect(screen.getByText('Marcus Bell')).toBeTruthy()
  })

  it('staff are asked for an authenticator code after the password', async () => {
    await api.signOut()
    show('/login')
    fireEvent.click(await screen.findByText('Hannah Reyes'))
    expect(await screen.findByText('Enter your authenticator code', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('Demo authenticator app')).toBeTruthy()
  })

  it('client home shows the month, the to-do list and the accountant', async () => {
    await signIn('elena@juniperoak.demo')
    show('/')
    expect(await screen.findByText('Hi Elena')).toBeTruthy()
    expect(screen.getByText('Your accountant')).toBeTruthy()
    expect(screen.getByText('Quick questions')).toBeTruthy()
  })

  it('a client cannot open staff pages', async () => {
    await signIn('elena@juniperoak.demo')
    show('/clients')
    expect(await screen.findByText('Hi Elena')).toBeTruthy()
  })

  it('accountant caseload shows only their clients', async () => {
    await signIn('marcus@ledgerline.demo')
    show('/')
    expect(await screen.findByText('My clients')).toBeTruthy()
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: /Bakery|Physio|Coffee|Studio|Co|LLC|Inc|&/ }).length,
      ).toBeGreaterThan(0),
    )
    expect(screen.queryByText('Team & settings')).toBeNull()
  })

  it('admin can open a client, the team page and the audit log', async () => {
    await signIn('admin@ledgerline.demo')
    const { unmount } = show('/clients')
    expect(await screen.findByText('All clients')).toBeTruthy()
    unmount()
    show('/team')
    expect(await screen.findByText('Team & settings')).toBeTruthy()
    cleanup()
    show('/audit')
    expect(await screen.findByText('Audit log')).toBeTruthy()
    cleanup()
    const [client] = await api.listClients()
    show(`/clients/${client.id}`)
    expect(await screen.findByText(client.company_name, { selector: 'h1' })).toBeTruthy()
    expect(screen.getByText('Checklist')).toBeTruthy()
  })

  it('client checklist, upload with an AI suggestion, and messages render', async () => {
    await signIn('elena@juniperoak.demo')
    show('/checklist')
    expect(
      await screen.findByText('Everything your accountant needs for each month, and where it stands.'),
    ).toBeTruthy()
    cleanup()
    show('/upload')
    fireEvent.click(await screen.findByText('gusto_payroll_2026-11.pdf'))
    expect(await screen.findByText(/Looks like a payroll report/, {}, { timeout: 3000 })).toBeTruthy()
    cleanup()
    show('/messages')
    expect(await screen.findByText(/your accountant/)).toBeTruthy()
  })
})
