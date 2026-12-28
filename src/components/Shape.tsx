import { SKEW } from '../geometry.ts'
import type { NodeType } from '../model.ts'

/** Desenho da forma, usado no quadro e nos botões da barra. pathLength=1 deixa o CSS animar o contorno sem saber o tamanho. */
export function Shape({ type, w, h }: { type: NodeType; w: number; h: number }) {
  const icon = w < 50
  const s = icon ? 5 : SKEW
  const body = () => {
    switch (type) {
      case 'inicio': return <rect pathLength={1} width={w} height={h} rx={h / 2} />
      case 'decisao': return <polygon pathLength={1} points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`} />
      case 'dados': return <polygon pathLength={1} points={`${s},0 ${w},0 ${w - s},${h} 0,${h}`} />
      case 'preparacao': return <polygon pathLength={1} points={`${s},0 ${w - s},0 ${w},${h / 2} ${w - s},${h} ${s},${h} 0,${h / 2}`} />
      case 'conector': return <ellipse pathLength={1} cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} />
      case 'banco': {
        const r = icon ? 3 : 10
        return <>
          <path pathLength={1} d={`M0 ${r}A${w / 2} ${r} 0 0 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 0 1 0 ${h - r}Z`} />
          <path pathLength={1} d={`M0 ${r}A${w / 2} ${r} 0 0 0 ${w} ${r}`} fill="none" />
        </>
      }
      case 'subprocesso': {
        const d = icon ? 4 : 10
        return <><rect pathLength={1} width={w} height={h} rx={icon ? 1 : 3} /><path pathLength={1} d={`M${d} 0V${h}M${w - d} 0V${h}`} /></>
      }
      default: return <rect pathLength={1} width={w} height={h} rx={icon ? 2 : 6} />
    }
  }
  return <svg className="shape" width={w} height={h} aria-hidden="true">{body()}</svg>
}
