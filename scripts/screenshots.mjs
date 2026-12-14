// Takes the case-study screenshots into docs/screenshots/.
// One-time setup: npx playwright install chromium
// Then: npm run screenshots
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const PORT = 5198
const BASE = `http://localhost:${PORT}`
const OUT = 'docs/screenshots'

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'pipe', shell: true })
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && resolve())
  server.on('exit', () => reject(new Error('Vite did not start')))
  setTimeout(() => reject(new Error('Vite did not start in 30s')), 30_000)
})

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch()

// Signs in with a demo account. Staff accounts pass the 2FA step with the on-screen demo authenticator.
async function signIn(page, who) {
  await page.goto(`${BASE}/login`)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByRole('button', { name: new RegExp(who) }).click()
  const useCode = page.getByRole('button', { name: 'Use code' })
  await Promise.race([
    page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10_000 }),
    useCode.waitFor({ timeout: 10_000 }),
  ])
  if (await useCode.isVisible()) {
    await useCode.click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'))
  }
}

async function shoot({ who, path, file, width = 1440, height = 900, action }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await signIn(page, who)
  await page.goto(`${BASE}${path}`)
  await page.waitForLoadState('networkidle')
  if (action) await action(page)
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${OUT}/${file}.png` })
  console.log('saved', `${OUT}/${file}.png`)
  await page.close()
}

const openFirstClient = async (page) => {
  await page.locator('ul.divide-y > li > button').first().click()
  await page.waitForLoadState('networkidle')
}

try {
  const login = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await login.goto(`${BASE}/login`)
  await login.waitForTimeout(600)
  await login.screenshot({ path: `${OUT}/01-login.png` })
  await login.getByRole('button', { name: /Hannah/ }).click()
  await login.getByRole('button', { name: 'Use code' }).waitFor()
  await login.waitForTimeout(400)
  await login.screenshot({ path: `${OUT}/02-two-factor.png` })
  await login.close()

  await shoot({ who: 'Elena', path: '/home', file: '03-client-home' })
  await shoot({ who: 'Elena', path: '/checklist', file: '04-client-checklist' })
  await shoot({
    who: 'Elena',
    path: '/upload',
    file: '05-client-upload-ai',
    action: async (page) => {
      const sample = page.getByRole('button', { name: /Chase_business_checking/ })
      if (await sample.count()) {
        await sample.first().click()
        await page.waitForTimeout(1200)
      }
    },
  })
  await shoot({ who: 'Hannah', path: '/clients', file: '06-caseload-admin' })
  await shoot({ who: 'Hannah', path: '/clients', file: '07-client-profile', action: openFirstClient })
  await shoot({ who: 'Marcus', path: '/clients', file: '08-caseload-accountant' })
  await shoot({ who: 'Hannah', path: '/messages', file: '09-messages' })
  await shoot({ who: 'Hannah', path: '/team', file: '10-team' })
  await shoot({ who: 'Hannah', path: '/audit', file: '11-audit-log' })
  await shoot({ who: 'Elena', path: '/home', file: '12-client-mobile', width: 390, height: 844 })
} finally {
  await browser.close()
  server.kill()
}
process.exit(0)
