// src/components/NavbarPublic.tsx
'use client'

import Link from 'next/link'
import { OPERATION_EN_COURS, operationActive, libelleMaj } from '@/lib/remiseOperation'
import { usePathname } from 'next/navigation'
import { Menu, ShoppingBag, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebaseConfig'
import { useCart } from '@/lib/cart'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import DecompteOperation from '@/components/DecompteOperation'
import { useLang, t } from '@/lib/i18n'
import { getNavPages } from '@/lib/site-pages'
import type { NavPage } from '@/lib/nav-config'

// Fallback statique utilisé le temps que /api/nav-config réponde. Une fois la config
// dynamique chargée depuis siteConfig/_nav (via NavManager /admin/site), on switch dessus.
const STATIC_LINKS = getNavPages().map(p => ({
  id: p.id,
  path: p.path,
  hash: p.hash,
  labelFr: p.labels?.fr || '',
  labelEn: p.labels?.en || '',
  hidden: false,
  navOrder: p.navOrder ?? 999,
}))

export default function NavbarPublic() {
  const pathname = usePathname()
  const lang = useLang()
  const [compteHref, setCompteHref] = useState('/client/login')
  const { count, hydrated } = useCart()
  const videoRef = useRef<HTMLVideoElement>(null)
  const showVideo = pathname === '/'
  const [stickyVisible, setStickyVisible] = useState(false)
  const [stickyMenuOpen, setStickyMenuOpen] = useState(false)
  // Nav dynamique : SSR/premier paint = STATIC_LINKS (fallback), puis remplacée par la
  // config Firestore/blob cachée dès que /api/nav-config répond (0 read Firestore).
  const [dynamicNav, setDynamicNav] = useState<typeof STATIC_LINKS | null>(null)

  useEffect(() => {
    let cancelled = false
    // cache: 'no-store' → contourne le cache navigateur pour toujours taper le serveur
    // (qui sert depuis blob 6h : 0 read Firestore). Sans ça, la nav restait figée après
    // une save admin même après full reload.
    fetch('/api/nav-config', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { pages: [] }))
      .then((data: { pages?: NavPage[] }) => {
        if (cancelled) return
        if (!Array.isArray(data?.pages) || data.pages.length === 0) return
        const mapped = data.pages
          .filter(p => !p.hidden)
          .sort((a, b) => (a.navOrder ?? 999) - (b.navOrder ?? 999))
          .map(p => ({
            id: p.id,
            path: p.path,
            hash: p.hash,
            labelFr: p.labelFr,
            labelEn: p.labelEn,
            hidden: false,
            navOrder: p.navOrder,
          }))
        setDynamicNav(mapped)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  // Barre sticky : apparaît après ~120px de scroll (quand la barre boutons du haut a disparu).
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onScroll = () => setStickyVisible(window.scrollY > 40)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Ferme le menu sticky à chaque changement de page
  useEffect(() => { setStickyMenuOpen(false) }, [pathname])

  // Force ralenti 0.25× + relance .play() au cas où autoplay aurait été bloqué
  // (iOS mode éco, etc.). On REapplique playbackRate à chaque event car certains
  // navigateurs (Safari iOS) le remettent à 1 sur play()/loadedmetadata.
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const apply = () => {
      v.playbackRate = 0.25
      v.muted = true
      v.play().catch(() => {})
    }
    apply()
    v.addEventListener('loadedmetadata', apply)
    v.addEventListener('canplay', apply)
    v.addEventListener('play', () => { v.playbackRate = 0.25 })
    return () => {
      v.removeEventListener('loadedmetadata', apply)
      v.removeEventListener('canplay', apply)
    }
  }, [showVideo])

  const fontHelvetica = '"Helvetica Neue", Helvetica, Arial, sans-serif'
  const bleuElectrique = '#0000FF'

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCompteHref(user ? '/client' : '/client/login')
    })
    return () => unsubscribe()
  }, [])

  // Sur mobile, les pages catégorie affichent un loader pendant le fetch des produits,
  // donc #titre n'existe pas encore quand le navigateur tente de scroller au hash.
  // On retente jusqu'à ce que l'élément apparaisse (max ~2s). scrollIntoView() respecte
  // le scroll-margin-top défini en CSS global plus bas.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const hash = window.location.hash
    if (!hash) return
    let cancelled = false
    let tries = 0
    const tick = () => {
      if (cancelled) return
      const el = document.getElementById(hash.slice(1))
      if (el) {
        el.scrollIntoView({ block: 'start' })
        return
      }
      tries++
      if (tries < 40) setTimeout(tick, 50)
    }
    tick()
    return () => { cancelled = true }
  }, [pathname])

  // Hash #titre : chaque page de destination a un id="titre" sur son h1 principal.
  // Le navigateur (et Next.js) scrollent automatiquement à cet ancrage à l'arrivée,
  // ce qui place le titre de la page en haut du viewport (la navbar passe au-dessus).
  // Source : dynamicNav (siteConfig/_nav) une fois chargé, sinon STATIC_LINKS pour le
  // premier paint (SSR + hydratation).
  const activeLinks = dynamicNav ?? STATIC_LINKS
  // Pendant une opération de remise : onglet dédié en tête de nav (bleu, gras)
  const boutiqueLinks: { href: string; label: string; operation?: boolean }[] = [
    ...(operationActive(OPERATION_EN_COURS)
      ? [{ href: '/black-week#titre', label: libelleMaj(OPERATION_EN_COURS), operation: true }]
      : []),
    ...activeLinks.map(p => ({
      href: `${p.path}${p.hash || ''}`,
      label: t(p.labelFr, p.labelEn, lang),
    })),
  ]

  // Nav en carreaux : libellés courts, FAQ/Journal en pied de page, TOUT après CYBER WEEK
  const HOME_LABELS: Record<string, [string, string]> = {
    '/coups-de-coeur': ['FAV', 'FAV'],
    '/hiver': ['HIVER', 'WINTER'],
    '/ete': ['ÉTÉ', 'SUMMER'],
    '/soiree': ['SOIRÉE', 'EVENING'],
    '/sac': ['DESIGNER BAG', 'DESIGNER BAG'],
    '/luxe': ['LUXE', 'LUXURY'],
    '/iconiques-upcy': ['UPCYCLING FAV', 'UPCYCLING FAV'],
    '/les-iconiques': ['VINTAGE ICONIQUES', 'VINTAGE ICONS'],
    '/boutique': ['TOUT', 'ALL'],
    '/nos-creatrices': ['CRÉATRICES & CURATRICES', 'DESIGNERS & CURATORS'],
    '/nous-rencontrer': ['BOUTIQUE IRL', 'SHOP IRL'],
  }
  const homeLinks = (() => {
    const base = boutiqueLinks
      .map(l => {
        const path = l.href.split('#')[0]
        if (path === '/journal' || path === '/faq') return null
        const lab = HOME_LABELS[path]
        return { ...l, path, label: lab && !l.operation ? t(lab[0], lab[1], lang) : l.label }
      })
      .filter((l): l is NonNullable<typeof l> => !!l)
    // Saison : CADEAUX DE NOËL en tête (jusqu'au 25 décembre)
    if (new Date() <= new Date('2026-12-25T23:59:59') && !base.some(l => l.path === '/cadeaux-noel')) {
      base.unshift({ href: '/cadeaux-noel#titre', label: 'CHRISTMAS GIFTS', path: '/cadeaux-noel', operation: true } as any)
    }
    // « TOUT » (/boutique) juste après l'onglet de l'opération (CYBER WEEK / NOËL), avant FAV
    const tout = base.find(l => l.path === '/boutique')
    const sansTout = base.filter(l => l.path !== '/boutique')
    if (tout) {
      const iOp = sansTout.findIndex(l => l.operation)
      sansTout.splice(iOp >= 0 ? iOp + 1 : 0, 0, tout)
    }
    return sansTout
  })()

  const cartLabel = t('PANIER', 'CART', lang)
  const accountLabel = t('MON COMPTE', 'MY ACCOUNT', lang)
  const marqueeText = t(
    "// Livraison offerte dès 150€ d'achat // Retrait gratuit en boutique - 8 rue des Ecouffes, 75004 Paris",
    '// Free shipping over €150 // Free in-store pickup — 8 rue des Ecouffes, 75004 Paris',
    lang
  )

  const menuLabel = t('MENU', 'MENU', lang)

  // Mobile : icônes (sac / bonhomme) à la place du texte pour gagner de la place
  const cartContent = (
    <>
      <span className="md:hidden flex items-center gap-1" aria-label={cartLabel} style={{ color: '#000', fontSize: '11px', fontWeight: 700 }}>
        <ShoppingBag size={13} strokeWidth={1.8} />
        {hydrated && count > 0 ? count : null}
      </span>
      <span className="hidden md:inline">{cartLabel} {hydrated && count > 0 ? `(${count})` : ''}</span>
    </>
  )
  const accountContent = (
    <>
      <span className="md:hidden flex items-center" aria-label={accountLabel} style={{ color: '#000' }}><User size={13} strokeWidth={1.8} /></span>
      <span className="hidden md:inline">{accountLabel}</span>
    </>
  )

  const marqueeTrack = (
    <div className="nr-nav-marquee flex items-center whitespace-nowrap">
      {[...Array(10)].map((_, i) => (
        <span
          key={i}
          className="mx-6 md:mx-12"
          style={{
            fontSize: '11px',
            letterSpacing: '0.15em',
            color: bleuElectrique,
            fontWeight: '400',
            fontStyle: 'italic'
          }}
        >
          {marqueeText}{' '}
          <span style={{ fontWeight: 700 }}>// WORLD WIDE DELIVERY</span>
        </span>
      ))}
    </div>
  )

  return (
    <>
      {/* Barre sticky toujours dispo en scroll : MENU + PANIER + COMPTE */}
      <div
        className={`fixed top-0 left-0 right-0 z-50 transition-transform duration-200 ${stickyVisible ? 'translate-y-0' : '-translate-y-full pointer-events-none'}`}
        style={{ fontFamily: fontHelvetica }}
        aria-hidden={!stickyVisible}
      >
        <div className="bg-white border-b border-black px-3 md:px-6 py-2 flex items-center justify-end gap-1.5 md:gap-3">
          {/* Logo fixe à gauche, comme Zara */}
          {(
            <Link
              href="/"
              className="mr-auto uppercase whitespace-nowrap"
              style={{ fontSize: 'clamp(16px, 2.4vw, 26px)', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1, color: '#000' }}
            >
              NOUVELLE RIVE
            </Link>
          )}
          <button
            type="button"
            onClick={() => setStickyMenuOpen((o) => !o)}
            className="p-1 md:px-4 md:py-2 md:border md:border-black md:hover:bg-black md:hover:text-white transition-all duration-200 text-[8px] md:text-[9px]"
            style={{
              letterSpacing: '0.08em',
              fontWeight: '600',
              whiteSpace: 'nowrap',
            }}
            aria-expanded={stickyMenuOpen}
            aria-controls="sticky-menu-panel"
          >
            <span className="md:hidden flex items-center" aria-label={menuLabel} style={{ color: '#000' }}><Menu size={13} strokeWidth={1.8} /></span>
            <span className="hidden md:inline">{menuLabel}</span>
          </button>
          <Link
            href="/panier"
            className="relative p-1 md:px-4 md:py-2 md:border md:border-black md:hover:bg-black md:hover:text-white transition-all duration-200 text-[8px] md:text-[9px]"
            style={{
              letterSpacing: '0.08em',
              fontWeight: '600',
              whiteSpace: 'nowrap',
            }}
          >
            {cartContent}
          </Link>
          <Link
            href={compteHref}
            className="p-1 md:px-4 md:py-2 md:border md:border-black md:hover:bg-black md:hover:text-white transition-all duration-200 text-[8px] md:text-[9px]"
            style={{
              letterSpacing: '0.08em',
              fontWeight: '600',
              whiteSpace: 'nowrap',
            }}
          >
            {accountContent}
          </Link>
        </div>
        {stickyMenuOpen && (
          <div
            id="sticky-menu-panel"
            className="bg-white border-b border-black px-4 md:px-6 py-4 max-h-[70vh] overflow-y-auto"
          >
            <div className="flex flex-col gap-0.5">
              {boutiqueLinks.map((link) => {
                const linkPath = link.href.split('#')[0]
                const active = pathname === linkPath
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setStickyMenuOpen(false)}
                    className="nav-link transition-colors duration-200"
                    style={{
                      fontSize: '11px',
                      letterSpacing: '0.2em',
                      color: active || link.operation ? bleuElectrique : '#000',
                      fontWeight: link.operation ? '700' : active ? '600' : '400',
                      lineHeight: '1.8',
                    }}
                  >
                    {link.label}
                  </Link>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Vidéo bannière (boutique uniquement) */}
      {showVideo && (
        <div className="relative w-full overflow-hidden bg-black">
          <video
            ref={videoRef}
            src="/banner.mp4?v=2"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            className="w-full h-[45vh] md:h-screen object-cover block"
          />
          {/* Accueil : bandeau défilant collé en bas de la vidéo, sans trait de séparation */}
          <div className="absolute bottom-0 left-0 right-0 z-10 overflow-hidden py-2 bg-white/85 backdrop-blur-sm">
            {marqueeTrack}
          </div>
          {/* Logo top-left blanc sur la vidéo (homepage : pas de fond blanc) */}
          <div
            className="absolute top-4 left-4 md:top-6 md:left-6 z-10 flex items-center"
            style={{ fontFamily: fontHelvetica }}
          >
            <Link
              href="/"
              className="uppercase whitespace-nowrap"
              style={{
                fontSize: 'clamp(16px, 3vw, 28px)',
                fontWeight: '700',
                letterSpacing: '-0.01em',
                lineHeight: '1',
                color: '#fff',
              }}
            >
              NOUVELLE RIVE
            </Link>
          </div>
          {/* Boutons top-right blancs sur la vidéo */}
          <div
            className="absolute top-4 right-4 md:top-6 md:right-6 flex flex-row items-center gap-2 md:gap-3 z-10"
            style={{ fontFamily: fontHelvetica }}
          >
            <div className="order-2 flex items-center gap-2 md:gap-3">
              <Link
                href="/panier"
                className="relative p-1 md:px-4 md:py-2 md:border md:border-white md:text-white md:bg-black/30 md:backdrop-blur-sm md:hover:bg-white md:hover:text-black transition-all duration-200 text-[8px] md:text-[9px]"
                style={{
                  letterSpacing: '0.08em',
                  fontWeight: '600',
                  whiteSpace: 'nowrap'
                }}
              >
                {cartContent}
              </Link>
              <Link
                href={compteHref}
                className="p-1 md:px-4 md:py-2 md:border md:border-white md:text-white md:bg-black/30 md:backdrop-blur-sm md:hover:bg-white md:hover:text-black transition-all duration-200 text-[8px] md:text-[9px]"
                style={{
                  letterSpacing: '0.08em',
                  fontWeight: '600',
                  whiteSpace: 'nowrap'
                }}
              >
                {accountContent}
              </Link>
            </div>
            <div className="order-1 scale-90 md:scale-100 origin-right">
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}

      {/* Accueil : décompte de l'opération en cours, juste sous la vidéo */}
      {showVideo && operationActive(OPERATION_EN_COURS) && <DecompteOperation />}

      <nav
        className={`relative ${showVideo ? 'bg-transparent' : 'bg-white'}`}
        style={{ fontFamily: fontHelvetica, zIndex: 10 }}
      >
        <div className={`px-4 md:px-6 ${showVideo ? '' : 'pt-4 md:pt-6 pb-3 md:pb-4'} flex flex-col gap-2`}>
          {!showVideo && (
            <div className="flex justify-between items-center gap-3">
              <Link
                href="/"
                className="uppercase whitespace-nowrap"
                style={{
                  fontSize: 'clamp(20px, 6vw, 72px)',
                  fontWeight: '700',
                  letterSpacing: '-0.01em',
                  lineHeight: '1',
                  color: '#000'
                }}
              >
                NOUVELLE RIVE
              </Link>
              <div className="flex items-center gap-1.5 md:gap-3 shrink-0">
                {/* Mobile : FR/EN avant le panier, sur la même ligne */}
                <div className="md:hidden scale-90 origin-right">
                  <LanguageSwitcher />
                </div>
                <Link
                  href="/panier"
                  className="relative p-1 md:px-4 md:py-2 md:border md:border-black md:hover:bg-black md:hover:text-white transition-all duration-200 text-[8px] md:text-[9px]"
                  style={{
                    letterSpacing: '0.08em',
                    fontWeight: '600',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {cartContent}
                </Link>
                <Link
                  href={compteHref}
                  className="p-1 md:px-4 md:py-2 md:border md:border-black md:hover:bg-black md:hover:text-white transition-all duration-200 text-[8px] md:text-[9px]"
                  style={{
                    letterSpacing: '0.08em',
                    fontWeight: '600',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {accountContent}
                </Link>
              </div>
            </div>
          )}

          {!showVideo && (
            <div className="hidden md:flex justify-end">
              <div className="scale-75 md:scale-100 origin-top-right">
                <LanguageSwitcher />
              </div>
            </div>
          )}
        </div>

        <div style={{ borderBottom: '1px solid #000' }} />

        {/* Onglets en carreaux bleu flash (toutes les pages). Page active = case blanche. */}
        <div className="flex w-full overflow-x-auto" style={{ scrollbarWidth: 'none', background: bleuElectrique }}>
          {homeLinks.map((link, i) => {
            const active = pathname === link.path
            return (
              <Link
                key={link.href}
                href={link.href}
                className="nav-home-link flex-auto flex items-center justify-center text-center px-3 py-2 whitespace-nowrap transition-colors duration-200 uppercase"
                style={{
                  fontSize: '10px',
                  letterSpacing: '0.1em',
                  lineHeight: 1.3,
                  color: active ? bleuElectrique : '#fff',
                  background: active ? '#fff' : undefined,
                  fontWeight: link.operation || active ? '700' : '500',
                  borderRight: i < homeLinks.length - 1 ? '1px solid #fff' : undefined,
                }}
              >
                {link.label}
              </Link>
            )
          })}
        </div>

        {!showVideo && <div style={{ borderBottom: '1px solid #000' }} />}

        {!showVideo && !pathname?.startsWith('/iconiques-upcy') && <div className="overflow-hidden py-2">{marqueeTrack}</div>}

        <div style={{ borderBottom: '1px solid #000' }} />
      </nav>

      <style jsx>{`
        @keyframes marquee {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }
        .animate-marquee {
          animation: marquee 10s linear infinite;
        }
        .animate-marquee:hover {
          animation-play-state: paused;
        }
      `}</style>

      <style jsx global>{`
        @keyframes nr-nav-marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .nr-nav-marquee { animation: nr-nav-marquee 10s linear infinite; }
        .nr-nav-marquee:hover { animation-play-state: paused; }
        .nav-home-link:hover { background: #fff; color: #0000FF !important; }
        .nav-link:hover {
          color: #0000FF !important;
        }
        /* Marge respirable au-dessus du titre quand on arrive via #titre */
        #titre {
          scroll-margin-top: 120px;
        }
        @media (min-width: 768px) {
          #titre {
            scroll-margin-top: 140px;
          }
        }
      `}</style>
    </>
  )
}
