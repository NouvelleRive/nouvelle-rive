'use client'

// Quadrillage des favorites (template commun vintage + upcy) : cases verticales 9:16 jointives,
// 4 colonnes ordi / 2 téléphone, #N + nom centrés dessous. Une case peut porter une vidéo
// (format Instagram) à la place de la photo.
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'

export type CaseGrille = { key: string; image?: string; video?: string; position?: string; titre: string; sousTitre?: string; numero: number }

export default function IconiquesGrille({ items, onOpen }: { items: CaseGrille[]; onOpen: (idx: number) => void }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-0 border-t border-black">
      {items.map((it, idx) => (
        <button key={it.key} type="button" onClick={() => onOpen(idx)} className="group text-left pb-4 flex flex-col justify-start items-stretch w-full">
          <div className="relative overflow-hidden bg-gray-100" style={{ aspectRatio: '9 / 16' }}>
            {it.video ? (
              <LazyAutoplayVideo src={it.video} className="absolute inset-0 w-full h-full object-cover" />
            ) : it.image ? (
              <img
                src={it.image}
                alt={it.titre}
                loading={idx < 8 ? 'eager' : 'lazy'}
                className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-105"
                style={{ objectPosition: it.position }}
              />
            ) : null}
          </div>
          <div className="text-center pt-3 px-2" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
            <p className="uppercase font-bold line-clamp-2" style={{ fontSize: '13px', letterSpacing: '0.04em' }}>{it.titre}</p>
            <p className="uppercase truncate mt-0.5" style={{ fontSize: '11px', color: '#888', letterSpacing: '0.04em' }}>
              #{it.numero}{it.sousTitre ? ` — ${it.sousTitre}` : ''}
            </p>
          </div>
        </button>
      ))}
    </div>
  )
}
