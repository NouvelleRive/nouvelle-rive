import type { Metadata } from 'next'
import HomeAccueil, { type HomeChineuse, type HomeCategorie, type HomeProduit } from '@/components/HomeAccueil'
import { getCoupsDeCoeurServer } from '@/lib/produitsServer'
import { buildProduitSlug } from '@/lib/produitSlug'
import { getChineusesLiteCached } from '@/lib/getChineusesLiteCached'
import { OPERATION_EN_COURS, operationActive } from '@/lib/remiseOperation'

export const revalidate = 3600

export const metadata: Metadata = {
  title: { absolute: 'NOUVELLE RIVE — Vintage Upcycling Régénéré Marais' },
  description:
    "Boutique slow fashion au cœur du Marais à Paris. Woman owned. Pièces uniques chinées ou designées par des créatrices indépendantes et engagées — vintage de luxe, upcycling, créatrices. 8 rue des Ecouffes, 75004 Paris.",
  alternates: { canonical: 'https://www.nouvellerive.eu/' },
  openGraph: {
    title: 'NOUVELLE RIVE — Vintage Upcycling Régénéré Marais',
    description: "Boutique slow fashion au cœur du Marais à Paris. Woman owned. Pièces uniques chinées ou designées par des créatrices indépendantes et engagées — vintage de luxe, upcycling, créatrices. 8 rue des Ecouffes, 75004 Paris.",
    url: 'https://www.nouvellerive.eu',
    type: 'website',
    siteName: 'NOUVELLE RIVE',
    images: [{ url: '/facade%20paysage.jpg', width: 1200, height: 630, alt: 'NOUVELLE RIVE — Boutique 8 rue des Ecouffes, Le Marais' }],
    locale: 'fr_FR',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NOUVELLE RIVE — Vintage Upcycling Régénéré Marais',
    description: "Boutique slow fashion au cœur du Marais à Paris. Woman owned. Pièces uniques chinées ou designées par des créatrices indépendantes et engagées — vintage de luxe, upcycling, créatrices. 8 rue des Ecouffes, 75004 Paris.",
    images: ['/facade%20paysage.jpg'],
  },
}

// Catégories du slider (libellés courts). `image` = photo à fournir (vide = tuile typo).
// Liste fixe : aucune lecture de données (l'ancien calcul sur tout le cache produits
// rendait l'accueil extrêmement lent).
const CATEGORIES: HomeCategorie[] = [
  { slug: 'veste-manteau', fr: 'Manteaux', en: 'Coats', image: '' },
  { slug: 'robe', fr: 'Robes', en: 'Dresses', image: '' },
  { slug: 'pull', fr: 'Pulls', en: 'Knitwear', image: '' },
  { slug: 'haut', fr: 'Hauts', en: 'Tops', image: '' },
  { slug: 'chemise', fr: 'Chemises', en: 'Shirts', image: '' },
  { slug: 'pantalon', fr: 'Pantalons', en: 'Trousers', image: '' },
  { slug: 'jupe', fr: 'Jupes', en: 'Skirts', image: '' },
  { slug: 'sac', fr: 'Sacs', en: 'Bags', image: '' },
  { slug: 'chaussures', fr: 'Chaussures', en: 'Shoes', image: '' },
  { slug: 'ceinture', fr: 'Ceintures', en: 'Belts', image: '' },
  { slug: 'foulard', fr: 'Foulards', en: 'Scarves', image: '' },
  { slug: 'lunettes', fr: 'Lunettes', en: 'Sunglasses', image: '' },
  { slug: 'collier', fr: 'Colliers', en: 'Necklaces', image: '' },
  { slug: 'bague', fr: 'Bagues', en: 'Rings', image: '' },
  { slug: 'bracelet', fr: 'Bracelets', en: 'Bracelets', image: '' },
  { slug: 'boucles-d-oreilles', fr: "Boucles d'oreilles", en: 'Earrings', image: '' },
]

async function getChineuses(): Promise<HomeChineuse[]> {
  try {
    const all = await getChineusesLiteCached()
    return all
      .filter(c => c.displayOnWebsite === true && c.imageUrl && c.accroche)
      .map(c => ({
        nom: c.nom || c.uid,
        slug: c.slug || c.uid,
        imageUrl: c.imageUrl!,
        imagePosition: c.imagePosition || '50% 50%',
        accroche: c.accroche || '',
        accrocheEn: c.accrocheEn || '',
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
  } catch (err) {
    console.error('[home] getChineuses error:', err)
    return []
  }
}

export default async function HomePage() {
  const [chineuses, favs] = await Promise.all([getChineuses(), getCoupsDeCoeurServer(50).catch(() => [])])
  // Pièces fav : photo = imageUrls[0] (règle site), lien = fiche produit
  const favs4 = favs.filter(p => p.imageUrls?.[0]).slice(0, 4)

  // Vidéo à côté des favoris : celle de la chineuse d'une des pièces affichées
  // (trigramme = préfixe du SKU, longest-match pour MAKCHA → MAK), via le cache chineuses.
  let favVideo = ''
  try {
    const lite = await getChineusesLiteCached()
    const tris = lite
      .filter(c => c.trigramme && c.videos?.length)
      .sort((a, b) => b.trigramme.length - a.trigramme.length)
    for (const p of favs4) {
      const prefix = (p.sku || '').match(/^[A-Za-z]+/)?.[0]?.toUpperCase()
      const ch = prefix ? tris.find(c => prefix.startsWith(c.trigramme.toUpperCase())) : undefined
      if (ch) { favVideo = ch.videos[0]; break }
    }
  } catch (err) {
    console.error('[home] favVideo error:', err)
  }

  const favoris: HomeProduit[] = favs4
    .map(p => ({
      id: p.id,
      nom: (p.nom || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, ''),
      marque: p.marque,
      prix: p.prix,
      remiseBlackWeek: p.remiseBlackWeek,
      image: p.imageUrls[0],
      href: '/' + buildProduitSlug(p) + '#titre',
    }))
  return (
    <HomeAccueil
      chineuses={chineuses}
      categories={CATEGORIES}
      favoris={favoris}
      favVideo={favVideo}
      operationActive={operationActive(OPERATION_EN_COURS)}
    />
  )
}
