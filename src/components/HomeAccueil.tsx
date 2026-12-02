'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import { OPERATION_EN_COURS, libelleMaj } from '@/lib/remiseOperation'

export type HomeChineuse = {
  nom: string
  slug: string
  imageUrl: string
  imagePosition: string
  accroche: string
  accrocheEn: string
}

export type HomeCategorie = { slug: string; fr: string; en: string; image: string }

// Tuiles collections : `image` à renseigner avec les photos (vide = tuile noire typo blanche).
const COLLECTIONS: { href: string; fr: string; en: string; image: string; operation?: boolean }[] = [
  { href: '/coups-de-coeur#titre', fr: 'Pièces fav', en: 'Favourites', image: '' },
  { href: '/hiver#titre', fr: 'Hiver', en: 'Winter', image: '' },
  { href: '/luxe#titre', fr: 'Luxe', en: 'Luxury', image: '' },
  { href: '/black-week#titre', fr: '', en: '', image: '', operation: true },
]

// Commentaires clientes (bulles façon Instagram). À remplir avec les vrais commentaires.
// Section masquée tant que la liste est vide.
// Vrais messages reçus en DM, simplifiés et anonymisés (initiale seulement).
const AVIS: { pseudo: string; texte: string; texteEn?: string }[] = [
  {
    pseudo: '@t•••',
    texte: 'Les deux vestes sont arrivées. Merci mille fois, elles sont superbes !!',
    texteEn: 'Both jackets have arrived. Thank you so much, they are great!!',
  },
  {
    pseudo: '@a•••',
    texte: 'Je suis passée à la boutique il y a quelques semaines et j’ai tout adoré. Vous avez de si belles pièces !',
    texteEn: 'I visited your store a few weeks ago and absolutely loved everything. You have such beautiful pieces!',
  },
  {
    pseudo: '@e•••',
    texte: 'Tellement heureuse d’avoir trouvé une boutique et des gens aussi merveilleux.',
    texteEn: 'So happy to have found such a wonderful shop and people.',
  },
  {
    pseudo: '@a•••',
    texte: 'Merci encore pour votre aide et votre gentillesse !',
    texteEn: 'Thank you again for your help and kindness!',
  },
]

const font = '"Helvetica Neue", Helvetica, Arial, sans-serif'
const bleu = '#0000FF'

// Machine à écrire (même effet que les pages créatrice), lancée quand le bloc devient visible.
function Typewriter({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [started, setStarted] = useState(false)
  const [shown, setShown] = useState('')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setStarted(true); io.disconnect() }
    }, { threshold: 0.4 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!started) return
    setShown('')
    let i = 0
    const id = setInterval(() => {
      i++
      setShown(text.slice(0, i))
      if (i >= text.length) clearInterval(id)
    }, 55)
    return () => clearInterval(id)
  }, [started, text])

  return (
    <span ref={ref}>
      {shown}
      {shown.length < text.length && <span className="animate-pulse">|</span>}
      {/* réserve la hauteur finale pour éviter le saut de mise en page */}
      <span aria-hidden style={{ visibility: 'hidden' }}>{text.slice(shown.length)}</span>
    </span>
  )
}

function ToutVoir({ href, lang }: { href: string; lang: 'fr' | 'en' }) {
  return (
    <div className="flex justify-center py-6" style={{ borderBottom: '1px solid #000' }}>
      <Link
        href={href}
        className="px-6 py-2 border border-black hover:bg-black hover:text-white transition-all duration-200 uppercase"
        style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}
      >
        {t('Tout voir', 'See all', lang)}
      </Link>
    </div>
  )
}

export default function HomeAccueil({
  chineuses,
  categories,
  operationActive,
}: {
  chineuses: HomeChineuse[]
  categories: HomeCategorie[]
  operationActive: boolean
}) {
  const lang = useLang()
  const collections = COLLECTIONS.filter(c => !c.operation || operationActive)
  const ligne1 = categories.filter((_, i) => i % 2 === 0)
  const ligne2 = categories.filter((_, i) => i % 2 === 1)

  return (
    <main className="bg-white" style={{ fontFamily: font }}>
      <style>{`
        @keyframes home-defile { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        .home-track { display: flex; width: max-content; animation: home-defile var(--d, 60s) linear infinite; }
        .home-track.reverse { animation-direction: reverse; }
        .home-row:hover .home-track { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) { .home-track { animation: none; } }
      `}</style>

      {/* Présentation */}
      <section className="px-6 md:px-12 py-16 md:py-28" style={{ borderBottom: '1px solid #000' }}>
        <h1
          className="uppercase font-bold"
          style={{ fontSize: 'clamp(30px, 6.5vw, 96px)', letterSpacing: '-0.03em', lineHeight: 0.95, color: bleu }}
        >
          <Typewriter text={t('Nous ne sommes pas qu’un physique.', 'We are more than a pretty face.', lang)} />
        </h1>
        <p className="mt-10 max-w-2xl" style={{ fontSize: 'clamp(15px, 1.6vw, 19px)', lineHeight: 1.7 }}>
          {t(
            'NOUVELLE RIVE, c’est l’endroit où l’on croise des pièces qui ont vécu, et des copines aussi belles dedans que dehors. Ici, on s’habille avec la tête autant qu’avec le cœur.',
            'NOUVELLE RIVE is where you meet pieces that have lived, and friends as beautiful inside as out. Here, we dress with our heads as much as our hearts.',
            lang
          )}
        </p>
        <p className="mt-6 max-w-2xl uppercase" style={{ fontSize: '11px', letterSpacing: '0.15em', lineHeight: 1.9 }}>
          {t(
            'Un portant = une chineuse ou une upcycleuse différente. Chacune son œil, son époque, son obsession.',
            'One rail = one different curator or upcycler. Each with her own eye, her own era, her own obsession.',
            lang
          )}
        </p>
      </section>

      {/* Chineuses */}
      {chineuses.length > 0 && (
        <section>
          <Link href="/nos-creatrices#titre" className="block px-6 md:px-12 pt-14 pb-8 group">
            <h2
              className="uppercase font-bold group-hover:text-[#0000FF] transition-colors"
              style={{ fontSize: 'clamp(26px, 5vw, 72px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}
            >
              {t('Découvrez nos expertes', 'Meet our experts', lang)} →
            </h2>
            <p className="mt-3 uppercase" style={{ fontSize: '11px', letterSpacing: '0.15em', color: bleu }}>
              {t('Les yeux les plus aiguisés de Paris', 'The sharpest eyes in Paris', lang)}
            </p>
          </Link>
          <div className="home-row overflow-hidden" style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
            <div className="home-track" style={{ ['--d' as string]: `${Math.max(40, chineuses.length * 6)}s` }}>
              {[...chineuses, ...chineuses].map((c, i) => (
                <Link
                  key={`${c.slug}-${i}`}
                  href={`/nos-creatrices/${c.slug}`}
                  className="group shrink-0 w-[62vw] sm:w-[34vw] md:w-[24vw] lg:w-[19vw]"
                  style={{ borderRight: '1px solid #000' }}
                  aria-hidden={i >= chineuses.length}
                  tabIndex={i >= chineuses.length ? -1 : undefined}
                >
                  <div className="aspect-[3/4] overflow-hidden bg-gray-100">
                    <img
                      src={c.imageUrl}
                      alt={c.nom}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      style={{ objectPosition: c.imagePosition }}
                    />
                  </div>
                  <div className="px-3 py-4" style={{ borderTop: '1px solid #000' }}>
                    <p className="uppercase font-semibold" style={{ fontSize: '11px' }}>{c.nom}</p>
                    <p className="mt-2 uppercase line-clamp-3" style={{ fontSize: '10px', letterSpacing: '0.06em', lineHeight: 1.6, color: bleu }}>
                      {lang === 'en' ? c.accrocheEn || c.accroche : c.accroche}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
          <ToutVoir href="/nos-creatrices#titre" lang={lang} />
        </section>
      )}

      {/* Collections */}
      <section className="grid grid-cols-2" style={{ borderBottom: '1px solid #000' }}>
        {collections.map((c, i) => {
          const label = c.operation ? libelleMaj(OPERATION_EN_COURS) : t(c.fr, c.en, lang)
          return (
            <Link
              key={c.href}
              href={c.href}
              className="group relative aspect-square overflow-hidden bg-black"
              style={{
                borderRight: i % 2 === 0 ? '1px solid #000' : undefined,
                borderTop: i >= 2 ? '1px solid #000' : undefined,
                background: c.operation && !c.image ? bleu : undefined,
              }}
            >
              {c.image && (
                <img src={c.image} alt={label} loading="lazy" className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-700" />
              )}
              <span
                className="absolute left-4 bottom-4 md:left-8 md:bottom-8 uppercase font-bold text-white"
                style={{ fontSize: 'clamp(20px, 4.5vw, 64px)', letterSpacing: '-0.02em', lineHeight: 0.95, textShadow: c.image ? '0 1px 12px rgba(0,0,0,.35)' : undefined }}
              >
                {label}
              </span>
            </Link>
          )
        })}
      </section>

      {/* Catégories produit : 2 lignes qui défilent en sens inverse */}
      {categories.length > 0 && (
        <section>
          <h2 className="px-6 md:px-12 pt-14 pb-8 uppercase font-bold" style={{ fontSize: 'clamp(26px, 5vw, 72px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
            {t('Par catégorie', 'Shop by category', lang)}
          </h2>
          <div style={{ borderTop: '1px solid #000' }}>
            {[ligne1, ligne2].map((ligne, li) => ligne.length > 0 && (
              <div key={li} className="home-row overflow-hidden" style={{ borderBottom: '1px solid #000' }}>
                <div className={`home-track${li === 1 ? ' reverse' : ''}`} style={{ ['--d' as string]: `${Math.max(30, ligne.length * 5)}s` }}>
                  {[...ligne, ...ligne, ...ligne, ...ligne].map((c, i) => (
                    <Link
                      key={`${c.slug}-${i}`}
                      href={`/${c.slug}#titre`}
                      className="group shrink-0 w-[42vw] sm:w-[26vw] md:w-[18vw] lg:w-[14vw]"
                      style={{ borderRight: '1px solid #000' }}
                      aria-hidden={i >= ligne.length}
                      tabIndex={i >= ligne.length ? -1 : undefined}
                    >
                      <div className="aspect-square overflow-hidden bg-white flex items-center justify-center">
                        {c.image ? (
                          <img
                            src={getCloudinaryUrl(c.image, 500)}
                            alt={t(c.fr, c.en, lang)}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                          />
                        ) : (
                          <span className="px-3 text-center uppercase font-bold group-hover:text-[#0000FF] transition-colors" style={{ fontSize: 'clamp(18px, 2.4vw, 32px)', letterSpacing: '-0.02em', lineHeight: 1 }}>
                            {t(c.fr, c.en, lang)}
                          </span>
                        )}
                      </div>
                      <p className="py-3 text-center uppercase font-semibold group-hover:text-[#0000FF]" style={{ fontSize: '11px', letterSpacing: '0.1em', borderTop: '1px solid #000' }}>
                        {t(c.fr, c.en, lang)}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <ToutVoir href="/boutique#titre" lang={lang} />
        </section>
      )}

      {/* Avis clientes : bulles façon commentaires Instagram */}
      {AVIS.length > 0 && (
        <section className="pb-14" style={{ borderBottom: '1px solid #000' }}>
          <h2 className="px-6 md:px-12 pt-14 pb-8 uppercase font-bold" style={{ fontSize: 'clamp(26px, 5vw, 72px)', letterSpacing: '-0.03em', lineHeight: 0.95 }}>
            {t('Elles en parlent', 'They say', lang)}
          </h2>
          <div className="home-row overflow-hidden">
            <div className="home-track items-start gap-4 px-2" style={{ ['--d' as string]: `${Math.max(40, AVIS.length * 8)}s` }}>
              {[...AVIS, ...AVIS, ...AVIS, ...AVIS].map((a, i) => (
                <div key={i} className="shrink-0 w-[78vw] sm:w-[340px] flex items-start gap-3" aria-hidden={i >= AVIS.length}>
                  <div
                    className="shrink-0 w-10 h-10 rounded-full p-[2px]"
                    style={{ background: 'linear-gradient(45deg, #feda75, #fa7e1e, #d62976, #962fbf, #4f5bd5)' }}
                  >
                    <div className="w-full h-full rounded-full bg-white flex items-center justify-center uppercase font-bold" style={{ fontSize: '13px' }}>
                      {a.pseudo.replace('@', '').charAt(0)}
                    </div>
                  </div>
                  <div className="rounded-2xl px-4 py-3" style={{ background: '#efefef' }}>
                    <p className="font-semibold" style={{ fontSize: '12px' }}>{a.pseudo}</p>
                    <p className="mt-1" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                      {lang === 'en' ? a.texteEn || a.texte : a.texte}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
