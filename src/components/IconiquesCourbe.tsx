'use client'

// Galerie « courbe » (DA type studio) : panneaux verticaux en ligne, défilement horizontal,
// les panneaux pivotent selon leur position (effet cylindre concave : bords plus grands, centre plus petit).
// La molette verticale fait défiler horizontalement tant qu'il reste de la place.
import { useEffect, useRef } from 'react'

export type PanneauCourbe = { key: string; image?: string; position?: string; titre: string; sousTitre?: string; numero: number }

export default function IconiquesCourbe({ items, onOpen }: { items: PanneauCourbe[]; onOpen: (idx: number) => void }) {
  const piste = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = piste.current
    if (!el) return
    let raf = 0
    const maj = () => {
      raf = 0
      const vw = window.innerWidth
      for (const p of Array.from(el.children) as HTMLElement[]) {
        const r = p.getBoundingClientRect()
        const d = Math.max(-1.3, Math.min(1.3, (r.left + r.width / 2 - vw / 2) / (vw / 2)))
        const panneau = p.firstElementChild as HTMLElement | null
        if (panneau) panneau.style.transform = `perspective(1400px) rotateY(${(-d * 22).toFixed(2)}deg) scale(${(0.9 + 0.1 * d * d).toFixed(3)})`
      }
    }
    const demande = () => { if (!raf) raf = requestAnimationFrame(maj) }
    // Molette verticale → défilement horizontal (on rend la main à la page aux extrémités)
    const molette = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      const max = el.scrollWidth - el.clientWidth
      if ((e.deltaY > 0 && el.scrollLeft >= max - 1) || (e.deltaY < 0 && el.scrollLeft <= 0)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    maj()
    el.addEventListener('scroll', demande, { passive: true })
    el.addEventListener('wheel', molette, { passive: false })
    window.addEventListener('resize', demande)
    return () => {
      el.removeEventListener('scroll', demande)
      el.removeEventListener('wheel', molette)
      window.removeEventListener('resize', demande)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [items.length])

  return (
    <div className="bg-white py-8 md:py-12">
      <style>{`.courbe-piste::-webkit-scrollbar { display: none }`}</style>
      <div
        ref={piste}
        className="courbe-piste flex gap-2 md:gap-3 overflow-x-auto px-[6vw]"
        style={{ scrollbarWidth: 'none', scrollSnapType: 'x proximity' }}
      >
        {items.map((it, idx) => (
          <button
            key={it.key}
            type="button"
            onClick={() => onOpen(idx)}
            className="group shrink-0 text-left w-[46vw] sm:w-[30vw] md:w-[20vw] lg:w-[16vw]"
            style={{ scrollSnapAlign: 'center' }}
          >
            <div className="will-change-transform" style={{ transformOrigin: 'center center' }}>
              <div className="relative overflow-hidden bg-gray-100 h-[58vh] md:h-[62vh]">
                {it.image && (
                  <img
                    src={it.image}
                    alt={it.titre}
                    loading={idx < 8 ? 'eager' : 'lazy'}
                    className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-105"
                    style={{ objectPosition: it.position }}
                  />
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-2" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
                <span className="uppercase font-bold truncate" style={{ fontSize: '9px', letterSpacing: '0.04em' }}>{it.titre}</span>
                <span className="shrink-0" style={{ fontSize: '9px', color: '#888' }}>#{it.numero}</span>
              </div>
              {it.sousTitre && (
                <p className="uppercase truncate" style={{ fontSize: '9px', color: '#888', letterSpacing: '0.04em' }}>{it.sousTitre}</p>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
