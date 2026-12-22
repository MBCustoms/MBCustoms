import { SaxesParser } from 'saxes'
import { readdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const file = (s) => new URL(s, import.meta.url)
const readme = await readFile(file('../README.md'), 'utf8')
const names = (await readdir(file('cards/'))).filter((s) => s.endsWith('.svg'))
assert.ok(names.length)
for (const name of names) {
  const svg = await readFile(file('cards/' + name), 'utf8')
  const parser = new SaxesParser({ xmlns: true, fileName: name })
  parser.on('opentag', (node) => {
    assert.equal(node.uri, 'http://www.w3.org/2000/svg')
    assert.ok(!['script', 'foreignObject', 'image', 'a'].includes(node.local))
  })
  parser.write(svg).close()
  assert.match(svg, /^<svg /)
  assert.match(svg, /data:font\/woff2;base64,d09GMg/)
  assert.match(svg, /prefers-reduced-motion:no-preference/)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity|url\(https?:/)
  assert.ok(readme.includes('profile/cards/' + name))
}
for (const [, name] of readme.matchAll(/profile\/cards\/([^"]+\.svg)/g)) assert.ok(names.includes(name))
assert.equal([...readme.matchAll(/<img [^>]+alt="[^"]+"/g)].length * 2, names.length)
console.log('Validated ' + names.length + ' SVGs and README references.')
