import type { Pt } from './geometry.ts'
import type { FlowDoc } from './model.ts'

/* Movimento do quadro. O documento e a câmera mudam na hora; só o que aparece na tela desliza até lá. */

export interface View { x: number; y: number; z: number }
export const GLIDE = 300
export const LEAVE = 180

/** O sistema pede menos movimento? */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Quanto do deslizamento já passou, de 0 a 1, desacelerando no fim. */
export const progress = (start: number) => 1 - (1 - Math.min(1, Math.max(0, (performance.now() - start) / GLIDE))) ** 3

const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mixView = (a: View, b: View, t: number): View => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) })

export const keysOf = (doc: FlowDoc) => [
  ...doc.nodes.map((n) => `n:${n.id}`), ...doc.edges.map((e) => `e:${e.id}`), ...doc.groups.map((g) => `g:${g.id}`), ...doc.notes.map((k) => `k:${k.id}`),
]

export const places = (doc: FlowDoc) => new Map<string, Pt>([
  ...doc.nodes.map((n) => [`n:${n.id}`, { x: n.x, y: n.y }] as const), ...doc.notes.map((k) => [`k:${k.id}`, { x: k.x, y: k.y }] as const),
])

/** O que mudou de lugar em relação ao que está na tela, com a posição de onde sai. */
export function moved(shown: Map<string, Pt>, next: FlowDoc): Map<string, Pt> {
  const from = new Map<string, Pt>()
  for (const [key, p] of places(next)) {
    const old = shown.get(key)
    if (old && (old.x !== p.x || old.y !== p.y)) from.set(key, old)
  }
  return from
}

export function mixDoc(doc: FlowDoc, from: Map<string, Pt>, t: number): FlowDoc {
  const at = <T extends Pt>(key: string, item: T): T => {
    const p = from.get(key)
    return p ? { ...item, x: mix(p.x, item.x, t), y: mix(p.y, item.y, t) } : item
  }
  return { ...doc, nodes: doc.nodes.map((n) => at(`n:${n.id}`, n)), notes: doc.notes.map((k) => at(`k:${k.id}`, k)) }
}

/** Deixa no lugar uma cópia do item apagado, que some sozinha. `layer` fica fora do controle do React. */
export function ghost(stage: Element, layer: Element, key: string) {
  for (const el of stage.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)) {
    const copy = el.cloneNode(true) as Element
    copy.removeAttribute('data-key')
    copy.classList.remove('born', 'selected')
    copy.classList.add('leaving')
    let root = copy
    if (el instanceof SVGElement) {
      root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      root.setAttribute('class', 'edges')
      root.append(copy)
    }
    layer.append(root)
    setTimeout(() => root.remove(), LEAVE)
  }
}
