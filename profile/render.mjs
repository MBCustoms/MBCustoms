import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import subset from 'subset-font'
import * as icons from 'simple-icons'

const file = (path) => new URL(path, import.meta.url)
const cfg = JSON.parse(await readFile(file('config.json')))
const font = await readFile(
  file('../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2'),
)
const cache = await readFile(file('data/github.json'), 'utf8').catch((e) => {
  if (e.code !== 'ENOENT') throw e
})
const saved = cache && JSON.parse(cache)
const sample = saved?.username !== cfg.username
const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const range = (n) => Array.from({ length: n }, (_, i) => i)
const draw = (n, fn) => range(n).map(fn).join('')
function example() {
  const weeks = range(53).map((w) => ({
    contributionDays: range(w === 52 ? 1 : 7).map((i) => {
      const t = 7 * w + i,
        count = ((t * 13) % 19) % 5
      return {
        date: new Date(Date.UTC(2025, 0, 5 + t)).toISOString().slice(0, 10),
        contributionCount: count,
        contributionLevel: levels[count],
      }
    }),
  }))
  return {
    commits: 240,
    prs: 12,
    issues: 4,
    stars: 25,
    repos: 8,
    languages: { PHP: 48, TypeScript: 31, Rust: 21 },
    calendar: {
      weeks,
      totalContributions: weeks
        .flatMap((w) => w.contributionDays)
        .reduce((s, d) => s + d.contributionCount, 0),
    },
  }
}
const data = sample ? example() : saved
await mkdir(file('cards/'), { recursive: true })
// Crop and silhouette coordinates use a 360px-wide reference image.
const photo = sharp(await readFile(file(cfg.photo)))
const { width } = await photo.metadata()
const [left, top, size] = cfg.crop.map((n) => Math.round((n * width) / 360))
const pixels = await photo
  .extract({ left, top, width: size, height: size })
  .resize(40, 40)
  .greyscale()
  .raw()
  .toBuffer()
function inPortrait(x, y) {
  if (!cfg.silhouette) return true
  let inside = false
  cfg.silhouette.forEach(([a, b], i, p) => {
    const [c, d] = p[(i + 1) % p.length]
    if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) inside = !inside
  })
  return inside
}
const escape = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const wrap = (s, n) =>
  s.split(' ').reduce(
    (lines, w) => {
      if (lines.at(-1).length + w.length >= n) lines.push(w)
      else lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + w
      return lines
    },
    [''],
  )
const rect = (x, y, w, h, f, r = 3, b = 'none') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${b}"/>`
const sq = (x, y, w, f) => rect(x, y, w, w, f, w < 9 ? 1.5 : 3)
const anim = (s, t = 0, k = 'pop') => `<g class="${k}" style="animation-delay:${Math.round(t)}ms">${s}</g>`
const css = `
text{font-family:JB,monospace;font-variant-ligatures:none}
@media (prefers-reduced-motion:no-preference){
.pop,.flip,.drop,.grow,.glow,.scan{transform-box:fill-box;transform-origin:center;animation:pop 12s ease-in-out infinite backwards}
.flip{animation-name:flip}.drop{animation-name:drop}.grow{animation-name:grow;transform-origin:top}
.glow{animation-name:glow}.scan{animation-name:scan}
@keyframes pop{0%,96%,100%{opacity:0;transform:scale(.45)}2%,93%{opacity:1;transform:scale(1)}}
@keyframes flip{0%,96%,100%{opacity:0;transform:scaleX(0)}4%,93%{opacity:1;transform:scaleX(1)}}
@keyframes drop{0%,96%,100%{opacity:0;transform:translateY(-18px)}3%,93%{opacity:1;transform:translateY(0)}}
@keyframes grow{0%,96%,100%{transform:scaleY(0)}4%,92%{transform:scaleY(1)}}
@keyframes glow{0%,96%,100%{opacity:0}2%,93%{opacity:1}9%{filter:brightness(1)}12%{filter:brightness(1.85)}16%{filter:brightness(1)}}
@keyframes scan{0%,96%,100%{opacity:0}2%,93%{opacity:1}}
}`
const fonts = new Map()
let theme, card, border, ink, muted, q, accent, shades
const txt = (x, y, s, size = 22, color = ink, anchor = 'start', bold = false) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-weight="${bold ? 700 : 400}">${escape(s)}</text>`
async function save(id, w, h, body, usesData = false) {
  if (usesData && sample) body += txt(w - 32, 49, 'Sample data', 18, muted, 'end')
  const chars = [
    ...new Set(
      [...body.matchAll(/<(?:text [^>]+|title)>(.*?)<\/(?:text|title)>/g)]
        .map((m) =>
          m[1]
            .replaceAll('&gt;', '>')
            .replaceAll('&lt;', '<')
            .replaceAll('&amp;', '&')
            .replaceAll('&quot;', '"'),
        )
        .join(''),
    ),
  ]
    .sort()
    .join('')
  if (!fonts.has(chars))
    fonts.set(chars, (await subset(font, chars, { targetFormat: 'woff2' })).toString('base64'))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<style>@font-face{font-family:JB;src:url(data:font/woff2;base64,${fonts.get(chars)}) format('woff2')}${css}</style>
${rect(1, 1, w - 2, h - 2, card, 18, border)}
${body}
</svg>\n`
  await writeFile(file('cards/' + id + '-' + theme + '.svg'), svg)
}
const title = (s) =>
  draw(4, (i) => anim(sq(34 + (i % 2) * 13, 30 + Math.floor(i / 2) * 13, 10, q[[2, 4, 3, 1][i]]), i * 80)) +
  txt(73, 51, s, 27, ink, 'start', true)
const glyphs = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [15, 16, 16, 16, 16, 16, 15],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [15, 16, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [31, 4, 4, 4, 4, 4, 31],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 25, 21, 19, 19, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
}
function header() {
  const face = draw(1600, (i) => {
    const x = i % 40,
      y = Math.floor(i / 40)
    const visible = inPortrait(
      cfg.crop[0] + ((x + 0.5) * cfg.crop[2]) / 40,
      cfg.crop[1] + ((y + 0.5) * cfg.crop[2]) / 40,
    )
    const level = Math.min(6, Math.floor(pixels[i] / 29))
    return anim(
      sq(32 + x * 9, 31 + y * 9, 7.8, visible ? shades[theme === 'dark' ? level : 6 - level] : q[0]),
      (x + y) * 12,
    )
  })
  const cols = cfg.name.length * 6 - 1,
    step = Math.min(19, Math.floor(790 / cols))
  const name = draw(cols, (x) =>
    draw(7, (y) => {
      const on = (glyphs[cfg.name[Math.floor(x / 6)]]?.[y] ?? 0) & (16 >> (x % 6))
      const tile = (f) => sq(450 + step * x, 79 + y * step, step - 3, f)
      const random = Math.abs(Math.sin((x + 83 * y) * 143) * 143) % 1
      return (
        anim(tile(q[random > 0.76 ? 1 : 0]), x * 8 + y * 15) +
        (on ? anim(tile(q[4]), 410 + x * 34 + y * 8, 'glow') : '')
      )
    }),
  )
  return (
    face +
    name +
    txt(450, 51, '@' + cfg.username, 21, accent) +
    wrap(cfg.role, 55)
      .map((line, i) => txt(450, 269 + i * 35, line, 23))
      .join('') +
    draw(3, (i) => anim(sq(450 + i * 11, 351, 8, q[i + 2]), 1300 + i * 80)) +
    txt(495, 363, cfg.location, 21, muted)
  )
}
function about() {
  return (
    title('git log --graph') +
    cfg.about
      .map(([message, date], i) => {
        const y = 101 + i * 82,
          t = i * 350
        const hash = createHash('sha1').update(message).digest('hex').slice(0, 7)
        return (
          (i < cfg.about.length - 1 ? anim(rect(46, y, 4, 82, q[2]), t, 'grow') : '') +
          anim(
            sq(39, y - 13, 18, q[i ? 2 : 4]) +
              txt(77, y, hash, 20, accent) +
              (i ? '' : txt(185, y, '(HEAD -> main)', 20, accent, 'start', true)) +
              txt(1235, y, date, 19, muted, 'end') +
              txt(77, y + 33, message, 20),
            t,
            'scan',
          )
        )
      })
      .join('')
  )
}
const paths = {
  'C#': 'M12 4H4v16h8 M16 7l-2 10m7-10-2 10m-7-7h11m-12 4h11',
  PowerShell: 'M2 4h20l-3 16H1z M7 8l4 4-6 4m7 0h4',
  Email: 'M2 5h20v14H2z M2 6l10 8 10-8',
  arrow: 'M5 19L19 5M6 5h13v13',
  repo: 'M4 19V3h16v18H4v-5h16M8 7h7',
}
// TurkishMods header and its white variant from HVT's partner list.
// HVT supplies separate emblems for light and dark backgrounds.
async function brandImage(name, x, y, width, height) {
  const png = await readFile(file(`logos/${name}-${theme}.png`))
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="data:image/png;base64,${png.toString('base64')}"/>`
}

async function linkContent(label) {
  if (label === 'TurkishMods') {
    return '<title>TurkishMods</title>' + anim(await brandImage('turkishmods', 47, 14, 196, 64), 0, 'flip')
  }
  const hvt = label === 'Heavy Vehicles Turkey'
  const mark = hvt ? await brandImage('hvt', 14, 25, 56, 42) : logo(label, 22, 27, 38)
  const lines = wrap(label, 16)
  return (
    anim(mark, 0, 'flip') +
    lines
      .map((s, j) =>
        txt(hvt ? 81 : 74, 54 + (j - (lines.length - 1) / 2) * 25, s, lines.length > 1 ? 19 : 21),
      )
      .join('')
  )
}

function logo(label, x, y, size) {
  const name =
    { 'Node.js': 'Nodedotjs', '.NET': 'Dotnet', 'C++': 'Cplusplus', CSS3: 'Css' }[label] ??
    label[0].toUpperCase() + label.slice(1).toLowerCase()
  const icon = icons['si' + name]
  return (
    `<g transform="translate(${x} ${y}) scale(${size / 24})">` +
    (icon
      ? `<path fill="${accent}" d="${icon.path}"/>`
      : `<path fill="none" stroke="${accent}" stroke-width="1.8" stroke-linejoin="round" d="${paths[label] ?? 'M4 4h16v16H4z'}"/>`) +
    '</g>'
  )
}
function stack() {
  return (
    title('Stack') +
    cfg.stack
      .map((label, i) => {
        const x = 34 + ((153 * i) % 1224),
          y = 78 + Math.floor(i / 8) * 150
        return anim(
          rect(x, y, 141, 141, q[0], 10) +
            logo(label, x + 43, y + 23, 55) +
            txt(x + 70, y + 115, label, 19, ink, 'middle'),
          i * 85,
          'flip',
        )
      })
      .join('')
  )
}
function stats() {
  const values = [data.commits, data.prs, data.issues, data.stars, data.repos]
  const max = Math.log1p(Math.max(1, ...values))
  return (
    title('GitHub stats') +
    values
      .map((n, i) => {
        const x = 87 + i * 114,
          h = Math.ceil((10 * Math.log1p(n)) / max)
        return (
          draw(h, (j) =>
            draw(4, (k) => {
              const tile = sq(x - 33 + k * 17, 283 - j * 17, 14, q[2 + Math.floor(j / 4)])
              return anim(tile, i * 135 + j * 100 + k * 15, 'drop')
            }),
          ) +
          txt(x, 289 - h * 17, n, 25, ink, 'middle', true) +
          txt(x, 334, ['Commits', 'PRs', 'Issues', 'Stars', 'Repos'][i], 20, muted, 'middle')
        )
      })
      .join('') +
    txt(315, 377, 'Past year for commits, PRs and issues', 17, muted, 'middle')
  )
}
function languages() {
  const list = Object.entries(data.languages).sort((a, b) => b[1] - a[1])
  const total = list.reduce((s, [, n]) => s + n, 0)
  if (!total) return title('Languages') + txt(35, 190, 'No language data available')
  const entries = list.slice(0, 6).filter(([, n]) => n / total >= 0.01)
  const other = total - entries.reduce((s, [, n]) => s + n, 0)
  if (other) entries.push(['Other', other])
  const shares = entries.map(([, n]) => (100 * n) / total)
  const counts = shares.map(Math.floor)
  const order = range(counts.length).sort((a, b) => (shares[b] % 1) - (shares[a] % 1))
  for (let i = 0, left = 100 - counts.reduce((s, n) => s + n, 0); i < left; i++) counts[order[i]]++
  const colors = shades.slice().reverse()
  const cells = counts.flatMap((n, i) => Array(n).fill(colors[i]))
  return (
    title('Languages') +
    cells.map((c, i) => anim(sq(35 + (i % 10) * 28, 90 + Math.floor(i / 10) * 28, 24, c), i * 16)).join('') +
    entries
      .map(([label], i) => {
        const y = 234 + (i - (entries.length - 1) / 2) * 41
        return (
          sq(343, y - 16, 17, colors[i]) +
          txt(374, y, label, 20) +
          txt(596, y, (counts[i] || '<1') + '%', 20, muted, 'end')
        )
      })
      .join('')
  )
}
const dateLabel = (d) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
function streak() {
  const { weeks, totalContributions } = data.calendar
  const days = weeks.flatMap((w) => w.contributionDays)
  let current = [],
    best = []
  for (const day of days) {
    if (day.contributionCount) current.push(day.date)
    else current = []
    if (current.length >= best.length) best = current.slice()
  }
  const dates = (a) =>
    !a.length
      ? 'No active days'
      : dateLabel(a[0]) +
        (a[0].slice(0, 4) !== a.at(-1).slice(0, 4) ? ', ' + a[0].slice(0, 4) : '') +
        (a.length > 1 ? ' – ' + dateLabel(a.at(-1)) : '') +
        ', ' +
        a.at(-1).slice(0, 4)
  let lastMonth = '',
    graph = ''
  weeks.forEach(({ contributionDays }, i) => {
    const x = 34 + i * 16
    for (const d of contributionDays) {
      const y = 121 + new Date(d.date).getUTCDay() * 16
      const month = d.date.slice(0, 7)
      if (month !== lastMonth && i < weeks.length - 2 && (i > 1 || d.date.endsWith('01'))) {
        graph += txt(x, 105, dateLabel(d.date).slice(0, 3), 15, muted)
        lastMonth = month
      }
      const pos = best.indexOf(d.date)
      graph += anim(sq(x, y, 13, q[levels.indexOf(d.contributionLevel)]), i * 17 + (y - 121))
      if (pos >= 0)
        graph += anim(
          rect(x - 1, y - 1, 15, 15, q[4], 3, ink),
          1200 + pos * Math.min(95, 1350 / best.length),
          'glow',
        )
    }
  })
  const summary = [
    [totalContributions, 'contributions', days[0].date + ' – ' + days.at(-1).date],
    [current.length, 'current streak', dates(current)],
    [best.length, 'longest streak', dates(best)],
  ]
  return (
    title('Contributions') +
    graph +
    txt(34, 278, 'Less', 17, muted) +
    draw(5, (i) => sq(92 + i * 19, 265, 14, q[i])) +
    txt(194, 278, 'More', 17, muted) +
    rect(920, 63, 2, 231, border) +
    summary
      .map(
        ([n, label, date], i) =>
          txt(956, 94 + i * 80, n + ' ' + (i ? (n === 1 ? 'day' : 'days') : ''), 24, accent, 'start', true) +
          txt(i ? 1090 : 956 + String(n).length * 15 + 10, 94 + i * 80, label, 18) +
          txt(956, 122 + i * 80, date, 17, muted),
      )
      .join('')
  )
}
function project(p) {
  let x = 34
  return (
    anim(
      logo('repo', 32, 31, 28) + txt(77, 54, p.name, 25, ink, 'start', true) + logo('arrow', 568, 29, 30),
    ) +
    wrap(p.description, 44)
      .map((s, i) => anim(txt(34, 107 + i * 31, s, 21, muted), 200 + i * 130, 'scan'))
      .join('') +
    anim(sq(34, 204, 15, accent) + txt(61, 218, p.language, 20), 620) +
    p.tags
      .map((s, i) => {
        const w = 22 + 11 * s.length
        const tag = rect(x, 244, w, 36, q[0], 6) + txt(x + 11, 268, s, 18, accent)
        x += w + 10
        return anim(tag, 830 + i * 170, 'flip')
      })
      .join('')
  )
}
function footer() {
  return (
    txt(36, 63, '$ git push origin main', 23) +
    draw(23, (i) => anim(sq(383 + i * 22, 46, 17, q[2 + Math.floor(i / 8)]), i * 75)) +
    anim(txt(1240, 63, 'Everything up-to-date', 22, accent, 'end'), 1860, 'scan')
  )
}
for (theme of ['light', 'dark']) {
  ;({ card, border, text: ink, secondary: muted, squares: q } = cfg.themes[theme])
  accent = theme === 'dark' ? q[4] : q[3]
  const mix = (a, b) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  shades = [q[1], mix(q[1], q[2]), q[2], mix(q[2], q[3]), q[3], mix(q[3], q[4]), q[4]]
  await save('header', 1280, 420, header())
  await save('about', 1280, 85 + cfg.about.length * 82, about())
  await save('stack', 1280, 100 + 150 * Math.ceil(cfg.stack.length / 8), stack())
  await save('stats', 630, 410, stats(), true)
  await save('languages', 630, 410, languages(), true)
  await save('streak', 1280, 330, streak(), true)
  await save('projects', 1280, 84, title('Projects'))
  for (const [i, p] of cfg.projects.entries()) await save('project-' + i, 630, 310, project(p))
  for (const [i, [label]] of cfg.links.entries()) {
    await save('link-' + i, 294, 92, (await linkContent(label)) + logo('arrow', 254, 14, 21))
  }
  await save('footer', 1280, 108, footer())
}
function picture(id, alt, width = 100, url) {
  const path = 'profile/cards/' + id + '-'
  const image = `<picture><source media="(prefers-color-scheme: dark)" srcset="${path}dark.svg"><img src="${path}light.svg" width="${width}%" alt="${escape(alt)}"></picture>`
  return url ? `<a href="${escape(url)}">${image}</a>` : image
}
const rows = [
  [
    picture(
      'header',
      cfg.name + ' (@' + cfg.username + ') — ' + cfg.role + ' ' + cfg.location,
      100,
      cfg.github,
    ),
  ],
  [picture('about', cfg.about.map(([s, d]) => s + ' (' + d + ')').join(' | '))],
  [picture('stack', cfg.stack.join(', '))],
  [
    picture(
      'stats',
      (sample ? 'Sample data — ' : '') +
        'GitHub stats including commits, pull requests, issues, stars and repositories',
      49,
    ),
    picture(
      'languages',
      (sample ? 'Sample data — ' : '') + 'Languages by code size in original public repositories',
      49,
    ),
  ],
  [
    picture(
      'streak',
      (sample ? 'Sample data — ' : '') + 'Contribution calendar, current and longest streaks',
    ),
  ],
  [picture('projects', 'Projects')],
  ...cfg.projects.flatMap((p, i) =>
    i % 2
      ? []
      : [
          cfg.projects
            .slice(i, i + 2)
            .map((a, j) => picture('project-' + (i + j), a.name + ' — ' + a.description, 49, a.url)),
        ],
  ),
  cfg.links.map(([label, url], i) => picture('link-' + i, label, 23, url)),
  [picture('footer', 'git push origin main — Everything up-to-date')],
]
await writeFile(
  file('../README.md'),
  rows.map((row) => '<p align="center">\n' + row.join('\n') + '\n</p>\n').join('\n'),
)
console.log('Rendered both themes with ' + (sample ? 'sample' : 'GitHub') + ' data.')
