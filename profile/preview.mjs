import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const page = async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8')
  const content = readme.replace(/<source [^>]*>/g, '')
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>GitHub profile preview</title>
<style>
body{margin:0;font:15px system-ui;background:#8996a8}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,928px),1fr));gap:1px}
section{padding:16px;color:#1f2328;background:white}
section+section{color:#f0f6fc;background:#0d1117}
article{max-width:830px;margin:auto;border:1px solid #8885;border-radius:7px;padding:clamp(10px,2vw,32px)}
h2{margin:0 0 20px;font-size:14px}
p{margin:0 0 14px;font-size:0;display:flex;justify-content:space-between;align-items:center}
p:last-child{margin:0}
picture,a{display:contents}
</style><main>${['Light', 'Dark'].map((theme) => `<section><article><h2>MBCustoms / README.md · ${theme}</h2>${content.replaceAll('-light.svg', '-' + theme.toLowerCase() + '.svg')}</article></section>`).join('')}</main></html>`
}
createServer(async (req, res) => {
  try {
    const svg = /^\/profile\/cards\/[a-z0-9-]+\.svg$/.test(req.url)
    if (!svg && req.url !== '/') return res.writeHead(404).end()
    const body = svg ? await readFile(new URL('..' + req.url, import.meta.url)) : await page()
    res
      .writeHead(200, {
        'Content-Type': svg ? 'image/svg+xml' : 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      .end(body)
  } catch {
    res.writeHead(500).end()
  }
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173/'))
