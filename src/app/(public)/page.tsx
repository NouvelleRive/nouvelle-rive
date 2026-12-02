import type { Metadata } from 'next'
import HomeAccueil, { type HomeChineuse, type HomeCategorie, type HomeProduit } from '@/components/HomeAccueil'
import { getCoupsDeCoeurServer } from '@/lib/produitsServer'
import { buildProduitSlug } from '@/lib/produitSlug'
import { diversifierPieces } from '@/lib/diversifierPieces'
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
  { slug: 'veste-manteau', fr: 'Manteaux', en: 'Coats', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1788962231951_juos9t.png' },
  { slug: 'robe', fr: 'Robes', en: 'Dresses', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1794326545539_uuhtkb.png' },
  { slug: 'pull-gilet', fr: 'Pulls', en: 'Knitwear', image: 'https://nouvellerive.b-cdn.net/produits/detoured_1794062113414_9izm5u.png' },
  { slug: 'haut', fr: 'Hauts', en: 'Tops', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1792052424676_tyi88z.png' },
  { slug: 'chemise', fr: 'Chemises', en: 'Shirts', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1795008106964_4y5xit.png' },
  { slug: 'pantalon', fr: 'Pantalons', en: 'Trousers', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1791220682111_i81a9f.png' },
  { slug: 'jupe-short', fr: 'Jupes', en: 'Skirts', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1795711567345_b5naaw.png' },
  { slug: 'sac', fr: 'Sacs', en: 'Bags', image: 'https://nouvellerive.b-cdn.net/produits/detoured_1790092740957_862txf.png' },
  { slug: 'chaussures', fr: 'Chaussures', en: 'Shoes', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1791818745097_t5pswn.png' },
  { slug: 'foulard', fr: 'Foulards', en: 'Scarves', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1784413695130_d40p1b.png' },
  { slug: 'lunettes', fr: 'Lunettes', en: 'Sunglasses', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1784630038100_m7p627.png' },
  { slug: 'collier', fr: 'Colliers', en: 'Necklaces', image: 'https://nouvellerive.b-cdn.net/produits/HKR2KsdmW7GcKGxxSTWB_face_1770044140168.png' },
  { slug: 'bague', fr: 'Bagues', en: 'Rings', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1792507449535_qxvqs6.png' },
  { slug: 'bracelet', fr: 'Bracelets', en: 'Bracelets', image: 'https://nouvellerive.b-cdn.net/produits/formatted_1770649235466_1lnhzu.png' },
  { slug: 'boucles-d-oreilles', fr: "Boucles d'oreilles", en: 'Earrings', image: 'https://nouvellerive.b-cdn.net/produits/conserved_1784623194085_srb7yz.png' },
]

// Chineuses mises en avant sur l'accueil (ordre d'affichage) : 1 en grand + 9 vignettes.
const SELECTION_CHINEUSES = [
  'boussah', 'brillante', 'ines-pineau', 'that-s-not-a-ring', 'strass-chronique',
  'age-paris', 'nan-goldies', 'personal-seller', 'vintage-therapy', 'pardon-pardon',
]

async function getChineuses(): Promise<{ selection: HomeChineuse[]; toutes: HomeChineuse[] }> {
  try {
    const all = await getChineusesLiteCached()
    const visibles = all
      .filter(c => c.displayOnWebsite === true && c.imageUrl)
      .map(c => ({
        nom: c.nom || c.uid,
        slug: c.slug || c.uid,
        imageUrl: c.imageUrl!,
        imagePosition: c.imagePosition || '50% 50%',
        accroche: c.accroche || '',
        accrocheEn: c.accrocheEn || '',
        description: c.description || '',
        descriptionEn: c.descriptionEn || '',
        video: c.videos?.[0] || '',
      }))
    const selection = visibles
      .filter(c => SELECTION_CHINEUSES.includes(c.slug))
      .sort((a, b) => SELECTION_CHINEUSES.indexOf(a.slug) - SELECTION_CHINEUSES.indexOf(b.slug))
    // Mosaïque : toutes les chineuses visibles sur le site (ordre alphabétique)
    const toutes = [...visibles].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }))
    return { selection, toutes }
  } catch (err) {
    console.error('[home] getChineuses error:', err)
    return { selection: [], toutes: [] }
  }
}

export default async function HomePage() {
  const [{ selection: chineuses, toutes: mosaique }, favs] = await Promise.all([getChineuses(), getCoupsDeCoeurServer(50).catch(() => [])])
  // Pièces fav : photo = imageUrls[0] (règle site), lien = fiche produit
  // Pas plus de 2 pièces par créatrice, jamais deux d'affilée (ex. sacs Salé collés)
  const favs12 = diversifierPieces(favs.filter(p => p.imageUrls?.[0])).slice(0, 12)
  const toHome = (p: (typeof favs12)[number]): HomeProduit => ({
    id: p.id,
    nom: (p.nom || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, ''),
    marque: p.marque,
    prix: p.prix,
    remiseBlackWeek: p.remiseBlackWeek,
    image: p.imageUrls[0],
    href: '/' + buildProduitSlug(p) + '#titre',
  })

  // 2 blocs « vidéo + 6 favoris ». Vidéo = celle de la chineuse d'une pièce du bloc
  // (trigramme = préfixe SKU, longest-match pour MAKCHA → MAK), via le cache chineuses.
  // Le 2e bloc prend une autre chineuse que le 1er.
  const favBlocs: { produits: HomeProduit[]; video: string }[] = []
  try {
    const lite = await getChineusesLiteCached()
    const tris = lite
      .filter(c => c.trigramme && c.videos?.length)
      .sort((a, b) => b.trigramme.length - a.trigramme.length)
    const dejaPris = new Set<string>()
    for (const bloc of [favs12.slice(0, 6), favs12.slice(6, 12)]) {
      if (bloc.length === 0) continue
      let video = ''
      for (const p of bloc) {
        const prefix = (p.sku || '').match(/^[A-Za-z]+/)?.[0]?.toUpperCase()
        const ch = prefix ? tris.find(c => prefix.startsWith(c.trigramme.toUpperCase())) : undefined
        if (ch && !dejaPris.has(ch.trigramme)) { video = ch.videos[0]; dejaPris.add(ch.trigramme); break }
      }
      favBlocs.push({ produits: bloc.map(toHome), video })
    }
  } catch (err) {
    console.error('[home] favBlocs error:', err)
    if (favs12.length) favBlocs.push({ produits: favs12.slice(0, 6).map(toHome), video: '' })
  }

  return (
    <HomeAccueil
      chineuses={chineuses}
      mosaique={mosaique}
      categories={CATEGORIES}
      favBlocs={favBlocs}
      operationActive={operationActive(OPERATION_EN_COURS)}
    />
  )
}
