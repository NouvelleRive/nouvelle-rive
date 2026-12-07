'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import PrixBlackWeek, { BadgeBlackWeek } from '@/components/PrixBlackWeek'
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'
import { Great_Vibes } from 'next/font/google'

const script = Great_Vibes({ weight: '400', subsets: ['latin'], display: 'swap' })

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
  const flocons = Array.from({ length: 28 }, (_, i) => i)
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <style>{`
        @keyframes noel-chute { from { transform: translateY(-20px) translateX(0) } to { transform: translateY(var(--h, 420px)) translateX(var(--x, 20px)) } }
        .noel-flocon { position: absolute; top: -20px; color: #9ec3ff; animation: noel-chute linear infinite; }
        @keyframes noel-clignote { 50% { opacity: 0 } }
        .noel-curseur { animation: noel-clignote 1s steps(1) infinite; }
        @media (prefers-reduced-motion: reduce) { .noel-flocon { display: none } }
      `}</style>
      {flocons.map(i => (
        <span key={i} className="noel-flocon" style={{
          left: `${(i * 37) % 100}%`,
          fontSize: `${8 + (i % 4) * 4}px`,
          animationDuration: `${7 + (i % 5) * 2}s`,
          animationDelay: `${-(i * 0.9)}s`,
          opacity: 0.5 + (i % 3) * 0.2,
          ['--x' as string]: `${(i % 2 ? 1 : -1) * (10 + (i % 4) * 8)}px`,
        }}>{i % 3 === 0 ? '✦' : '❄'}</span>
      ))}
    </div>
  )
}

// Bande bleue « Joyeuses fêtes » : écriture à la main qui se trace (contour), puis se remplit en blanc
function BandeFetes() {
  return (
    <div className="relative overflow-hidden flex items-center justify-center" style={{ background: bleu, height: 'clamp(110px, 16vw, 200px)' }}>
      <style>{`
        @keyframes fetes-trace { from { stroke-dashoffset: 1600 } to { stroke-dashoffset: 0 } }
        @keyframes fetes-remplit { from { fill-opacity: 0 } to { fill-opacity: 1 } }
        .fetes-texte { fill: #fff; fill-opacity: 0; stroke: #fff; stroke-width: 0.8; stroke-dasharray: 1600; stroke-dashoffset: 1600;
          animation: fetes-trace 3.2s ease-in-out .3s forwards, fetes-remplit 1s ease 3.1s forwards; }
        @media (prefers-reduced-motion: reduce) { .fetes-texte { animation: none; stroke-dashoffset: 0; fill-opacity: 1 } }
      `}</style>
      <svg viewBox="0 0 600 120" className="h-[85%] w-auto max-w-[92%]" role="img" aria-label="Joyeuses fêtes">
        <text x="300" y="88" textAnchor="middle" className={`fetes-texte ${script.className}`} style={{ fontSize: 92 }}>Joyeuses fêtes</text>
      </svg>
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
      {/* Ordi : vidéo (2 colonnes) + 6 pièces en 3×2, vidéo à gauche puis à droite */}
      {blocs.map((bloc, bi) => {
        const droite = bi % 2 === 1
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
      <div className="grid grid-cols-2 md:grid-cols-4" style={{ borderTop: '1px solid #000', borderLeft: '1px solid #000' }}>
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

// Tuiles qui défilent en boucle (fond blanc, photo + pastille grise), comme les catégories de l'accueil
function Defile({ titre, tuiles, lang }: { titre: string; tuiles: TuileCadeau[]; lang: 'fr' | 'en' }) {
  if (tuiles.length === 0) return null
  const serie = [...tuiles, ...tuiles, ...tuiles, ...tuiles]
  return (
    <section style={{ borderTop: '1px solid #000' }}>
      <style>{`
        @keyframes cadeaux-defile { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        .cadeaux-piste { display: flex; width: max-content; animation: cadeaux-defile 40s linear infinite; }
        .cadeaux-rangee:hover .cadeaux-piste { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) { .cadeaux-piste { animation: none; } }
      `}</style>
      <h2 className="px-6 md:px-12 py-10 text-center uppercase font-bold" style={{ fontSize: 'clamp(18px, 2.2vw, 28px)', letterSpacing: '-0.01em' }}>{titre}</h2>
      <div className="cadeaux-rangee overflow-hidden pb-12">
        <div className="cadeaux-piste">
          {serie.map((c, i) => (
            <Link key={i} href={c.href} className="group shrink-0 w-[44vw] sm:w-[28vw] md:w-[20vw] lg:w-[17vw] px-3 flex flex-col items-center" aria-hidden={i >= tuiles.length} tabIndex={i >= tuiles.length ? -1 : undefined}>
              <div className="w-full aspect-square bg-white flex items-center justify-center overflow-hidden">
                {c.image && <img src={getCloudinaryUrl(c.image, 500)} alt={t(c.fr, c.en, lang)} loading="lazy" className="w-[85%] h-[85%] object-contain group-hover:scale-105 transition duration-500" />}
              </div>
              <span className="mt-3 px-4 py-1.5 rounded-full whitespace-nowrap group-hover:bg-black group-hover:text-white transition-colors" style={{ background: '#d9d9d9', fontSize: '13px' }}>
                {t(c.fr, c.en, lang)}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function CadeauxNoelClient({ tuiles, specialBlocs, moins50 }: { tuiles: TuileCadeau[]; specialBlocs: { produits: PieceCadeau[]; video: string }[]; moins50: PieceCadeau[] }) {
  const lang = useLang()
  return (
    <main className="bg-white" style={{ fontFamily: font }}>
      <BandeFetes />
      <div className="relative px-6 md:px-12 pt-16 pb-12">
        <Neige />
        <h1 id="titre" className="relative uppercase font-bold" style={{ fontSize: 'clamp(32px, 8vw, 120px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
          Christmas gifts
        </h1>
      </div>
      <Defile titre={t('Nos plus beaux cadeaux', 'Our most beautiful gifts', lang)} tuiles={tuiles} lang={lang} />
      <div className="relative px-6 md:px-12 py-16 text-center" style={{ borderTop: '1px solid #000' }}>
        <Neige />
        <div className="relative"><Ecriture texte={'May all your delulu\nCome trululu'} /></div>
      </div>
      <SectionVideo titre={t('Special present for a special person', 'Special present for a special person', lang)} blocs={specialBlocs} />
      <Section titre={t('Trésors à moins de 50 €', 'Treasures under €50', lang)} pieces={moins50} />
    </main>
  )
}
