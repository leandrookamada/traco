import type { ReactNode } from 'react'

const INLINE = /(`[^`]+`)|\*\*(.+?)\*\*|~~(.+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|(?<![\p{L}\p{N}])_([^_]+)_(?![\p{L}\p{N}])|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>)]+)/u

function inline(text: string): ReactNode {
  const m = INLINE.exec(text)
  if (!m) return text
  const link = (href: string, body: ReactNode) =>
    /^(https?:|mailto:)/i.test(href) ? <a href={href} target="_blank" rel="noreferrer">{body}</a> : body
  let el: ReactNode
  if (m[1]) el = <code>{m[1].slice(1, -1)}</code>
  else if (m[2]) el = <strong>{inline(m[2])}</strong>
  else if (m[3]) el = <del>{inline(m[3])}</del>
  else if (m[4]) el = <em>{inline(m[4])}</em>
  else if (m[5]) el = <em>{inline(m[5])}</em>
  else if (m[6]) el = link(m[7], m[6])
  else el = link(m[8], m[8])
  return <>{text.slice(0, m.index)}{el}{inline(text.slice(m.index + m[0].length))}</>
}

const ITEM = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/
const SPECIAL = /^(#{1,6}\s|\s*```|\s*>|\s*(?:[-*+]|\d+[.)])\s|\s*(?:-{3,}|\*{3,}|_{3,})\s*$)/

/** Markdown básico, montado como elementos React (sem HTML cru). */
export function Markdown({ text, onToggle }: { text: string; onToggle?: (line: number) => void }) {
  const lines = text.split('\n')
  const out: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const key = i
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (!line.trim()) i++
    else if (heading) {
      const H = `h${heading[1].length}` as 'h1'
      out.push(<H key={key}>{inline(heading[2])}</H>)
      i++
    } else if (/^\s*```/.test(line)) {
      const body: string[] = []
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) body.push(lines[i])
      i++
      out.push(<pre key={key}><code>{body.join('\n')}</code></pre>)
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push(<hr key={key} />)
      i++
    } else if (/^\s*>/.test(line)) {
      const body: string[] = []
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) body.push(lines[i].replace(/^\s*>\s?/, ''))
      out.push(<blockquote key={key}><Markdown text={body.join('\n')} /></blockquote>)
    } else if (ITEM.test(line)) {
      const items: ReactNode[] = []
      for (; i < lines.length; i++) {
        const m = ITEM.exec(lines[i])
        if (!m) break
        const at = i
        items.push(
          <div className="md-item" key={at} style={{ paddingLeft: Math.floor(m[1].length / 2) * 18 }}>
            {m[3] !== undefined
              ? <input type="checkbox" aria-label={m[4]} checked={m[3] !== ' '} disabled={!onToggle} onChange={() => onToggle?.(at)} />
              : <span className="md-bullet">{m[2] ? `${m[2]}.` : '•'}</span>}
            <span>{inline(m[4])}</span>
          </div>,
        )
      }
      out.push(<div className="md-list" key={key}>{items}</div>)
    } else {
      const body = [line]
      for (i++; i < lines.length && lines[i].trim() && !SPECIAL.test(lines[i]); i++) body.push(lines[i])
      out.push(<p key={key}>{inline(body.join('\n'))}</p>)
    }
  }
  return <div className="md">{out}</div>
}

export function toggleCheckbox(text: string, line: number): string {
  const lines = text.split('\n')
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'))
  return lines.join('\n')
}
