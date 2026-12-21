'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { TEXTES_ECO_CIRCULAIRE, TexteEcoKey } from '@/lib/textesEcoCirculaire'
import { useCart } from '@/lib/cart'
import LazyAutoplayVideo from '@/components/LazyAutoplayVideo'
import Breadcrumbs from '@/components/Breadcrumbs'
import TryOnLunettes from './TryOnLunettes'
import { useLang, t, translateCategory, translateMaterial, translateColor } from '@/lib/i18n'
import { getTypeSlug } from '@/lib/produitSlug'
import { getTypeShortLabel } from '@/lib/typeLabels'
import { LUXURY_BRANDS } from '@/lib/admin/helpers'
import { formatPrix } from '@/lib/formatPrix'
import CollectionRow from '@/components/CollectionRow'
import { PrixBlackWeekFiche, BandeauBlackWeekFiche } from '@/components/PrixBlackWeek'
import { OPERATION_EN_COURS, remiseEffective, prixClient } from '@/lib/remiseOperation'
import { marketingAllowed } from '@/lib/consent'
import { pixelViewContent } from '@/lib/metaPixel'

const DIACRITICS_PROD = /[̀-ͯ]/g
function slugifyMarqueLink(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(DIACRITICS_PROD, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
function isLuxuryMarque(marque?: string): boolean {
  if (!marque) return false
  const slug = slugifyMarqueLink(marque)
  return LUXURY_BRANDS.some(b => slugifyMarqueLink(b) === slug)
}

export type Produit = {
  id: string
  nom: string
  nomEn?: string
  prix: number
  remiseBlackWeek?: number
  imageUrls: string[]
  sku?: string
  photos?: {
    face?: string
    faceOnModel?: string
    dos?: string
    dosOnModel?: string
    details?: string[]
  }
  categorie: any
  marque?: string
  description?: string
  descriptionEn?: string
  taille?: string
  color?: string
  material?: string
  madeIn?: string
  etat?: string
  composition?: string
  entretien?: string
  vendu: boolean
  videoUrl?: string
  videos?: string[]
}

export type ChineuseInfo = {
  accroche?: string
  accrocheEn?: string
  description?: string
  descriptionEn?: string
  nom?: string
  texteEcoCirculaire?: number
  stockType?: string
  slug?: string
  trigramme?: string
  authUid?: string
}

export type SimilarProduit = {
  id: string
  nom: string
  marque?: string
  prix: number
  imageUrl: string | null
  vendu: boolean
  path: string
}

const categoriesSansTaille = ['bijoux', "boucles d'oreilles", 'colliers', 'bracelets', 'bagues', 'lunettes', 'lunettes de soleil', 'montres', 'accessoires']

function getAllImages(p: Produit): string[] {
  if (p.imageUrls?.length > 0) {
    const urls = [...p.imageUrls]
    if (p.photos) {
      ;[p.photos.face, p.photos.faceOnModel, p.photos.dos, p.photos.dosOnModel, ...(p.photos.details || [])].forEach(u => {
        if (u && !urls.includes(u)) urls.push(u)
      })
    }
    return urls
  }
  const imgs: string[] = []
  if (p.photos) {
    if (p.photos.face) imgs.push(p.photos.face)
    if (p.photos.faceOnModel) imgs.push(p.photos.faceOnModel)
    if (p.photos.dos) imgs.push(p.photos.dos)
    if (p.photos.dosOnModel) imgs.push(p.photos.dosOnModel)
    if (p.photos.details) imgs.push(...p.photos.details)
  }
  return imgs
}

function AccordionSection({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  return (
    <div style={{ borderBottom: '1px solid #000' }}>
      <button onClick={() => setIsOpen(!isOpen)} className="w-full flex justify-between items-center py-5 px-0 text-left transition hover:opacity-60">
        <h2 className="uppercase m-0" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', fontSize: '13px', letterSpacing: '0.05em', fontWeight: '400' }}>{title}</h2>
        <span className="transition-transform duration-300" style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', fontSize: '20px', fontWeight: '300' }}>∨</span>
      </button>
      <div className="overflow-hidden transition-all duration-300" style={{ maxHeight: isOpen ? '500px' : '0', opacity: isOpen ? 1 : 0 }}>
        <div className="pb-6">{children}</div>
      </div>
    </div>
  )
}

export default function ProduitClient({
  produit,
  chineuseInfo,
  similarProduits = [],
  collectionProduits = [],
  collectionNom = null,
  currentTypeSlug = '',
}: {
  produit: Produit
  chineuseInfo: ChineuseInfo | null
  similarProduits?: SimilarProduit[]
  collectionProduits?: SimilarProduit[]
  collectionNom?: string | null
  currentTypeSlug?: string
}) {
  const router = useRouter()
  const lang = useLang()
  const { addItem, hasItem, hydrated } = useCart()
  const [justAdded, setJustAdded] = useState(false)
  const fontHelvetica = '"Helvetica Neue", Helvetica, Arial, sans-serif'

  // Au montage de la page produit : scroll directement sur le produit (#titre),
  // pas sur la navbar en haut de page.
  useEffect(() => {
    const el = document.getElementById('titre')
    if (el) {
      el.scrollIntoView({ block: 'start' })
    } else {
      window.scrollTo(0, 0)
    }
  }, [produit.id])

  // Meta Pixel : vue produit (gated par consentement).
  useEffect(() => {
    if (produit.vendu) return
    if (marketingAllowed()) {
      pixelViewContent({ id: produit.sku || produit.id, value: produit.prix, name: produit.nom })
    }
  }, [produit.id, produit.vendu, produit.sku, produit.prix, produit.nom])

  // Pièces récemment vues (navigateur uniquement) : reprises dans le mail de bienvenue du club NR.
  useEffect(() => {
    if (produit.vendu) return
    const image = produit.imageUrls?.[0] || produit.photos?.face
    if (!image) return
    try {
      const cle = 'nr-vus'
      const vus = JSON.parse(localStorage.getItem(cle) || '[]').filter((p: any) => p?.id !== produit.id)
      vus.unshift({ id: produit.id, nom: produit.nom, material: (produit as any).material || '', color: (produit as any).color || '', taille: (produit as any).taille || '', prix: produit.prix, remiseBlackWeek: (produit as any).remiseBlackWeek || 0, imageUrl: image, marque: produit.marque || null, url: window.location.pathname })
      localStorage.setItem(cle, JSON.stringify(vus.slice(0, 12)))
    } catch { /* stockage bloqué : rien de grave */ }
  }, [produit.id, produit.vendu, produit.nom, produit.prix, produit.marque, produit.imageUrls, produit.photos])

  const afficherTaille = (categorie: any) => {
    const catLower = (typeof categorie === 'string' ? categorie : categorie?.label || '').toLowerCase()
    return !categoriesSansTaille.some(cat => catLower.includes(cat))
  }

  const handleAjouterPanier = () => {
    const ok = addItem({
      id: produit.id,
      nom: produit.nom,
      // Black Week : panier au prix client (recalculé côté serveur au paiement)
      prix: prixClient(produit.prix, remiseEffective(OPERATION_EN_COURS, produit.remiseBlackWeek)),
      imageUrl: produit.imageUrls?.[0] || produit.photos?.face || null,
      marque: produit.marque || null,
      sku: produit.sku || null,
    })
    if (ok) {
      setJustAdded(true)
      setTimeout(() => setJustAdded(false), 1500)
    }
  }

  const dansLePanier = hasItem(produit.id)

  const allImages = getAllImages(produit)
  const videoUrls = (produit.videos && produit.videos.length > 0 ? produit.videos : (produit.videoUrl ? [produit.videoUrl] : []))
    .filter(u => /\.mp4(\?|$)/i.test(u))
  const loopPhotos = allImages.length + videoUrls.length > 1
  const photosRef = useRef<HTMLDivElement>(null)
  const photosListRef = useRef<HTMLDivElement>(null)

  // Desktop : les photos défilent verticalement en boucle infinie, même sans scroller
  // (pause au survol, la molette reste utilisable). La liste est doublée pour boucler sans saut.
  useEffect(() => {
    const el = photosRef.current
    const list = photosListRef.current
    if (!el || !list || !loopPhotos || !window.matchMedia('(min-width: 1024px)').matches) return
    let raf = 0, last = 0, pos = el.scrollTop, hover = false
    const onEnter = () => { hover = true }
    const onLeave = () => { hover = false }
    el.addEventListener('mouseenter', onEnter)
    el.addEventListener('mouseleave', onLeave)
    const tick = (now: number) => {
      const dt = last ? Math.min(now - last, 100) : 0
      last = now
      if (Math.abs(el.scrollTop - pos) > 2) pos = el.scrollTop // scroll manuel
      if (!hover) pos += dt * 0.09 // 90 px/s
      const loopH = list.offsetHeight
      if (loopH > 0 && pos >= loopH) pos -= loopH
      el.scrollTop = pos
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('mouseenter', onEnter)
      el.removeEventListener('mouseleave', onLeave)
    }
  }, [loopPhotos])

  if (produit.vendu) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-white" style={{ fontFamily: fontHelvetica }}>
        <p className="uppercase text-xs tracking-widest mb-2" style={{ color: '#999' }}>
          {t('Vendu', 'Sold', lang)}
        </p>
        <p className="text-xs mb-6" style={{ color: '#999' }}>
          {t('Cette pièce a trouvé preneur', 'This piece has found a new home', lang)}
        </p>
        <Link href="/boutique" className="uppercase text-xs tracking-widest hover:opacity-50 transition">
          {t("← Découvrir d'autres pièces", '← Discover other pieces', lang)}
        </Link>
      </div>
    )
  }

  const catRaw = typeof produit.categorie === 'string' ? produit.categorie : (produit.categorie as any)?.label || ''
  const catClean = catRaw.replace(/^[A-Z]{2,5}\s*[-–]\s*/, '').trim()

  return (
    <>
    <div id="titre" className="flex flex-col lg:flex-row bg-white" style={{ fontFamily: fontHelvetica, minHeight: 'calc(100vh - 80px)' }}>
      {/* LEFT: Photos */}
      <div ref={photosRef} className="w-full lg:w-1/2 lg:max-h-screen lg:self-start lg:overflow-y-auto lg:sticky lg:top-0" style={{ borderRight: '1px solid #000', scrollbarWidth: 'none' }}>
        {allImages.length > 0 ? (
          <>
            {[0, 1].map(copy => (copy === 1 && !loopPhotos) ? null : (
            <div key={copy} ref={copy === 0 ? photosListRef : undefined} className={copy === 1 ? 'hidden lg:flex flex-col' : 'flex flex-col'} aria-hidden={copy === 1 || undefined}>
              {/* 1ère photo en premier */}
              {allImages[0] && (
                <div className="w-full aspect-square overflow-hidden bg-white" style={{ borderBottom: '1px solid #000' }}>
                  <img src={allImages[0]} alt={`${produit.nom} - Photo 1`} className="w-full h-full object-cover" />
                </div>
              )}
              {/* Puis toutes les vidéos (mp4) */}
              {videoUrls.map((url, i) => (
                  <div key={`vid-${i}`} className="w-full" style={{ borderBottom: '1px solid #000' }}>
                    <LazyAutoplayVideo src={url} className="w-full h-auto" style={{ background: '#000', display: 'block' }} />
                  </div>
                ))}
              {/* Puis le reste des photos */}
              {allImages.slice(1).map((url, index) => (
                <div key={`img-${index + 1}`} className="w-full aspect-square overflow-hidden bg-white" style={{ borderBottom: '1px solid #000' }}>
                  <img src={url} alt={`${produit.nom} - Photo ${index + 2}`} className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
            ))}
            {produit.photos?.faceOnModel && (
              <p className="lg:sticky lg:bottom-0 bg-white" style={{ fontSize: '10px', color: '#999', fontWeight: '300', padding: '8px 12px', textAlign: 'center', borderTop: '1px solid #000' }}>
                {t(
                  "Photo d'illustration générée par intelligence artificielle. Non contractuelle.",
                  'AI-generated illustrative photo. For reference only.',
                  lang
                )}
              </p>
            )}
          </>
        ) : (
          <div className="w-full h-screen flex items-center justify-center" style={{ backgroundColor: '#fafafa' }}>
            <p className="uppercase text-xs tracking-widest" style={{ color: '#ccc' }}>{t('Pas de photo', 'No photo', lang)}</p>
          </div>
        )}
      </div>

      {/* RIGHT: Product Info */}
      <div className="w-full lg:w-1/2 lg:h-screen lg:overflow-y-auto">
        <div className="px-6 lg:px-12 py-8 lg:py-12">
          <div className="pb-8 mb-0">
            <BandeauBlackWeekFiche remiseBlackWeek={produit.remiseBlackWeek} />
            <Breadcrumbs
              typeSlug={getTypeSlug(produit.categorie)}
              marque={produit.marque}
              nom={(lang === 'en' && produit.nomEn ? produit.nomEn : produit.nom).replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '')}
            />
            <h1 className="uppercase mb-4">
              {produit.marque && (
                <span className="block mb-1" style={{ fontSize: 'clamp(28px, 9vw, 48px)', letterSpacing: '0.05em', fontWeight: '700', lineHeight: '1.1', overflowWrap: 'break-word' }}>
                  {produit.marque}
                </span>
              )}
              <span className="block" style={{ fontSize: '20px', letterSpacing: '0.08em', fontWeight: '300', color: '#000' }}>
                {(lang === 'en' && produit.nomEn ? produit.nomEn : produit.nom).replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '')}
              </span>
            </h1>
            {produit.sku && (
              <p style={{ fontSize: '0.7rem', color: '#999', marginTop: '-12px', marginBottom: '16px', letterSpacing: '0.05em' }}>
                {produit.sku}
              </p>
            )}
            <p className="mb-6" style={{ fontSize: '16px', letterSpacing: '0.02em' }}>
              <PrixBlackWeekFiche prix={produit.prix} remiseBlackWeek={produit.remiseBlackWeek} />
            </p>
            {(lang === 'en' && produit.descriptionEn ? produit.descriptionEn : produit.description) && (
              <p style={{ fontSize: '13px', lineHeight: '1.7', color: '#333', fontWeight: '300', whiteSpace: 'pre-wrap' }}>
                {lang === 'en' && produit.descriptionEn ? produit.descriptionEn : produit.description}
              </p>
            )}
            <p style={{ fontSize: '11px', lineHeight: '1.6', color: '#999', fontWeight: '300', marginTop: '16px' }}>
              {t(
                "Pièce vintage ou upcyclée — peut présenter quelques défauts ou traces d'usure. Vendu en l'état.",
                'Vintage or upcycled item — may show minor imperfections or signs of wear. Sold as is.',
                lang
              )}
            </p>

            <div className="mt-8 mb-6 space-y-3">
              <button
                onClick={handleAjouterPanier}
                disabled={!hydrated || dansLePanier}
                className="w-full py-4 uppercase transition hover:opacity-80 disabled:opacity-100 disabled:cursor-default"
                style={{
                  backgroundColor: dansLePanier ? '#0000FF' : '#000',
                  color: '#fff',
                  fontSize: '13px',
                  letterSpacing: '0.15em',
                  fontWeight: '400'
                }}
              >
                {justAdded
                  ? t('AJOUTÉ AU PANIER ✓', 'ADDED TO CART ✓', lang)
                  : dansLePanier
                    ? t('DÉJÀ DANS LE PANIER', 'ALREADY IN CART', lang)
                    : t('AJOUTER AU PANIER', 'ADD TO CART', lang)}
              </button>
              {dansLePanier && (
                <button
                  onClick={() => router.push('/panier')}
                  className="w-full py-4 uppercase transition hover:bg-black hover:text-white border border-black"
                  style={{ backgroundColor: '#fff', color: '#000', fontSize: '13px', letterSpacing: '0.15em', fontWeight: '400' }}
                >
                  {t('VOIR LE PANIER', 'VIEW CART', lang)}
                </button>
              )}
              {(produit.sku || '').toUpperCase().startsWith('MAK') && allImages[0] && (
                <TryOnLunettes image={allImages[0]} nom={produit.nom} lang={lang} />
              )}
            </div>

            <AccordionSection title={t('Économie circulaire et engagement', 'Circular economy & commitment', lang)}>
              <div style={{ fontSize: '14px', lineHeight: '1.8', color: '#1a1a1a', fontWeight: '400' }}>
                {(() => {
                  const key = (chineuseInfo?.texteEcoCirculaire || 1) as TexteEcoKey
                  const texte = TEXTES_ECO_CIRCULAIRE[key]
                  return <p style={{ marginBottom: '16px' }}>{lang === 'en' ? texte.en : texte.fr}</p>
                })()}
                {lang === 'en' ? (
                  <p>Every brand at NOUVELLE RIVE is committed,{' '}<Link href="/nos-creatrices" style={{ color: '#000', textDecoration: 'underline' }}>discover them</Link>.</p>
                ) : (
                  <p>Chaque marque présente chez NOUVELLE RIVE est engagée,{' '}<Link href="/nos-creatrices" style={{ color: '#000', textDecoration: 'underline' }}>découvrez-les</Link>.</p>
                )}
              </div>
            </AccordionSection>

            {(produit.marque || produit.categorie || produit.taille || produit.material || produit.color || produit.madeIn || produit.composition || produit.etat) && (
              <AccordionSection title={t('Taille et caractéristiques', 'Size & details', lang)} defaultOpen={true}>
                <div style={{ fontSize: '14px', lineHeight: '2', color: '#1a1a1a', fontWeight: '400' }}>
                  {produit.marque && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Marque', 'Brand', lang)}</span>{produit.marque}</p>
                  )}
                  {catClean && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Catégorie', 'Category', lang)}</span>{translateCategory(catClean, lang)}</p>
                  )}
                  {produit.material && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Matière', 'Material', lang)}</span>{translateMaterial(produit.material, lang)}</p>
                  )}
                  {produit.composition && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Composition', 'Composition', lang)}</span>{produit.composition}</p>
                  )}
                  {produit.color && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Couleur', 'Color', lang)}</span>{translateColor(produit.color, lang)}</p>
                  )}
                  {afficherTaille(produit.categorie) && produit.taille && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Taille', 'Size', lang)}</span>{produit.taille}</p>
                  )}
                  {produit.madeIn && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('Origine', 'Origin', lang)}</span>{produit.madeIn.replace(/^Made in\s+/i, '').trim()}</p>
                  )}
                  {produit.etat && (
                    <p><span style={{ color: '#888', display: 'inline-block', minWidth: '110px' }}>{t('État', 'Condition', lang)}</span>{produit.etat}</p>
                  )}
                </div>
              </AccordionSection>
            )}

            <AccordionSection title={t('À propos de Nouvelle Rive', 'About Nouvelle Rive', lang)}>
              <div style={{ fontSize: '14px', lineHeight: '1.8', color: '#1a1a1a', fontWeight: '400' }}>
                <p style={{ marginBottom: '12px' }}>
                  {t(
                    'Nouvelle Rive réunit des chineuses indépendantes qui sélectionnent les plus belles pièces vintage de Paris. Chaque pièce passe par notre boutique du Marais pour une vérification en main propre.',
                    'Nouvelle Rive brings together independent vintage hunters who curate the finest vintage pieces in Paris. Every item is checked in person at our Le Marais boutique.',
                    lang
                  )}
                </p>
              </div>
            </AccordionSection>

            <AccordionSection title={t('Entretien', 'Care', lang)}>
              <p style={{ fontSize: '13px', lineHeight: '1.7', color: '#666', fontWeight: '300' }}>
                {produit.entretien || t(
                  "Nous recommandons un nettoyage à sec pour préserver la qualité de cette pièce. Rangez-la à l'abri de la lumière directe et de l'humidité.",
                  'We recommend dry cleaning to preserve the quality of this piece. Store away from direct sunlight and humidity.',
                  lang
                )}
              </p>
            </AccordionSection>

            {chineuseInfo && (chineuseInfo.accroche || chineuseInfo.description) && (() => {
              const accrocheLocale = lang === 'en' ? (chineuseInfo.accrocheEn || chineuseInfo.accroche) : chineuseInfo.accroche
              const descriptionLocale = lang === 'en' ? (chineuseInfo.descriptionEn || chineuseInfo.description) : chineuseInfo.description
              return (
                <AccordionSection title={chineuseInfo.stockType === 'smallBatch' ? t('Histoire de la maison', 'About the house', lang) : t('Découvrir la chineuse', 'Meet the curator', lang)}>
                  {chineuseInfo.nom && (
                    <p style={{ fontSize: '18px', letterSpacing: '0.05em', fontWeight: '600', marginBottom: '8px', textTransform: 'uppercase' }}>
                      {chineuseInfo.nom}
                    </p>
                  )}
                  {accrocheLocale && (
                    <p style={{ fontSize: '14px', lineHeight: '1.7', color: '#333', fontWeight: '400', fontStyle: 'italic', marginBottom: '12px' }}>
                      {accrocheLocale}
                    </p>
                  )}
                  {descriptionLocale && (
                    <p style={{ fontSize: '13px', lineHeight: '1.7', color: '#666', fontWeight: '300' }}>
                      {descriptionLocale}
                    </p>
                  )}
                </AccordionSection>
              )
            })()}

            <AccordionSection title={t('Livraison & retrait', 'Delivery & pickup', lang)}>
              <div style={{ fontSize: '13px', lineHeight: '2', color: '#666', fontWeight: '300' }}>
                {lang === 'en' ? (
                  <>
                    <p>• Free in-store pickup — 8 rue des Ecouffes, 75004 Paris</p>
                    <p>• Colissimo shipping — €15 (free from your 2nd item of the day)</p>
                    <p>• Ships within 48 business hours</p>
                    <p>• Secure payment by credit card</p>
                  </>
                ) : (
                  <>
                    <p>• Retrait gratuit en boutique — 8 rue des Ecouffes, 75004 Paris</p>
                    <p>• Livraison Colissimo — 15€ (offerte dès le 2e achat de la journée)</p>
                    <p>• Expédition sous 48h ouvrées</p>
                    <p>• Paiement sécurisé par carte bancaire</p>
                  </>
                )}
              </div>
            </AccordionSection>
          </div>
        </div>
      </div>
    </div>
    {collectionProduits.length > 1 && (
      <CollectionRow title={collectionNom ? t(`Collection ${collectionNom}`, `${collectionNom} collection`, lang) : t('Dans la même collection', 'From the same collection', lang)} produits={collectionProduits} currentId={produit.id} />
    )}
    {similarProduits.length > 0 && (
      <section style={{ borderTop: '1px solid #000', fontFamily: fontHelvetica, background: '#fff' }}>
        <h2 className="uppercase px-6 lg:px-12 pt-12 pb-8" style={{ fontSize: 'clamp(20px, 3vw, 32px)', letterSpacing: '0.05em', fontWeight: 700 }}>
          {t('Vous aimerez aussi', 'You may also like', lang)}
        </h2>
        {/* Défilé horizontal sans espacement, 4 tuiles par écran (2 sur mobile), bordures comme la grille « Tout » */}
        <div className="flex overflow-x-auto snap-x snap-mandatory" style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000', scrollbarWidth: 'none' }}>
          {similarProduits.map((p) => (
            <Link key={p.id} href={`/${p.path}`} className="group flex flex-col shrink-0 w-1/2 lg:w-1/4 snap-start" style={{ borderRight: '1px solid #000' }}>
              <div className="aspect-square overflow-hidden bg-white">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.nom} loading="lazy" className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${p.vendu ? 'opacity-50' : ''}`} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gray-100">
                    <p className="text-xs text-gray-400 uppercase">{t('Image à venir', 'Image coming soon', lang)}</p>
                  </div>
                )}
              </div>
              <div className="py-2 md:py-3 px-1 md:px-2 text-center bg-white">
                <h3 className="uppercase font-semibold line-clamp-2 mb-1" style={{ fontSize: '11px', letterSpacing: '0.05em' }}>
                  {p.nom.replace(/^[A-Z]{2,10}\d{1,4}\s*[-–]\s*/i, '')}
                </h3>
                {p.marque && (
                  <p className="uppercase mb-1 line-clamp-1" style={{ fontSize: '11px', color: '#666', letterSpacing: '0.05em' }}>{p.marque}</p>
                )}
                <p style={{ fontSize: '11px' }}>{formatPrix(p.prix)} €</p>
              </div>
            </Link>
          ))}
        </div>
        <div className="px-6 lg:px-12 pb-12">
          <div className="mt-10flex flex-col sm:flex-row gap-3 sm:gap-6 items-start sm:items-center justify-center">
            {chineuseInfo?.slug && chineuseInfo?.nom && (
              <Link href={`/nos-creatrices/${chineuseInfo.slug}`} className="uppercase hover:underline" style={{ fontSize: '11px', letterSpacing: '0.08em', fontWeight: 600 }}>
                {chineuseInfo.stockType === 'smallBatch'
                  ? t(`Voir toutes les pièces de la créatrice ${chineuseInfo.nom}`, `See all pieces by designer ${chineuseInfo.nom}`, lang)
                  : t(`Voir toutes les pièces de la curatrice ${chineuseInfo.nom}`, `See all pieces by curator ${chineuseInfo.nom}`, lang)} →
              </Link>
            )}
            {currentTypeSlug && currentTypeSlug !== 'piece' && (
              <Link href={`/${currentTypeSlug}`} className="uppercase hover:underline" style={{ fontSize: '11px', letterSpacing: '0.08em', fontWeight: 600 }}>
                {t(`Voir tous les ${getTypeShortLabel(currentTypeSlug, 'fr').toLowerCase()}`, `See all ${getTypeShortLabel(currentTypeSlug, 'en').toLowerCase()}`, lang)} →
              </Link>
            )}
            {isLuxuryMarque(produit.marque) && produit.marque && (
              <Link href={`/designer/${slugifyMarqueLink(produit.marque)}`} className="uppercase hover:underline" style={{ fontSize: '11px', letterSpacing: '0.08em', fontWeight: 600 }}>
                {t(`Voir toutes les pièces ${produit.marque}`, `See all ${produit.marque} pieces`, lang)} →
              </Link>
            )}
          </div>
        </div>
      </section>
    )}
    </>
  )
}
