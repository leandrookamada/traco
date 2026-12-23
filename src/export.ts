import { arrowHead, groupBoxes, labelPoint, LINE, nodeBox, pathOf, route, wrapText } from './geometry.ts'
import type { FlowDoc } from './model.ts'

const VARS = ['--bg', '--ink', '--soft', '--wire', '--node', '--accent', '--tint', '--note', '--note-line', '--note-ink'] as const
const PAD = 32

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function textAt(lines: string[], x: number, y: number, color: string, anchor: 'middle' | 'start' = 'middle'): string {
  const top = y - (lines.length * LINE) / 2
  // 15 = linha de base de uma fonte de 14px numa linha de 20px
  const spans = lines.map((l, i) => `<tspan x="${x}" y="${top + i * LINE + 15}">${esc(l)}</tspan>`).join('')
  return `<text text-anchor="${anchor}" fill="${color}" xml:space="preserve">${spans}</text>`
}

/** Monta o SVG a partir do documento; `stage` fornece as formas e as notas já desenhadas na tela. */
function toSvg(doc: FlowDoc, stage: HTMLElement): { svg: string; w: number; h: number } {
  const css = getComputedStyle(document.documentElement)
  const c = Object.fromEntries(VARS.map((v) => [v, css.getPropertyValue(v).trim()])) as Record<(typeof VARS)[number], string>
  const drawn = (key: string, selector: string) => stage.querySelector(`[data-key="${key}"] ${selector}`)

  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  const cover = (x: number, y: number, w = 0, h = 0) => {
    x1 = Math.min(x1, x - w / 2); x2 = Math.max(x2, x + w / 2)
    y1 = Math.min(y1, y - h / 2); y2 = Math.max(y2, y + h / 2)
  }

  const frames = groupBoxes(doc).map(({ label, box: b }) => {
    cover(b.x, b.y, b.w, b.h)
    const t = wrapText(label)
    return `<rect x="${b.x - b.w / 2}" y="${b.y - b.h / 2}" width="${b.w}" height="${b.h}" rx="8" fill="${c['--soft']}" fill-opacity=".08" stroke="${c['--soft']}" stroke-opacity=".5"/>`
      + textAt(t.lines, b.x - b.w / 2 + 12, b.y - b.h / 2 + 5 + t.h / 2, c['--soft'], 'start')
  })

  const byId = new Map(doc.nodes.map((n) => [n.id, n]))
  const wires: string[] = []
  const labels: string[] = []
  for (const e of doc.edges) {
    const pts = route(byId.get(e.from)!, byId.get(e.to)!, doc.direction, doc.nodes)
    pts.forEach((p) => cover(p.x, p.y))
    wires.push(`<path d="${pathOf(pts)}" fill="none" stroke="${c['--wire']}" stroke-width="${e.op.includes('=') ? 3.5 : 1.6}"${e.op.includes('.') ? ' stroke-dasharray="5 5"' : ''}/>`)
    if (e.op.endsWith('>')) wires.push(`<polygon points="${arrowHead(pts)}" fill="${c['--wire']}"/>`)
    if (!e.label.trim()) continue
    const p = labelPoint(pts)
    const t = wrapText(e.label)
    const w = t.w + 12
    cover(p.x, p.y, w, t.h)
    labels.push(`<rect x="${p.x - w / 2}" y="${p.y - t.h / 2}" width="${w}" height="${t.h}" rx="4" fill="${c['--bg']}"/>${textAt(t.lines, p.x, p.y, c['--soft'])}`)
  }

  const nodes = doc.nodes.map((n) => {
    const b = nodeBox(n)
    cover(b.x, b.y, b.w, b.h)
    const [fill, stroke, ink] = n.type === 'inicio' ? [c['--ink'], c['--ink'], c['--bg']]
      : n.type === 'decisao' ? [c['--tint'], c['--accent'], c['--ink']] : [c['--node'], c['--wire'], c['--ink']]
    const shape = drawn(`n:${n.id}`, '.shape')!.innerHTML
    return `<g transform="translate(${b.x - b.w / 2} ${b.y - b.h / 2})" fill="${fill}" stroke="${stroke}" stroke-width="1.6">${shape}</g>`
      + textAt(wrapText(n.label).lines, b.x, b.y + (n.type === 'banco' ? 6 : 0), ink)
  })

  // ponytail: notas em foreignObject reaproveitam o Markdown da tela, mas só navegadores mostram o texto; trocar por <text> se o SVG for para outros programas
  const notes = doc.notes.map((k) => {
    cover(k.x + k.w / 2, k.y + k.h / 2, k.w, k.h)
    const body = drawn(`k:${k.id}`, '.sticky-body')!.cloneNode(true) as Element
    const live = drawn(`k:${k.id}`, '.sticky-body')!.querySelectorAll('input')
    body.querySelectorAll('input').forEach((box, i) => box.toggleAttribute('checked', live[i].checked))
    const vars = VARS.map((v) => `${v}:${c[v]}`).join(';')
    return `<rect x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" rx="3" fill="${c['--note']}" stroke="${c['--note-line']}"/>`
      + `<foreignObject x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}"><div xmlns="http://www.w3.org/1999/xhtml" class="sticky" style="${esc(vars)};width:100%;height:100%;font:14px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color-scheme:${css.colorScheme}">${new XMLSerializer().serializeToString(body)}</div></foreignObject>`
  })
  const rules = !notes.length ? '' : [...document.styleSheets].flatMap((s) => [...s.cssRules])
    .filter((r) => r instanceof CSSStyleRule && /\.md|\.sticky|^\*|^h1|^ul/.test(r.selectorText)).map((r) => r.cssText).join('\n')

  const x = Math.floor(x1 - PAD), y = Math.floor(y1 - PAD)
  const w = Math.ceil(x2 + PAD) - x, h = Math.ceil(y2 + PAD) - y
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="500">`
    + (rules && `<style>${esc(rules)}</style>`)
    + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c['--bg']}"/>${frames.join('')}${wires.join('')}${notes.join('')}${nodes.join('')}${labels.join('')}</svg>`
  // caracteres de controle e metades de emoji são inválidos em XML
  return { svg: svg.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|\p{Cs}/gu, ''), w, h }
}

async function toPng({ svg, w, h }: { svg: string; w: number; h: number }): Promise<Blob> {
  const img = new Image()
  // data: em vez de blob:, porque o Chrome bloqueia a leitura do canvas com foreignObject vindo de blob:
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  // 2x para ficar nítido, reduzindo se passar do limite de canvas dos navegadores
  const scale = Math.min(2, 16000 / w, 16000 / h, Math.sqrt(2e8 / (w * h)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('o quadro é grande demais'))), 'image/png'))
}

export async function downloadImage(doc: FlowDoc, stage: HTMLElement, name: string, format: 'png' | 'svg'): Promise<void> {
  const image = toSvg(doc, stage)
  const blob = format === 'svg' ? new Blob([image.svg], { type: 'image/svg+xml' }) : await toPng(image)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${name}.${format}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
