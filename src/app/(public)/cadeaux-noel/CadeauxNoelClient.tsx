'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import PrixBlackWeek, { BadgeBlackWeek } from '@/components/PrixBlackWeek'
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'

export type TuileCadeau = { fr: string; en: string; href: string; image: string }
export type PieceCadeau = { id: string; nom: string; marque: string; prix: number; remiseBlackWeek: number; image: string; href: string; likes: number }

const font = '"Helvetica Neue", Helvetica, Arial, sans-serif'
const bleu = '#0000FF'

// Machine à écrire lettre par lettre, police machine à écrire, curseur qui clignote (démarre à l'arrivée sur la page)
function Ecriture({ texte }: { texte: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    let i = 0
    let id: ReturnType<typeof setInterval> | undefined
    const depart = setTimeout(() => {
      id = setInterval(() => { i++; setN(i); if (i >= texte.length && id) clearInterval(id) }, 90)
    }, 700)
    return () => { clearTimeout(depart); if (id) clearInterval(id) }
  }, [texte])
  return (
    <p style={{ fontFamily: '"American Typewriter", "Courier New", Courier, monospace', fontSize: 'clamp(22px, 3.2vw, 42px)', color: bleu, letterSpacing: '0.02em', whiteSpace: 'pre-line', lineHeight: 1.3 }}>
      {texte.slice(0, n)}
      <span className="noel-curseur">|</span>
      <span aria-hidden style={{ visibility: 'hidden' }}>{texte.slice(n)}</span>
    </p>
  )
}

// Neige qui tombe (CSS pur, quelques flocons, ne bloque aucun clic)
function Neige() {
  const flocons = Array.from({ length: 70 }, (_, i) => i)
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden" style={{ zIndex: 45 }}>
      <style>{`
        @keyframes noel-chute { from { transform: translateY(-20px) translateX(0) } to { transform: translateY(calc(100vh + 40px)) translateX(var(--x, 20px)) } }
        .noel-flocon { position: absolute; top: -20px; color: #7fb0ff; animation: noel-chute linear infinite; font-size: calc(var(--t) * 1px); }
        @media (max-width: 767px) { .noel-flocon { font-size: calc(var(--t) * 0.6px); } }
        @keyframes noel-clignote { 50% { opacity: 0 } }
        .noel-curseur { animation: noel-clignote 1s steps(1) infinite; }
        @media (prefers-reduced-motion: reduce) { .noel-flocon { display: none } }
      `}</style>
      {flocons.map(i => (
        <span key={i} className="noel-flocon" style={{
          left: `${(i * 37) % 100}%`,
          ['--t' as string]: 8 + (i % 4) * 4,
          animationDuration: `${7 + (i % 5) * 2}s`,
          animationDelay: `${-(i * 0.9)}s`,
          opacity: 0.5 + (i % 3) * 0.2,
          ['--x' as string]: `${(i % 2 ? 1 : -1) * (10 + (i % 4) * 8)}px`,
        }}>{i % 3 === 0 ? '✦' : '❄\uFE0E'}</span>
      ))}
    </div>
  )
}

// « Special present » : même visuel que les pièces fav de l'accueil (vidéo + 6 pièces, vidéo à gauche puis à droite)
function CartePiece({ p, className, style }: { p: PieceCadeau; className?: string; style?: React.CSSProperties }) {
  return (
    <Link href={p.href} className={`group flex flex-col ${className || ''}`} style={style}>
      <div className="aspect-square bg-white overflow-hidden relative">
        <BadgeBlackWeek remiseBlackWeek={p.remiseBlackWeek} />
        <img src={getCloudinaryUrl(p.image, 600)} alt={`${p.marque} ${p.nom}`.trim()} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
      </div>
      <div className="py-3 px-2 text-center">
        <h3 className="uppercase font-semibold" style={{ fontSize: '11px' }}>{p.nom}</h3>
        <p className="mt-1 uppercase" style={{ fontSize: '10px', color: '#666', minHeight: '1.2em' }}>{p.marque}</p>
        <p className="mt-1" style={{ fontSize: '11px' }}><PrixBlackWeek prix={p.prix} remiseBlackWeek={p.remiseBlackWeek} /></p>
      </div>
    </Link>
  )
}

function SectionVideo({ titre, blocs }: { titre: string; blocs: { produits: PieceCadeau[]; video: string }[] }) {
  if (blocs.length === 0) return null
  const tous = blocs.flatMap(b => b.produits)
  const videos = blocs.map(b => b.video).filter(Boolean)
  return (
    <section style={{ borderTop: '1px solid #000' }}>
      <h2 className="px-6 md:px-12 py-10 text-center uppercase font-bold" style={{ fontSize: 'clamp(18px, 2.2vw, 28px)', letterSpacing: '-0.01em', borderBottom: '1px solid #000' }}>{titre}</h2>
      {/* Mobile : 4 pièces en 2×2, puis les vidéos côte à côte, puis le reste (comme l'accueil) */}
      <div className="md:hidden">
        <div className="grid grid-cols-2">{tous.slice(0, 4).map((p, i) => <CartePiece key={p.id} p={p} style={{ borderRight: i % 2 === 0 ? '1px solid #000' : undefined, borderBottom: '1px solid #000' }} />)}</div>
        {videos.length > 0 && (
          <div className="grid grid-cols-2" style={{ borderBottom: '1px solid #000' }}>
            {videos.slice(0, 2).map((v, i) => (
              <div key={v + i} className={`relative bg-black overflow-hidden ${videos.length === 1 ? 'col-span-2 aspect-[4/5]' : 'aspect-[3/4]'}`} style={{ borderRight: i === 0 && videos.length > 1 ? '1px solid #000' : undefined }}>
                <div className="absolute inset-0"><LazyAutoplayVideo src={v} className="w-full h-full" /></div>
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2">{tous.slice(4).map((p, i) => <CartePiece key={p.id} p={p} style={{ borderRight: i % 2 === 0 ? '1px solid #000' : undefined, borderBottom: '1px solid #000' }} />)}</div>
      </div>
      {/* Ordi : vidéo (2 colonnes) + 6 pièces en 3×2, vidéo à droite, puis à gauche, puis à droite */}
      {blocs.map((bloc, bi) => {
        const droite = bi % 2 === 0
        return (
          <div key={bi} className="hidden md:grid grid-cols-5" style={{ borderBottom: '1px solid #000' }}>
            {bloc.video && (
              <div className={`relative bg-black overflow-hidden col-span-2 ${droite ? 'order-2' : ''}`} style={droite ? { borderLeft: '1px solid #000' } : { borderRight: '1px solid #000' }}>
                <div className="absolute inset-0"><LazyAutoplayVideo src={bloc.video} className="w-full h-full" /></div>
              </div>
            )}
            <div className={`grid ${bloc.video ? 'col-span-3 grid-cols-3' : 'col-span-5 grid-cols-6'}`}>
              {bloc.produits.map((p, i) => {
                const n = bloc.video ? 3 : 6
                const derniereLigne = i >= Math.floor((bloc.produits.length - 1) / n) * n
                return <CartePiece key={p.id} p={p} style={{ borderRight: (i + 1) % n !== 0 ? '1px solid #000' : undefined, borderBottom: derniereLigne ? undefined : '1px solid #000' }} />
              })}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function Section({ titre, pieces }: { titre: string; pieces: PieceCadeau[] }) {
  if (pieces.length === 0) return null
  return (
    <section style={{ borderTop: '1px solid #000' }}>
      <h2 className="px-6 md:px-12 py-10 text-center uppercase font-bold" style={{ fontSize: 'clamp(18px, 2.2vw, 28px)', letterSpacing: '-0.01em' }}>{titre}</h2>
      <div className={`grid grid-cols-2 ${pieces.length <= 2 ? '' : 'md:grid-cols-4'}`} style={{ borderTop: '1px solid #000', borderLeft: '1px solid #000' }}>
        {pieces.map(p => (
          <Link key={p.id} href={p.href} className="group flex flex-col" style={{ borderRight: '1px solid #000', borderBottom: '1px solid #000' }}>
            <div className="aspect-square bg-white overflow-hidden">
              <img src={getCloudinaryUrl(p.image, 600)} alt={`${p.marque} ${p.nom}`.trim()} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
            </div>
            <div className="py-3 px-2 text-center">
              <h3 className="uppercase font-semibold" style={{ fontSize: '11px' }}>{p.nom}</h3>
              <p className="mt-1 uppercase" style={{ fontSize: '10px', color: '#666', minHeight: '1.2em' }}>{p.marque}</p>
              <p className="mt-1" style={{ fontSize: '11px' }}><PrixBlackWeek prix={p.prix} remiseBlackWeek={p.remiseBlackWeek} /></p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}

// Tuiles qui défilent en boucle (fond blanc, photo + pastille grise), comme les catégories de l'accueil.
// Défilement piloté en JS pour que les flèches puissent l'accélérer (dans un sens ou dans l'autre).
function Defile({ titre, tuiles, lang }: { titre: string; tuiles: TuileCadeau[]; lang: 'fr' | 'en' }) {
  const piste = useRef<HTMLDivElement>(null)
  const pos = useRef(0)
  const reste = useRef(0) // distance supplémentaire à parcourir (flèches), consommée en douceur
  useEffect(() => {
    const el = piste.current
    if (!el) return
    const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let avant = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(now - avant, 100)
      avant = now
      const moitie = el.scrollWidth / 2
      if (moitie > 0) {
        const base = calme ? 0 : (moitie / 80000) * dt // un tour en 80 s
        const pas = reste.current * Math.min(1, dt / 120)
        reste.current -= pas
        pos.current = (((pos.current + base + pas) % moitie) + moitie) % moitie
        el.style.transform = `translateX(${-pos.current}px)`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  if (tuiles.length === 0) return null
  const serie = [...tuiles, ...tuiles, ...tuiles, ...tuiles]
  const pousser = (sens: 1 | -1) => {
    const tuile = piste.current?.firstElementChild as HTMLElement | null
    reste.current += sens * (tuile?.offsetWidth || 300) * 2
  }
  const fleche = 'w-11 h-11 rounded-full flex items-center justify-center hover:bg-black hover:text-white transition-colors'
  return (
    <section style={{ borderTop: '1px solid #000' }}>
      <h2 className="px-6 md:px-12 py-10 text-center uppercase font-bold" style={{ fontSize: 'clamp(18px, 2.2vw, 28px)', letterSpacing: '-0.01em' }}>{titre}</h2>
      <div className="overflow-hidden">
        <div ref={piste} className="flex w-max" style={{ willChange: 'transform' }}>
          {serie.map((c, i) => (
            <Link key={i} href={c.href} className="group shrink-0 w-[62vw] sm:w-[42vw] md:w-[30vw] px-1 flex flex-col items-center" aria-hidden={i >= tuiles.length} tabIndex={i >= tuiles.length ? -1 : undefined}>
              <div className="w-full aspect-square bg-white flex items-center justify-center overflow-hidden">
                {c.image && <img src={getCloudinaryUrl(c.image, 500)} alt={t(c.fr, c.en, lang)} loading="lazy" className="w-full h-full object-contain group-hover:scale-105 transition duration-500" />}
              </div>
              <span className="mt-3 px-4 py-1.5 rounded-full whitespace-nowrap group-hover:bg-black group-hover:text-white transition-colors" style={{ background: '#d9d9d9', fontSize: '14px' }}>
                {t(c.fr, c.en, lang)}
              </span>
            </Link>
          ))}
        </div>
      </div>
      <div className="flex justify-center gap-4 pt-6 pb-10">
        <button type="button" onClick={() => pousser(-1)} aria-label={t('Précédent', 'Previous', lang)} className={fleche} style={{ border: '1px solid #000', fontSize: '18px' }}>←</button>
        <button type="button" onClick={() => pousser(1)} aria-label={t('Suivant', 'Next', lang)} className={fleche} style={{ border: '1px solid #000', fontSize: '18px' }}>→</button>
      </div>
    </section>
  )
}

export default function CadeauxNoelClient({ tuiles, specialBlocs, moins50, pepites }: { tuiles: TuileCadeau[]; specialBlocs: { produits: PieceCadeau[]; video: string }[]; moins50: PieceCadeau[]; pepites: PieceCadeau[] }) {
  const lang = useLang()
  return (
    <main className="bg-white" style={{ fontFamily: font }}>
      <Neige />
      <div className="relative px-6 md:px-12 pt-16 pb-12">
        <h1 id="titre" className="relative uppercase font-bold" style={{ fontSize: 'clamp(32px, 8vw, 120px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
          Christmas gifts
        </h1>
      </div>
      <Defile titre={t('Nos plus beaux cadeaux', 'Our most beautiful gifts', lang)} tuiles={tuiles} lang={lang} />
      <Section titre={t('Pépites à moins de 20 €', 'Little gems under €20', lang)} pieces={pepites} />
      <div className="relative px-6 md:px-12 py-16 text-center" style={{ borderTop: '1px solid #000' }}>
        <div className="relative"><Ecriture texte={'May all your delulu\nCome trululu'} /></div>
      </div>
      <SectionVideo titre={t('Special present for a special person', 'Special present for a special person', lang)} blocs={specialBlocs} />
      <Section titre={t('Trésors à moins de 50 €', 'Treasures under €50', lang)} pieces={moins50} />
    </main>
  )
}
