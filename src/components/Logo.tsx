/* A marca é o "ç" de Traço: a cedilha é o fio que sai de um nó e chega em outro. O mesmo desenho está em public/icone.svg e public/logo.svg. */

export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" />
      <path d="M44.5 14.5A14 14 0 1 0 44.5 33.5" />
      <path d="M34.5 38v5.5q0 6-6 6H25" />
      <circle cx="22" cy="49.5" r="5.8" />
    </svg>
  )
}

const LETTERS = [
  'M8 5V25q0 9 9 9h1.5M1.5 14H18',
  'M28 34V14M28 24q0-10 10-10',
  'M66 24a10 10 0 1 0-20 0 10 10 0 0 0 20 0M66 14V34',
  'M95.5 17A10 10 0 1 0 95.5 31',
  'M125 24a10 10 0 1 0-20 0 10 10 0 0 0 20 0',
]

/** O nome escrito traço a traço na tela inicial. A cedilha segue descendo como seta até o que vier embaixo. */
export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="-1 2 129 90" aria-hidden="true">
      {LETTERS.map((d, i) => <path key={i} d={d} pathLength={1} style={{ animationDelay: `${i * 110}ms` }} />)}
      <path className="wire" d="M88.5 36.2v2.8q0 5-5 5h-1q-5 0-5 5V84" pathLength={1} />
      <path className="tip" d="M71.8 81.5L77.5 91l5.7-9.5z" />
    </svg>
  )
}
