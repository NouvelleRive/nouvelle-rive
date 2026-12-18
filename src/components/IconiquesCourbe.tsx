'use client'

// Galerie (DA type studio) : panneaux verticaux plein écran en ligne, droits et jointifs.
// Défilement horizontal en boucle
// infinie : la liste est rendue 3 fois et on recale le scroll sur la copie du milieu.
// Défilement automatique continu (pas de pause au survol).
import { useEffect, useRef } from 'react'

export type PanneauCourbe = { key: string; image?: string; position?: string; titre: string; sousTitre?: string; numero: number }

const COPIES = 3
const VITESSE = 1.6 // px par frame (~100 px/s)
// Hauteur des panneaux : plein écran moins l'en-tête et la légende (titre de la pièce visible)
const HAUTEUR = 'calc(100svh - 230px)'

export default function IconiquesCourbe({ items, onOpen, titre }: { items: PanneauCourbe[]; onOpen: (idx: number) => void; titre?: React.ReactNode }) {
  const piste = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = piste.current
    if (!el || items.length === 0) return
    let raf = 0
    let reprise = 0 // timestamp avant lequel l'auto-défilement reste en pause (après une interaction)
    const largeurCopie = () => el.scrollWidth / COPIES
    let pos = largeurCopie()
    el.scrollLeft = pos

    // Boucle : on reste toujours dans la copie du milieu
    const recale = () => {
      const w = largeurCopie()
      if (el.scrollLeft < w * 0.5) el.scrollLeft += w
      else if (el.scrollLeft > w * 1.5) el.scrollLeft -= w
    }

    // Effet cylindre (type Kargo) : chaque panneau pivote selon sa distance au centre de l'écran
    // (bords plus grands et tournés vers nous, centre plus petit). Seuls les panneaux visibles sont recalculés.
    const courbe = () => {
      const vw = window.innerWidth
      for (const p of Array.from(el.children) as HTMLElement[]) {
        const r = p.getBoundingClientRect()
        if (r.right < -100 || r.left > vw + 100) continue
        const panneau = p.firstElementChild as HTMLElement | null
        // Mobile : pas de courbe (panneaux droits et jointifs, aucun écart blanc)
        if (vw < 768) { if (panneau && panneau.style.transform) panneau.style.transform = ''; continue }
        const d = Math.max(-1.3, Math.min(1.3, (r.left + r.width / 2 - vw / 2) / (vw / 2)))
        if (panneau) panneau.style.transform =`perspective(1400px) rotateY(${(-d * 22).toFixed(2)}deg) scale(${(0.9 + 0.1 * d * d).toFixed(3)})`
      }
    }

    const tick = (t: number) => {
      if (t > reprise) {
        if (Math.abs(el.scrollLeft - pos) > 2) pos = el.scrollLeft // l'utilisateur a bougé : on repart de là
        pos += VITESSE
        el.scrollLeft = pos
      }
      recale()
      pos = Math.abs(el.scrollLeft - pos) > 2 ? el.scrollLeft : pos
      courbe()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    // Pas de pause au survol ; courte pause seulement quand on fait défiler soi-même
    const interaction = () => { reprise = performance.now() + 1500 }
    el.addEventListener('wheel', interaction, { passive: true })
    el.addEventListener('touchstart', interaction, { passive: true })
    el.addEventListener('touchmove', interaction, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('wheel', interaction)
      el.removeEventListener('touchstart', interaction)
      el.removeEventListener('touchmove', interaction)
    }
  }, [items.length])

  const rendu = Array.from({ length: COPIES }, (_, c) => items.map((it, idx) => ({ it, idx, c }))).flat()

  return (
    <div className="relative bg-white pb-3 border-t border-black">
      <style>{`.courbe-piste::-webkit-scrollbar { display: none } .titre-courbe br { display: none }
        .courbe-hauteur { height: ${HAUTEUR} } .courbe-panneau { width: min(calc(${HAUTEUR} * 0.56), 60vw) }
        @media (max-width: 767px) { .courbe-hauteur { height: 75vw } .courbe-panneau { width: 75vw } }`}</style>
      {titre && (
        <div className="courbe-hauteur absolute inset-x-0 top-0 z-10 flex items-center justify-center text-center px-6 pointer-events-none">
          {titre}
        </div>
      )}
      <div
        ref={piste}
        className="courbe-piste flex gap-0 overflow-x-auto"
        style={{ scrollbarWidth: 'none' }}
      >
        {rendu.map(({ it, idx, c }) => (
          <button
            key={`${c}-${it.key}`}
            type="button"
            onClick={() => onOpen(idx)}
            className="courbe-panneau group shrink-0 text-left"
            aria-hidden={c !== 1 || undefined}
            tabIndex={c !== 1 ? -1 : undefined}
          >
            <div className="will-change-transform" style={{ transformOrigin: 'center center' }}>
              <div className="courbe-hauteur relative overflow-hidden bg-gray-100">
                {it.image && (
                  <img
                    src={it.image}
                    alt={c === 1 ? it.titre : ''}
                    loading={c === 1 && idx < 4 ? 'eager' : 'lazy'}
                    className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-105"
                    style={{ objectPosition: it.position }}
                  />
                )}
              </div>
              <div className="text-center pt-3 px-2" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
                <p className="uppercase font-bold line-clamp-2" style={{ fontSize: '13px', letterSpacing: '0.04em' }}>{it.titre}</p>
                <p className="uppercase truncate mt-0.5" style={{ fontSize: '11px', color: '#888', letterSpacing: '0.04em' }}>
                  #{it.numero}{it.sousTitre ? ` — ${it.sousTitre}` : ''}
                </p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
