'use client'

// Galerie « courbe » (DA type studio) : panneaux verticaux plein écran en ligne, jointifs,
// qui pivotent selon leur position (effet cylindre concave). Défilement horizontal en boucle
// infinie : la liste est rendue 3 fois et on recale le scroll sur la copie du milieu.
// Défilement automatique continu, en pause au survol / pendant une interaction.
import { useEffect, useRef } from 'react'

export type PanneauCourbe = { key: string; image?: string; position?: string; titre: string; sousTitre?: string; numero: number }

const COPIES = 3
const VITESSE = 0.6 // px par frame (~36 px/s)

export default function IconiquesCourbe({ items, onOpen, titre }: { items: PanneauCourbe[]; onOpen: (idx: number) => void; titre?: React.ReactNode }) {
  const piste = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = piste.current
    if (!el || items.length === 0) return
    let raf = 0
    let pause = false
    let reprise = 0 // timestamp avant lequel l'auto-défilement reste en pause (après une interaction)
    const largeurCopie = () => el.scrollWidth / COPIES
    let pos = largeurCopie()
    el.scrollLeft = pos

    const courbe = () => {
      const vw = window.innerWidth
      for (const p of Array.from(el.children) as HTMLElement[]) {
        const r = p.getBoundingClientRect()
        if (r.right < -vw || r.left > 2 * vw) continue
        const d = Math.max(-1.3, Math.min(1.3, (r.left + r.width / 2 - vw / 2) / (vw / 2)))
        const panneau = p.firstElementChild as HTMLElement | null
        // scaleX(1/cos) compense le rétrécissement dû à la rotation : panneaux jointifs, pas de blanc entre eux
        const a = -d * 22
        if (panneau) panneau.style.transform = `perspective(1400px) rotateY(${a.toFixed(2)}deg) scaleX(${(1 / Math.cos((a * Math.PI) / 180)).toFixed(4)})`
      }
    }
    // Boucle : on reste toujours dans la copie du milieu
    const recale = () => {
      const w = largeurCopie()
      if (el.scrollLeft < w * 0.5) el.scrollLeft += w
      else if (el.scrollLeft > w * 1.5) el.scrollLeft -= w
    }

    const tick = (t: number) => {
      if (!pause && t > reprise) {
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

    const stop = () => { pause = true }
    const go = () => { pause = false }
    const interaction = () => { reprise = performance.now() + 2500 }
    el.addEventListener('mouseenter', stop)
    el.addEventListener('mouseleave', go)
    el.addEventListener('wheel', interaction, { passive: true })
    el.addEventListener('touchstart', interaction, { passive: true })
    el.addEventListener('touchmove', interaction, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('mouseenter', stop)
      el.removeEventListener('mouseleave', go)
      el.removeEventListener('wheel', interaction)
      el.removeEventListener('touchstart', interaction)
      el.removeEventListener('touchmove', interaction)
    }
  }, [items.length])

  const rendu = Array.from({ length: COPIES }, (_, c) => items.map((it, idx) => ({ it, idx, c }))).flat()

  return (
    <div className="relative bg-white pb-3 border-t border-black">
      <style>{`.courbe-piste::-webkit-scrollbar { display: none }`}</style>
      {titre && (
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-center text-center px-6 pointer-events-none h-[calc(100svh-150px)]">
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
            className="group shrink-0 text-left"
            style={{ width: 'min(calc((100svh - 150px) * 0.8), 85vw)' }}
            aria-hidden={c !== 1 || undefined}
            tabIndex={c !== 1 ? -1 : undefined}
          >
            <div className="will-change-transform" style={{ transformOrigin: 'center center' }}>
              <div className="relative overflow-hidden bg-gray-100 h-[calc(100svh-150px)]">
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
              <div className="flex items-baseline justify-between gap-2 pt-2 px-2" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
                <span className="uppercase font-bold truncate" style={{ fontSize: '9px', letterSpacing: '0.04em' }}>{it.titre}</span>
                <span className="shrink-0" style={{ fontSize: '9px', color: '#888' }}>#{it.numero}</span>
              </div>
              {it.sousTitre && (
                <p className="uppercase truncate px-2" style={{ fontSize: '9px', color: '#888', letterSpacing: '0.04em' }}>{it.sousTitre}</p>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
