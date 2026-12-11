'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useLang, t } from '@/lib/i18n'
import { getCloudinaryUrl } from '@/lib/cloudinary'
import { OPERATION_EN_COURS, libelleMaj } from '@/lib/remiseOperation'
import PrixBlackWeek, { BadgeBlackWeek } from '@/components/PrixBlackWeek'
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'
import { buildProduitSlug } from '@/lib/produitSlug'

export type HomeChineuse = {
  nom: string
  slug: string
  imageUrl: string
  imagePosition: string
  accroche: string
  accrocheEn: string
  description: string
  descriptionEn: string
  video: string
}

export type HomeCategorie = { slug: string; fr: string; en: string; image: string }

// Tuiles collections : `image` à renseigner avec les photos (vide = tuile noire typo blanche).
// `images` : plusieurs photos = diaporama en fondu ; `video` : vidéo en boucle (prioritaire).
const COLLECTIONS: { href: string; fr: string; en: string; images: string[]; video?: string; operation?: boolean }[] = [
  { href: '/hiver#titre', fr: 'Hiver', en: 'Winter', images: [], video: '/home/hiver.mp4?v=2' },
  { href: '/luxe#titre', fr: 'Luxe', en: 'Luxury', images: ['/home/luxe-1.jpg', '/home/luxe-2.jpg', '/home/luxe-3.jpg'] },
  { href: '/les-iconiques#titre', fr: 'Vintage iconiques', en: 'Vintage icons', images: [], video: "/home/iconiques.mp4?v=2" },
  { href: '/iconiques-upcy#titre', fr: 'Upcycling fav', en: 'Upcycling fav', images: [], video: '/home/upcycling.mp4' },
  { href: '/ateliers#titre', fr: 'Ateliers', en: 'Workshops', images: [], video: '/home/ateliers.mp4' },
  { href: '/black-week#titre', fr: '', en: '', images: [], video: '/home/cyberweek.mp4', operation: true },
  { href: '/cadeaux-noel#titre', fr: 'Christmas gifts', en: 'Christmas gifts', images: [], video: '/home/noel.mp4?v=2' },
]

// Diaporama en fondu (tuiles collections)
function Diaporama({ images, alt }: { images: string[]; alt: string }) {
  const [k, setK] = useState(0)
  useEffect(() => {
    if (images.length < 2) return
    const id = setInterval(() => setK(x => (x + 1) % images.length), 2500)
    return () => clearInterval(id)
  }, [images.length])
  return (
    <>
      {images.map((src, j) => (
        <img
          key={src}
          src={src}
          alt={j === 0 ? alt : ''}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
          style={{ opacity: j === k ? 1 : 0 }}
        />
      ))}
    </>
  )
}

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
// 2 tailles seulement sur l'accueil : TITRE pour les titres, text-xs pour les petits textes
const TITRE = 'clamp(18px, 2.2vw, 28px)'
const bleu = '#0000FF'

// Machine à écrire (même effet que les pages créatrice) sur plusieurs blocs À LA SUITE :
// un seul compteur de caractères, le bloc suivant ne commence qu'à la fin du précédent.
// Démarre quand le texte devient visible. Le reste du texte est réservé (invisible)
// pour que la mise en page ne saute pas.
type BlocTexte = { text: string; className?: string; style?: React.CSSProperties }
function TypewriterSuite({ blocs, speed = 45, titre = false }: { blocs: BlocTexte[]; speed?: number; titre?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [started, setStarted] = useState(false)
  const [n, setN] = useState(0)
  // Animation MOT PAR MOT : chaque bloc découpé en mots (espaces conservés)
  const mots = blocs.map(b => b.text.split(/(?<=\s)/))
  const total = mots.reduce((s, m) => s + m.length, 0)
  const cle = blocs.map(b => b.text).join('|')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setStarted(true); io.disconnect() }
    }, { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!started) return
    setN(0)
    let i = 0
    const id = setInterval(() => {
      i++
      setN(i)
      if (i >= total) clearInterval(id)
    }, speed)
    return () => clearInterval(id)
  }, [started, cle, total, speed])

  let avant = 0
  return (
    <div ref={ref}>
      {blocs.map((b, k) => {
        const nb = Math.max(0, Math.min(mots[k].length, n - avant))
        const enCours = nb > 0 && nb < mots[k].length
        const visible = mots[k].slice(0, nb).join('').length
        avant += mots[k].length
        const Balise = titre && k === 0 ? 'h1' : 'p' // un seul H1 sur la page (SEO)
        return (
          <Balise key={k} className={b.className} style={b.style}>
            {b.text.slice(0, visible)}
            {enCours && <span className="animate-pulse">|</span>}
            <span aria-hidden style={{ visibility: 'hidden' }}>{b.text.slice(visible)}</span>
          </Balise>
        )
      })}
    </div>
  )
}

// Avis version mobile (DA type « Vos messages ») : bulle centrée, pause de lecture,
// transition rapide vers la suivante, points de pagination.
function AvisMobile({ lang }: { lang: 'fr' | 'en' }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setI(x => (x + 1) % AVIS.length), 4500)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="md:hidden">
      <div className="overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${i * 100}%)` }}
        >
          {AVIS.map((a, k) => (
            <div key={k} className="w-full shrink-0 flex items-center justify-center px-8 min-h-[140px]" aria-hidden={k !== i}>
              <div
                className="px-5 py-4"
                style={{ background: '#efefef', borderRadius: '24px', fontSize: '15px', lineHeight: 1.45, color: '#000' }}
              >
                {lang === 'en' ? a.texteEn || a.texte : a.texte}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-center gap-2 mt-6">
        {AVIS.map((_, k) => (
          <button
            key={k}
            type="button"
            onClick={() => setI(k)}
            aria-label={`${k + 1}`}
            className="w-2 h-2 rounded-full transition-colors"
            style={{ background: k === i ? '#000' : '#d4d4d4' }}
          />
        ))}
      </div>
    </div>
  )
}

// Chineuse vedette : rotation automatique. Description tapée mot par mot ;
// on passe à la suivante 8 s après le début (ou à la fin de l'animation si elle est plus longue).
function ChineuseVedette({ chineuses, lang }: { chineuses: HomeChineuse[]; lang: 'fr' | 'en' }) {
  const [k, setK] = useState(0)
  const [n, setN] = useState(0)
  const c = chineuses[k % chineuses.length]
  const accroche = lang === 'en' ? c.accrocheEn || c.accroche : c.accroche
  const description = (lang === 'en' ? c.descriptionEn || c.description : c.description) || ''
  const mots = description.split(/(?<=\s)/)

  useEffect(() => {
    setN(0)
    const debut = Date.now()
    let i = 0
    const frappe = setInterval(() => {
      i++
      setN(i)
      if (i >= mots.length) clearInterval(frappe)
    }, 45)
    const fin = Math.max(8000, mots.length * 45 + 1500)
    const suivante = setTimeout(() => setK(x => (x + 1) % chineuses.length), fin - (Date.now() - debut))
    return () => { clearInterval(frappe); clearTimeout(suivante) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, lang])

  // Pièces de la créatrice affichée : même API (cache CDN 6 h) que sa page → 0 lecture Firestore par visite
  const [pieces, setPieces] = useState<Record<string, PieceChineuse[]>>({})
  useEffect(() => {
    if (pieces[c.slug]) return
    let annule = false
    fetch(`/api/creatrice-page?slug=${encodeURIComponent(c.slug)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!annule && d && Array.isArray(d.produits)) setPieces(prev => ({ ...prev, [c.slug]: d.produits.slice(0, 4) })) })
      .catch(() => {})
    return () => { annule = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.slug])
  const sesPieces = pieces[c.slug] || []

  const visible = mots.slice(0, n).join('')
  return (
    <div className="relative z-[2] bg-white" style={{ borderTop: '1px solid #000' }}>
      <Link href={`/nos-creatrices/${c.slug}`} className="group block">
        <div className="px-6 md:px-12 py-8 md:py-10 text-center">
          <p className="uppercase font-bold group-hover:text-[#0000FF] transition-colors" style={{ fontSize: TITRE, letterSpacing: '-0.01em', lineHeight: 1.1 }}>{c.nom}</p>
          {accroche && (
            <p className="mt-3 uppercase text-xs tracking-widest" style={{ lineHeight: 1.9, color: bleu }}>{accroche}</p>
          )}
        </div>
        {/* Vidéo au format du reel (9:16) affichée en entier ; le texte prend le reste */}
        <div className="grid grid-cols-2 md:grid-cols-[auto_minmax(0,1fr)] md:h-[80vh]" style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
          <div className="relative aspect-[9/16] md:h-full overflow-hidden bg-black" style={{ borderRight: '1px solid #000' }}>
            {c.video ? (
              <div className="absolute inset-0">
                <LazyAutoplayVideo key={c.slug} src={c.video} className="w-full h-full" />
              </div>
            ) : (
              <img key={c.slug} src={c.imageUrl} alt={c.nom} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: c.imagePosition }} />
            )}
          </div>
          {/* Le texte ne dépasse jamais la hauteur de la vidéo : coupé en fondu, la suite sur sa page */}
          <div className="relative overflow-hidden">
            <div className="absolute inset-0 p-4 md:p-12 flex flex-col justify-center">
              <div className="relative min-h-0 shrink overflow-hidden">
                <p className="line-clamp-[11] md:line-clamp-[16]" style={{ fontSize: 'clamp(12px, 1.1vw, 15px)', lineHeight: 1.7, color: '#222' }}>
                  {visible}
                  {n > 0 && n < mots.length && <span className="animate-pulse">|</span>}
                  {/* réserve la hauteur finale : le bloc centré ne bouge pas pendant la frappe */}
                  <span aria-hidden style={{ visibility: 'hidden' }}>{description.slice(visible.length)}</span>
                </p>
              </div>
              <span className="pt-3 md:pt-6 uppercase underline-offset-4 group-hover:underline group-hover:text-[#0000FF]" style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}>
                {t('Voir sa sélection', 'See her selection', lang)} →
              </span>
            </div>
          </div>
        </div>
      </Link>
      {/* 2 pièces de la créatrice sur mobile, 4 sur ordi */}
      {sesPieces.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4" style={{ borderBottom: '1px solid #000' }}>
          {sesPieces.map((p, i) => (
            <Link
              key={p.id}
              href={'/' + buildProduitSlug(p) + '#titre'}
              className={`group flex-col ${i >= 2 ? 'hidden md:flex' : 'flex'}`}
              style={{ borderRight: '1px solid #000' }}
            >
              <div className="aspect-square bg-white overflow-hidden relative">
                <BadgeBlackWeek remiseBlackWeek={p.remiseBlackWeek} />
                <img src={getCloudinaryUrl(p.imageUrl, 600)} alt={`${p.marque || ''} ${p.nom}`.trim()} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
              </div>
              <div className="py-3 px-2 text-center">
                <h3 className="uppercase font-semibold" style={{ fontSize: '11px' }}>{p.nom.replace(/^[A-Z]+\d+\s*[-–]\s*/i, '')}</h3>
                <p className="mt-1" style={{ fontSize: '11px' }}><PrixBlackWeek prix={p.prix} remiseBlackWeek={p.remiseBlackWeek} /></p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

type PieceChineuse = { id: string; nom: string; marque?: string; prix: number; remiseBlackWeek?: number; imageUrl: string }

// Mosaïque de toutes les chineuses, sur 3 lignes (défile au doigt sur mobile).
function MosaiqueChineuses({ chineuses }: { chineuses: HomeChineuse[] }) {
  if (chineuses.length === 0) return null
  const complet = [...chineuses, ...chineuses.slice(0, (3 - (chineuses.length % 3)) % 3)]
  return (
    <>
    {/* Mobile : défilement infini (piste dupliquée, translateX -50 %) */}
    <div className="md:hidden relative z-[2] bg-white overflow-hidden">
      <div className="mosaique-piste" style={{ ['--d' as string]: `${Math.max(40, complet.length * 1.5)}s` }}>
        {[...complet, ...complet].map((c, i) => (
          <Link key={`m-${c.slug}-${i}`} href={`/nos-creatrices/${c.slug}`} className="relative aspect-square overflow-hidden" aria-hidden={i >= complet.length} tabIndex={i >= complet.length ? -1 : undefined}>
            <img src={c.imageUrl} alt={c.nom} loading="lazy" className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: c.imagePosition }} />
          </Link>
        ))}
      </div>
    </div>
    {/* Ordi : mosaïque fixe sur 3 lignes */}
    <div
      className="mosaique-ordi hidden md:grid relative z-[2] bg-white grid-rows-3 grid-flow-col auto-cols-[minmax(0,1fr)] overflow-hidden"
    >
      {complet.map((c, i) => (
        <Link key={`${c.slug}-${i}`} href={`/nos-creatrices/${c.slug}`} className="group relative aspect-square overflow-hidden">
          <img
            src={c.imageUrl}
            alt={c.nom}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-500"
            style={{ objectPosition: c.imagePosition }}
          />
        </Link>
      ))}
    </div>
    </>
  )
}

// Avis version ordi : 3 bulles, puis les 3 suivantes d'un coup (fondu rapide), en boucle.
function AvisDesktop({ lang }: { lang: 'fr' | 'en' }) {
  const [debut, setDebut] = useState(0)
  const [sortie, setSortie] = useState(false)
  useEffect(() => {
    if (AVIS.length <= 3) return
    let t2: ReturnType<typeof setTimeout> | undefined
    const id = setInterval(() => {
      setSortie(true) // les 3 bulles partent vite vers la gauche…
      t2 = setTimeout(() => { setDebut(x => (x + 3) % AVIS.length); setSortie(false) }, 300) // …les suivantes arrivent par la droite
    }, 5000)
    return () => { clearInterval(id); if (t2) clearTimeout(t2) }
  }, [])
  const trois = [0, 1, 2].map(k => AVIS[(debut + k) % AVIS.length]).slice(0, Math.min(3, AVIS.length))
  return (
    <div className="hidden md:block px-12">
      <style>{`@keyframes avis-in { from { opacity: 0; transform: translateX(80px) } to { opacity: 1; transform: none } }`}</style>
      <div
        key={debut}
        className="grid grid-cols-3 gap-8 items-end"
        style={sortie
          ? { transform: 'translateX(-120px)', opacity: 0, transition: 'transform 300ms ease-in, opacity 300ms ease-in' }
          : { animation: 'avis-in 350ms ease-out' }}
      >
        {trois.map((a, i) => (
          <div key={i} className="flex items-end gap-2">
            <div
              className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center uppercase font-bold text-white"
              style={{ fontSize: '11px', background: 'linear-gradient(45deg, #feda75, #fa7e1e, #d62976, #962fbf, #4f5bd5)' }}
            >
              {a.pseudo.replace('@', '').charAt(0)}
            </div>
            <div className="px-4 py-[10px]" style={{ background: '#efefef', borderRadius: '22px', fontSize: '15px', lineHeight: 1.35, color: '#000' }}>
              {lang === 'en' ? a.texteEn || a.texte : a.texte}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ToutVoir({ href, lang }: { href: string; lang: 'fr' | 'en' }) {
  return (
    <div className="px-6 md:px-12 py-6">
      <Link
        href={href}
        className="uppercase underline-offset-4 hover:underline hover:text-[#0000FF] transition-colors"
        style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}
      >
        {t('Tout voir', 'See all', lang)}
      </Link>
    </div>
  )
}

export type HomeProduit = { id: string; nom: string; marque?: string; prix: number; remiseBlackWeek?: number; image: string; href: string }

export default function HomeAccueil({
  chineuses,
  mosaique,
  categories,
  favBlocs,
  operationActive,
}: {
  chineuses: HomeChineuse[]
  mosaique: HomeChineuse[]
  categories: HomeCategorie[]
  favBlocs: { produits: HomeProduit[]; video: string }[]
  operationActive: boolean
}) {
  const lang = useLang()
  const collections = COLLECTIONS.filter(c => !c.operation || operationActive)
  const catRef = useRef<HTMLDivElement>(null)

  return (
    <main className="home-accueil" style={{ fontFamily: font }}>
      <style>{`
        @keyframes home-defile { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        .home-track { display: flex; width: max-content; animation: home-defile var(--d, 60s) linear infinite; }
        .home-cats::-webkit-scrollbar { display: none; }
        .home-row:hover .home-track { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) { .home-track { animation: none; } }
        /* Mosaïque mobile : 3 lignes qui défilent en boucle (grille en colonnes, largeur réelle) */
        .mosaique-piste { display: grid; grid-template-rows: repeat(3, 22vw); grid-auto-flow: column; grid-auto-columns: 22vw; width: max-content; animation: home-defile var(--d, 60s) linear infinite; }
        @media (prefers-reduced-motion: reduce) { .mosaique-piste { animation: none; } }
        /* Mosaïque ordi : au survol, les autres s'estompent, celle survolée zoome */
        .mosaique-ordi img { transition: opacity .35s ease, transform .5s ease, filter .35s ease; }
        .mosaique-ordi:hover img { opacity: .45; filter: grayscale(.6); }
        .mosaique-ordi a:hover img { opacity: 1; filter: none; transform: scale(1.12); }
        /* Sections opaques au-dessus des mots de fond (PARIS, LE MARAIS…), sauf la présentation */
        .home-accueil > section { position: relative; z-index: 2; background: #fff; }
        .home-accueil > section.home-transparent { background: transparent; }
        /* Mobile : vidéo sur 1 colonne × 2 lignes, 6 produits autour (grille 2 colonnes) */
        .home-fav-cell { border-bottom: 1px solid #000; }
        .home-fav-cell:nth-last-child(-n+2) { border-bottom: none; }
        .fav-g .home-fav-cell:nth-child(3), .fav-g .home-fav-cell:nth-child(5) { border-right: 1px solid #000; }
        .fav-d .home-fav-cell:nth-child(1), .fav-d .home-fav-cell:nth-child(2),
        .fav-d .home-fav-cell:nth-child(3), .fav-d .home-fav-cell:nth-child(5) { border-right: 1px solid #000; }
        @media (min-width: 768px) {
          .home-accueil .home-fav-cell { border-right: 1px solid #000; }
          .home-accueil .home-fav-cell:nth-child(3n) { border-right: none; }
          .home-fav-cell:nth-last-child(-n+2) { border-bottom: 1px solid #000; }
          .home-fav-cell:nth-last-child(-n+3) { border-bottom: none; }
        }
      `}</style>

      {/* Présentation : fond transparent (mots PARIS / VINTAGE / LE MARAIS visibles derrière).
          Une seule machine à écrire : titre puis paragraphes, dans l'ordre. */}
      <section className="home-transparent px-6 md:px-12 py-32 md:py-40">
        <TypewriterSuite
          titre
          blocs={[
            {
              text: t('Nous sommes une boutique indépendante parisienne, women owned.', 'We are an independent Parisian boutique, women owned.', lang),
              className: 'max-w-3xl uppercase font-bold tracking-wider',
              style: { lineHeight: 1.7, fontSize: 'clamp(14px, 1.3vw, 17px)', color: bleu },
            },
            {
              text: t(
                'Nous sélectionnons des créatrices / curateurices vintage, upcycling, régénéré. Chaque pièce est unique et cruelty free. Nous sommes la solution la plus écologique, et la plus chic, après le nu.',
                'We select vintage, upcycling and regenerated designers / curators. Every piece is one of a kind and cruelty free. We are the most sustainable, and the most chic, option after going naked.',
                lang
              ),
              className: 'mt-2 max-w-3xl uppercase font-bold tracking-wider',
              style: { lineHeight: 1.7, fontSize: 'clamp(14px, 1.3vw, 17px)' },
            },
          ]}
        />
      </section>

      {/* Catégories produit : 2 lignes, défilement manuel (flèches / swipe), pas d'auto */}
      {categories.length > 0 && (
        <section>
          <div className="pt-10" />
          <div
            ref={catRef}
            className="home-cats flex overflow-x-auto snap-x snap-mandatory gap-2 md:gap-6 px-4 md:px-10 pb-10"
            style={{ scrollbarWidth: 'none' }}
          >
            {categories.map(c => (
              <Link
                key={c.slug}
                href={`/${c.slug}#titre`}
                className="group snap-start shrink-0 w-[40vw] sm:w-[26vw] md:w-[19vw] lg:w-[16vw] flex flex-col items-center"
              >
                <div className="w-full aspect-square bg-white flex items-center justify-center overflow-hidden">
                  {c.image && (
                    <img
                      src={getCloudinaryUrl(c.image, 500)}
                      alt={t(c.fr, c.en, lang)}
                      loading="lazy"
                      className="w-[80%] h-[80%] object-contain group-hover:scale-105 transition duration-500"
                    />
                  )}
                </div>
                <span
                  className="mt-3 px-4 py-1.5 rounded-full whitespace-nowrap group-hover:bg-black group-hover:text-white transition-colors"
                  style={{ background: '#d9d9d9', fontSize: '14px' }}
                >
                  {t(c.fr, c.en, lang)}
                </span>
              </Link>
            ))}
          </div>
          {/* Flèches sous le module, centrées (mobile et ordi) */}
          <div className="flex justify-center pb-8">
              <div className="flex shrink-0">
              {[-1, 1].map(dir => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => catRef.current?.scrollBy({ left: dir * catRef.current.clientWidth * 0.8, behavior: 'smooth' })}
                  aria-label={dir < 0 ? t('Précédent', 'Previous', lang) : t('Suivant', 'Next', lang)}
                  className="-ml-px w-10 h-10 md:w-12 md:h-12 border border-black flex items-center justify-center hover:bg-black hover:text-white transition-colors"
                  style={{ fontSize: '18px' }}
                >
                  {dir < 0 ? '←' : '→'}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Collections */}
      {/* Mobile : 2 par ligne (la dernière en pleine largeur si impair) ; ordi : 3 par ligne */}
      <section
        className="grid grid-cols-2 md:grid-cols-6"
        style={{ ['--nb-tuiles' as string]: collections.length }}
      >
        {collections.map((c, i) => {
          const label = c.operation ? libelleMaj(OPERATION_EN_COURS) : t(c.fr, c.en, lang)
          return (
            <Link
              key={c.href}
              href={c.href}
              className={`group relative overflow-hidden bg-black ${collections.length % 2 === 1 && i === collections.length - 1 ? 'col-span-2 aspect-[2/1]' : 'aspect-square'} md:col-span-2 md:aspect-square`}
              style={{
                borderRight: '1px solid #fff',
                borderBottom: '1px solid #fff',
                background: c.images.length ? '#fff' : c.operation && !c.video ? bleu : undefined,
              }}
            >
              {c.video ? (
                <div className="absolute inset-0">
                  <LazyAutoplayVideo src={c.video} className="w-full h-full" poster="" />
                </div>
              ) : c.images.length > 0 && (
                <Diaporama images={c.images} alt={label} />
              )}
              <span
                className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 max-w-[90%] text-center md:max-w-none md:whitespace-nowrap border border-white px-2 py-1 md:px-5 md:py-2 uppercase font-bold text-white transition-colors ${c.images.length || c.video ? '' : 'group-hover:bg-white group-hover:text-black'}`}
                style={{ fontSize: 'clamp(11px, 1.6vw, 22px)', letterSpacing: '0.04em', lineHeight: 1, background: c.operation ? bleu : c.images.length || c.video ? 'rgba(0,0,0,0.28)' : undefined, borderColor: c.operation ? bleu : undefined }}
              >
                {label}
              </span>
            </Link>
          )
        })}
      </section>

      <div className="relative z-[2] bg-white" style={{ borderBottom: '1px solid #000' }}>
        <ToutVoir href="/boutique#titre" lang={lang} />
      </div>

      {/* Pièces fav : 2 blocs « vidéo + 6 favoris » (vidéo à gauche puis à droite), comme Clenquet.
          La vidéo remplit la hauteur des produits (pas de blanc) ; les produits fixent la hauteur. */}
      {favBlocs.length > 0 && (
        <section>
          <Link href="/coups-de-coeur#titre" className="block px-6 md:px-12 pt-14 pb-8 group" style={{ borderBottom: '1px solid #000' }}>
            <h2 className="uppercase font-bold group-hover:text-[#0000FF] transition-colors" style={{ fontSize: TITRE, letterSpacing: '-0.01em', lineHeight: 1.1 }}>
              {t('Pièces fav', 'Favourites', lang)} →
            </h2>
          </Link>
          {/* Mobile : 4 pièces en 2×2, puis les 2 vidéos côte à côte, puis le reste des pièces */}
          {(() => {
            const tous = favBlocs.flatMap(b => b.produits)
            const videos = favBlocs.map(b => b.video).filter(Boolean)
            const carte = (p: HomeProduit, i: number) => (
              <Link key={p.id} href={p.href} className="group flex flex-col" style={{ borderRight: i % 2 === 0 ? '1px solid #000' : undefined, borderBottom: '1px solid #000' }}>
                <div className="aspect-square bg-white overflow-hidden relative">
                  <BadgeBlackWeek remiseBlackWeek={p.remiseBlackWeek} />
                  <img src={getCloudinaryUrl(p.image, 600)} alt={`${p.marque || ''} ${p.nom}`.trim()} loading="lazy" className="w-full h-full object-cover" />
                </div>
                <div className="py-3 px-2 text-center">
                  <h3 className="uppercase font-semibold" style={{ fontSize: '11px' }}>{p.nom}</h3>
                  <p className="mt-1 uppercase" style={{ fontSize: '10px', color: '#666', minHeight: '1.2em' }}>{p.marque || ''}</p>
                  <p className="mt-1" style={{ fontSize: '11px' }}><PrixBlackWeek prix={p.prix} remiseBlackWeek={p.remiseBlackWeek} /></p>
                </div>
              </Link>
            )
            return (
              <div className="md:hidden">
                <div className="grid grid-cols-2">{tous.slice(0, 4).map(carte)}</div>
                {videos.length > 0 && (
                  <div className="grid grid-cols-2" style={{ borderBottom: '1px solid #000' }}>
                    {videos.slice(0, 2).map((v, i) => (
                      <div key={v + i} className="relative aspect-[3/4] bg-black overflow-hidden" style={{ borderRight: i === 0 ? '1px solid #000' : undefined }}>
                        <div className="absolute inset-0"><LazyAutoplayVideo src={v} className="w-full h-full" /></div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2">{tous.slice(4).map(carte)}</div>
              </div>
            )
          })()}
          {favBlocs.map((bloc, bi) => {
            const videoDroite = bi % 2 === 1
            return (
              <div key={bi} className={`hidden md:grid grid-cols-2 grid-flow-row-dense md:grid-cols-5 ${videoDroite ? 'fav-d' : 'fav-g'}`} style={{ borderBottom: '1px solid #000' }}>
                {bloc.video && (
                  <div
                    className={`relative bg-black overflow-hidden row-span-2 md:row-span-1 md:col-span-2 ${videoDroite ? 'col-start-2 row-start-1 md:col-start-auto md:row-start-auto md:order-2' : ''}`}
                    style={videoDroite ? { borderLeft: '1px solid #000' } : { borderRight: '1px solid #000' }}
                  >
                    <div className="absolute inset-0">
                      <LazyAutoplayVideo src={bloc.video} className="w-full h-full" />
                    </div>
                  </div>
                )}
                {/* Mobile : « contents » → les produits se placent autour de la vidéo (1 colonne × 2 lignes) */}
                <div className={`contents md:grid md:grid-cols-3 ${bloc.video ? 'md:col-span-3' : 'md:col-span-5 md:grid-cols-6'}`}>
                  {bloc.produits.map((p, i) => (
                    <Link
                      key={p.id}
                      href={p.href}
                      className="group flex flex-col home-fav-cell"
                    >
                      <div className="aspect-square bg-white overflow-hidden relative">
                        <BadgeBlackWeek remiseBlackWeek={p.remiseBlackWeek} />
                        <img
                          src={getCloudinaryUrl(p.image, 600)}
                          alt={`${p.marque || ''} ${p.nom}`.trim()}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                      </div>
                      <div className="py-3 px-3 text-center">
                        <h3 className="uppercase font-semibold" style={{ fontSize: '11px' }}>{p.nom}</h3>
                        <p className="mt-1 uppercase" style={{ fontSize: '10px', color: '#666', minHeight: '1.2em' }}>{p.marque || ''}</p>
                        <p className="mt-1" style={{ fontSize: '11px' }}>
                          <PrixBlackWeek prix={p.prix} remiseBlackWeek={p.remiseBlackWeek} />
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
          <div className="px-6 md:px-12 py-6">
            <Link
              href="/coups-de-coeur#titre"
              className="uppercase underline-offset-4 hover:underline hover:text-[#0000FF] transition-colors"
              style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}
            >
              {t('Voir plus', 'See more', lang)}
            </Link>
          </div>
        </section>
      )}

      {/* Avis clientes : bulles façon commentaires Instagram */}
      {AVIS.length > 0 && (
        <section className="pb-40" style={{ borderBottom: '1px solid #000' }}>
          <h2 className="px-6 md:px-12 pt-24 pb-14 text-center uppercase font-bold" style={{ fontSize: TITRE, letterSpacing: '-0.01em', lineHeight: 1.1 }}>
            {t('Vous parlez de nous', 'You talk about us', lang)}
          </h2>
          {/* Mobile : une bulle à la fois, le temps de la lire, puis glisse vite à la suivante */}
          <AvisMobile lang={lang} />
          <AvisDesktop lang={lang} />
        </section>
      )}

      {/* La boutique (IRL) */}
      <section style={{ borderBottom: '1px solid #000' }}>
        <Link href="/nous-rencontrer#titre" className="group block relative overflow-hidden">
          <img
            src="/facade%20paysage.jpg"
            alt={t('La boutique NOUVELLE RIVE, 8 rue des Ecouffes, Le Marais', 'The NOUVELLE RIVE shop, 8 rue des Ecouffes, Le Marais', lang)}
            loading="lazy"
            className="w-full h-[55vh] md:h-[80vh] object-cover object-top group-hover:scale-[1.02] transition duration-700"
          />
          {/* Même étiquette que les tuiles HIVER / LUXE / CYBER WEEK : centrée, texte blanc encadré */}
          <span
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap border border-white px-3 py-1.5 md:px-5 md:py-2 uppercase font-bold text-white"
            style={{ fontSize: 'clamp(11px, 1.6vw, 22px)', letterSpacing: '0.04em', lineHeight: 1, background: 'rgba(0,0,0,0.28)' }}
          >
            <span className="block text-center">{t('Venez nous voir', 'Come and see us', lang)}</span>
            <span className="block text-center mt-1 font-semibold" style={{ fontSize: '0.6em', letterSpacing: '0.12em' }}>8 rue des Ecouffes</span>
          </span>
        </Link>
      </section>


      {/* Chineuses : nom + accroche centrés en haut ; dessous moitié vidéo / moitié texte
          (machine à écrire) ; passage à la suivante après 8 s (ou fin de l'animation si plus longue).
          Puis mosaïque de toutes les chineuses + lien vers la page. */}
      {chineuses.length > 0 && (
        <section className="home-transparent">
          <div className="px-6 md:px-12 py-32 md:py-40">
            <TypewriterSuite
              blocs={[
                {
                  text: t(
                    'Pour proposer le meilleur du vintage, nous recherchons les yeux et les cœurs les plus aiguisés de Paris. Nous avons créé au 8 rue des Ecouffes, cœur du Marais, un espace dédié. Chaque portant y est tenu par une chineuse ou créatrice indépendante.',
                    'To offer the very best of vintage, we look for the sharpest eyes and hearts in Paris. At 8 rue des Ecouffes, in the heart of the Marais, we created a dedicated space. Each rail is run by an independent vintage hunter or designer.',
                    lang
                  ),
                  className: 'max-w-3xl uppercase font-bold tracking-wider',
                  style: { lineHeight: 1.7, fontSize: 'clamp(14px, 1.3vw, 17px)' },
                },
                {
                  text: t('Voici leurs histoires.', 'Here are their stories.', lang),
                  className: 'mt-2 max-w-3xl uppercase font-bold tracking-wider',
                  style: { lineHeight: 1.7, fontSize: 'clamp(14px, 1.3vw, 17px)', color: bleu },
                },
              ]}
            />
          </div>
          <ChineuseVedette chineuses={chineuses} lang={lang} />
          <MosaiqueChineuses chineuses={mosaique} />
          <div className="relative z-[2] bg-white" style={{ borderBottom: '1px solid #000' }}>
            <div className="px-6 md:px-12 py-6">
              <Link
                href="/nos-creatrices#titre"
                className="uppercase underline-offset-4 hover:underline hover:text-[#0000FF] transition-colors"
                style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}
              >
                {t('Toutes nos créatrices / curateurices', 'All our designers / curators', lang)}
              </Link>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
