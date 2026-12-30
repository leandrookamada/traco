const PATHS = {
  arquivos: 'M2.5 3h11v10h-11zM6.5 3v10',
  dir: 'M1.5 12.5v-9H6l1.5 2h7v7z',
  flow: 'M5 1.5h6V5H5zM8 5v2.5M8 7.5l3.5 3.5L8 14.5 4.5 11z',
  note: 'M3 1.5h10v13H3zM5.5 5h5M5.5 8h5M5.5 11h3',
  abrir: 'M6 4l4 4-4 4',
  editar: 'M3 13l.7-3L10.5 3.2l2.3 2.3L6 12.3zM9 4.7L11.3 7',
  apagar: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  fechar: 'M4 4l8 8M12 4l-8 8',
  desfazer: 'M5.5 3L2.5 6l3 3M2.5 6H10a3.5 3.5 0 0 1 0 7H6',
  refazer: 'M10.5 3l3 3-3 3M13.5 6H6a3.5 3.5 0 0 0 0 7h4',
  organizar: 'M5.5 2h5v3.5h-5zM1.5 10.5h5V14h-5zM9.5 10.5h5V14h-5zM8 5.5V8M4 10.5V8h8v2.5',
  agrupar: 'M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3M5.5 5.5h5v5h-5z',
  vertical: 'M8 2v11.5M4 9.5l4 4 4-4',
  horizontal: 'M2 8h11.5M9.5 4l4 4-4 4',
  baixar: 'M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11',
  menos: 'M3.5 8h9',
  mais: 'M3.5 8h9M8 3.5v9',
  codigo: 'M5.5 4L1.5 8l4 4M10.5 4l4 4-4 4',
  teclado: 'M1.5 4h13v8.5h-13zM4 6.7h.5M7 6.7h.5M10 6.7h.5M12 6.7h.2M5 9.8h6',
  sol: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8 1v1.2M8 13.8V15M1 8h1.2M13.8 8H15M3 3l.9.9M12.1 12.1l.9.9M13 3l-.9.9M3.9 12.1L3 13',
  lua: 'M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7z',
  certo: 'M3 8.5L6.5 12 13 4.5',
}
export type IconName = keyof typeof PATHS

/** Ícones de linha da interface, no mesmo traço do quadro. */
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`icon ${name} ${className}`} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={PATHS[name]} pathLength={1} /></svg>
}
