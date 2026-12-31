'use client'

// Favorites l'une sous l'autre, au format « chineuse vedette » de l'accueil :
// vidéo 9:16 (ou photo) à gauche, titre + accroche + texte à droite. Template commun vintage + upcy.
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'

export type BlocIconique = {
  key: string
  numero: number
  titre: string
  accroche?: string
  texte?: string
  image?: string
  video?: string
  position?: string
}

const bleu = '#0000FF'

export default function IconiquesListe({ items, onOpen, lienLabel }: { items: BlocIconique[]; onOpen: (idx: number) => void; lienLabel: string }) {
  return (
    <div style={{ borderTop: '1px solid #000' }}>
      {items.map((it, idx) => (
        <button
          key={it.key}
          type="button"
          onClick={() => onOpen(idx)}
          className="group block w-full text-left"
          style={{ borderBottom: '1px solid #000' }}
        >
          <div className="grid grid-cols-2 md:grid-cols-[auto_minmax(0,1fr)] md:h-[80vh]">
            <div className="relative aspect-[9/16] md:h-full overflow-hidden bg-gray-100" style={{ borderRight: '1px solid #000' }}>
              {it.video ? (
                <div className="absolute inset-0">
                  <LazyAutoplayVideo src={it.video} className="w-full h-full object-cover" />
                </div>
              ) : it.image ? (
                <img src={it.image} alt={it.titre} loading={idx < 2 ? 'eager' : 'lazy'} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: it.position }} />
              ) : null}
            </div>
            {/* Le texte ne dépasse jamais la hauteur de la vidéo : coupé, la suite sur la page de la pièce */}
            <div className="relative overflow-hidden">
              <div className="absolute inset-0 p-3 md:p-12 flex flex-col justify-start md:justify-center">
                <p className="uppercase" style={{ fontSize: '11px', letterSpacing: '0.2em', color: '#888' }}>#{it.numero}</p>
                <h2
                  className="mt-2 uppercase font-bold group-hover:text-[#0000FF] transition-colors"
                  style={{ fontSize: 'clamp(18px, 3vw, 44px)', letterSpacing: '-0.01em', lineHeight: 1.05, whiteSpace: 'pre-line' }}
                >
                  {it.titre}
                </h2>
                {it.accroche && (
                  <p className="mt-3 uppercase text-[10px] md:text-xs tracking-widest line-clamp-2 md:line-clamp-3" style={{ lineHeight: 1.8, color: bleu }}>{it.accroche}</p>
                )}
                {it.texte && (
                  <p className="mt-3 md:mt-6 min-h-0 line-clamp-[6] md:line-clamp-[12]" style={{ fontSize: 'clamp(11px, 1.1vw, 15px)', lineHeight: 1.6, color: '#222' }}>
                    {it.texte}
                  </p>
                )}
                <span className="pt-3 md:pt-6 uppercase underline-offset-4 group-hover:underline group-hover:text-[#0000FF]" style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}>
                  {lienLabel} →
                </span>
              </div>
            </div>
          </div>
        </button>
      ))}
    </div>
  )
}
