// Guards against sideways scrolling: the page must never be wider than the screen.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(p) ? [p] : []
  })
}

const sources = files('src').map((path) => ({ path, text: readFileSync(path, 'utf8') }))

describe('no horizontal scroll', () => {
  it('clips sideways overflow on the page itself', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/html,\s*body\s*\{\s*overflow-x: clip;/)
  })

  it('uses no widths tied to the whole viewport', () => {
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/\bw-screen\b|min-w-screen/)
      for (const m of text.matchAll(/100vw/g)) {
        // The only allowed use keeps a dialog 16px inside each edge.
        expect(text.slice(m.index - 30, m.index + 12), path).toContain('w-[calc(100vw-32px)]')
      }
    }
  })

  it('gives every grid a column that can shrink on phones', () => {
    for (const { path, text } of sources) {
      for (const m of text.matchAll(/["'`]((?:[\w:[\]().,%-]+ )*?)grid( [^"'`]*)?["'`]/g)) {
        const classes = m[0]
        if (
          /\bhidden\b/.test(
            classes
              .split(' ')
              .filter((c) => !c.includes(':'))
              .join(' '),
          )
        )
          continue
        expect(classes, path).toMatch(/(^|[\s"'`])grid-cols-\[(minmax\(0,1fr\)|repeat\(\d+,minmax\(0,1fr\)\))\]/)
      }
    }
  })
})
