'use client'

// Quadrillage des favorites (template commun vintage + upcy) : cases verticales 9:16 espacées,
// 5 colonnes ordi (4 lignes) / 4 téléphone, avec du blanc entre les cases (petites cases pour tout voir d'un coup), #N + nom centrés dessous. Une case peut porter une vidéo
// (format Instagram) à la place de la photo.
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'

export type CaseGrille = { key: string; image?: string; video?: string; position?: string; titre: string; sousTitre?: string; numero: number }

export default function IconiquesGrille({ items, onOpen }: { items: CaseGrille[]; onOpen: (idx: number) => void }) {
  return (
    <div className="grid grid-cols-4 md:grid-cols-5 gap-x-2 gap-y-3 md:gap-x-5 md:gap-y-6 px-2 md:px-6 pt-2 md:pt-6">
      {/* Téléphone : cases 3:4 pour voir 4×4 d'un coup ; ordi : 9:16 (format des vidéos IG) */}
      <style>{`.case-media { aspect-ratio: 3 / 4 } @media (min-width: 768px) { .case-media { aspect-ratio: 9 / 16 } }`}</style>
      {items.map((it, idx) => (
        <button key={it.key} type="button" onClick={() => onOpen(idx)} className="group relative bg-white text-left pb-1 md:pb-2 flex flex-col justify-start items-stretch w-full transition-transform duration-300 ease-out md:hover:scale-150 md:hover:z-20 md:hover:shadow-2xl">
          <div className="case-media relative overflow-hidden bg-gray-100">
            {it.video ? (
              <LazyAutoplayVideo src={it.video} className="absolute inset-0 w-full h-full object-cover" />
            ) : it.image ? (
              <img
                src={it.image}
                alt={it.titre}
                loading={idx < 18 ? 'eager' : 'lazy'}
                className="absolute inset-0 w-full h-full object-cover"
                style={{ objectPosition: it.position }}
              />
            ) : null}
          </div>
          <div className="text-center pt-1 md:pt-1.5 px-1" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
            <p className="uppercase font-bold truncate md:whitespace-normal md:line-clamp-2 text-[7px] md:text-[10px]" style={{ lineHeight: 1.2, letterSpacing: '0.04em' }}>{it.titre}</p>
            <p className="hidden md:block uppercase truncate mt-0.5 text-[9px]" style={{ color: '#888', letterSpacing: '0.04em' }}>
              #{it.numero}{it.sousTitre ? ` — ${it.sousTitre}` : ''}
            </p>
          </div>
        </button>
      ))}
    </div>
  )
}
