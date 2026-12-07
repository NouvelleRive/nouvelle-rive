'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import PrixBlackWeek from '@/components/PrixBlackWeek'

export type TuileCadeau = { fr: string; en: string; href: string; image: string }
export type PieceCadeau = { id: string; nom: string; marque: string; prix: number; remiseBlackWeek: number; image: string; href: string; likes: number }

const font = '"Helvetica Neue", Helvetica, Arial, sans-serif'
const bleu = '#0000FF'

// Machine à écrire (mot par mot), lancée quand le texte devient visible
function Ecriture({ texte }: { texte: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [n, setN] = useState(0)
  const mots = texte.split(/(?<=\s)/)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let id: ReturnType<typeof setInterval> | undefined
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      let i = 0
      id = setInterval(() => { i++; setN(i); if (i >= mots.length && id) clearInterval(id) }, 180)
    }, { threshold: 0.3 })
    io.observe(el)
    return () => { io.disconnect(); if (id) clearInterval(id) }
  }, [texte]) // eslint-disable-line react-hooks/exhaustive-deps
  const visible = mots.slice(0, n).join('')
  return (
    <p ref={ref} className="uppercase font-bold" style={{ fontSize: 'clamp(18px, 2.2vw, 28px)', letterSpacing: '-0.01em', color: bleu }}>
      {visible}{n > 0 && n < mots.length && <span className="animate-pulse">|</span>}
      <span aria-hidden style={{ visibility: 'hidden' }}>{texte.slice(visible.length)}</span>
    </p>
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

export default function CadeauxNoelClient({ tuiles, special, moins50 }: { tuiles: TuileCadeau[]; special: PieceCadeau[]; moins50: PieceCadeau[] }) {
  const lang = useLang()
  return (
    <main className="bg-white" style={{ fontFamily: font }}>
      <div className="px-6 md:px-12 pt-16 pb-12">
        <h1 id="titre" className="uppercase font-bold" style={{ fontSize: 'clamp(32px, 8vw, 120px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
          {t('Cadeaux de Noël', 'Christmas gifts', lang)}
        </h1>
        <div className="mt-8"><Ecriture texte="May all your delulu come trululu" /></div>
      </div>
      <Defile titre={t('Nos plus beaux cadeaux', 'Our most beautiful gifts', lang)} tuiles={tuiles} lang={lang} />
      <Section titre={t('Special present for a special person', 'Special present for a special person', lang)} pieces={special} />
      <Section titre={t('Trésors à moins de 50 €', 'Treasures under €50', lang)} pieces={moins50} />
    </main>
  )
}
