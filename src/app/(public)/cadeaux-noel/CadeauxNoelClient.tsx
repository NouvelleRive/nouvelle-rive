'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import PrixBlackWeek from '@/components/PrixBlackWeek'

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

export default function CadeauxNoelClient({ special, moins50, beaux }: { special: PieceCadeau[]; moins50: PieceCadeau[]; beaux: PieceCadeau[] }) {
  const lang = useLang()
  return (
    <main className="bg-white" style={{ fontFamily: font }}>
      <div className="px-6 md:px-12 pt-16 pb-12">
        <h1 id="titre" className="uppercase font-bold" style={{ fontSize: 'clamp(32px, 8vw, 120px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
          {t('Cadeaux de Noël', 'Christmas gifts', lang)}
        </h1>
        <div className="mt-8"><Ecriture texte="May all your delulu come trululu" /></div>
      </div>
      <Section titre={t('Special present for a special person', 'Special present for a special person', lang)} pieces={special} />
      <Section titre={t('Trésors à moins de 50 €', 'Treasures under €50', lang)} pieces={moins50} />
      <Section titre={t('Nos plus beaux cadeaux', 'Our most beautiful gifts', lang)} pieces={beaux} />
    </main>
  )
}
