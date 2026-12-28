import { useRef } from 'react'
import { wrapText } from '../geometry.ts'

export type Field = React.TextareaHTMLAttributes<HTMLTextAreaElement>

const segmenter = new Intl.Segmenter('pt-BR')
const letters = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment)

/** Campo de texto do quadro. O textarea é transparente: por baixo, cada letra nova entra como tinta fresca e "seca" na cor do texto. */
export function Writing({ text, field, min }: { text: string; field: Field; min: number }) {
  const t = wrapText(text)
  const now = letters(text)
  /* Cada letra tem um número fixo, para que só as novas sejam animadas, mesmo no meio do texto. */
  const ink = useRef({ chars: now, ids: now.map((_, i) => i), next: now.length, dry: now.length }).current
  if (ink.chars.join('') !== text) {
    let head = 0
    while (head < now.length && now[head] === ink.chars[head]) head++
    let tail = 0
    while (tail < Math.min(now.length, ink.chars.length) - head && now.at(-1 - tail) === ink.chars.at(-1 - tail)) tail++
    const fresh = now.slice(head, now.length - tail).map(() => ink.next++)
    ink.ids = [...ink.ids.slice(0, head), ...fresh, ...ink.ids.slice(ink.ids.length - tail)]
    ink.chars = now
  }

  let at = 0
  const drawn = t.lines.flatMap((line, l) => {
    const row = letters(line).map((c, i) => {
      // a quebra de linha some com espaços: pula até a letra correspondente
      while (at < now.length && now[at] !== c) at++
      const id = ink.ids[at++]
      return <span key={id ?? `${l}-${i}`} className={id >= ink.dry ? 'wet' : undefined}>{c}</span>
    })
    return l ? ['\n', ...row] : row
  })

  return (
    <span className="writing" style={{ width: Math.max(min, t.w + 4), height: t.h }}>
      <span className="ink" aria-hidden="true">{drawn}</span>
      <textarea {...field} />
    </span>
  )
}
