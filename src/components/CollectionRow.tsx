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
export default function CollectionRow({ title, produits, currentId }: { title: string; produits: CollectionRowItem[]; currentId?: string }) {
  if (produits.length === 0) return null
  return (
    <section style={{ borderTop: '1px solid #000', fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', background: '#fff' }}>
      <h2 className="uppercase px-6 lg:px-12 pt-12 pb-8" style={{ fontSize: 'clamp(20px, 3vw, 32px)', letterSpacing: '0.05em', fontWeight: 700 }}>
        {title}
      </h2>
      {/* Mobile : défilement horizontal, tuiles moitié d'écran (comme « Vous aimerez aussi ») ; desktop : une case par pièce */}
      <div className="flex overflow-x-auto snap-x snap-mandatory lg:grid lg:overflow-visible" style={{ gridTemplateColumns: `repeat(${produits.length}, minmax(0, 1fr))`, borderTop: '1px solid #000', borderBottom: '1px solid #000', scrollbarWidth: 'none' }}>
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
                  {p.nom.replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '').replace(/\b[A-Z]{2}\d{2}[_\s][A-Z]{2}\d{2}\b\s*/gi, '').trim() || p.nom.replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '')}
                </h3>
                <p style={{ fontSize: '11px' }}>{formatPrix(p.prix)} €</p>
              </div>
            </>
          )
          return current ? (
            <div key={p.id} className="flex flex-col shrink-0 w-1/2 snap-start lg:w-auto" style={{ borderRight: '1px solid #000' }}>{inner}</div>
          ) : (
            <Link key={p.id} href={`/${p.path}`} className="group flex flex-col shrink-0 w-1/2 snap-start lg:w-auto" style={{ borderRight: '1px solid #000' }}>{inner}</Link>
          )
        })}
      </div>
    </section>
  )
}
