'use client'

import Link from 'next/link'
import { formatPrix } from '@/lib/formatPrix'

export type CollectionRowItem = {
  id: string
  nom: string
  prix: number
  imageUrl: string | null
  path: string
}

// Une ligne de pièces (autant de cases que de pièces). La pièce `currentId` est soulignée et non cliquable.
// `compact` : version colonne de droite de la fiche (titre comme les accordéons, cadre complet).
export default function CollectionRow({ title, produits, currentId, compact = false }: { title: string; produits: CollectionRowItem[]; currentId?: string; compact?: boolean }) {
  if (produits.length === 0) return null
  return (
    <section style={{ borderTop: compact ? undefined : '1px solid #000', fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', background: '#fff' }}>
      {compact ? (
        <h2 className="uppercase m-0 py-5" style={{ fontSize: '13px', letterSpacing: '0.05em', fontWeight: 400 }}>{title}</h2>
      ) : (
        <h2 className="uppercase px-6 lg:px-12 pt-12 pb-8" style={{ fontSize: 'clamp(20px, 3vw, 32px)', letterSpacing: '0.05em', fontWeight: 700 }}>
          {title}
        </h2>
      )}
      <div className="grid" style={{ gridTemplateColumns: `repeat(${produits.length}, minmax(0, 1fr))`, borderTop: '1px solid #000', borderBottom: '1px solid #000', borderLeft: compact ? '1px solid #000' : undefined }}>
        {produits.map((p) => {
          const current = p.id === currentId
          const inner = (
            <>
              <div className="aspect-square overflow-hidden bg-white">
                {p.imageUrl && (
                  <img src={p.imageUrl} alt={p.nom} loading="lazy" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                )}
              </div>
              <div className="py-2 md:py-3 px-1 md:px-2 text-center bg-white">
                <h3 className={`uppercase font-semibold line-clamp-2 mb-1 ${current ? 'underline' : ''}`} style={{ fontSize: '11px', letterSpacing: '0.05em' }}>
                  {p.nom.replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '').replace(/\b[A-Z]{2}\d{2}[_\s][A-Z]{2}\d{2}\b\s*/gi, '')}
                </h3>
                <p style={{ fontSize: '11px' }}>{formatPrix(p.prix)} €</p>
              </div>
            </>
          )
          return current ? (
            <div key={p.id} className="flex flex-col" style={{ borderRight: '1px solid #000' }}>{inner}</div>
          ) : (
            <Link key={p.id} href={`/${p.path}`} className="group flex flex-col" style={{ borderRight: '1px solid #000' }}>{inner}</Link>
          )
        })}
      </div>
    </section>
  )
}
