// Page « Cadeaux de Noël » : 3 sélections automatiques (pièces en vente, cache produits = 0 lecture Firestore par visite).
import type { Metadata } from 'next'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { getTypeSlug, buildProduitSlug } from '@/lib/produitSlug'
import { isMarqueLuxe } from '@/lib/marquesLuxe'
import { getChineusesLiteCached } from '@/lib/getChineusesLiteCached'
import CadeauxNoelClient, { type PieceCadeau, type TuileCadeau } from './CadeauxNoelClient'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'CHRISTMAS GIFTS — Cadeaux de Noël vintage et upcyclés : bijoux, sacs, foulards',
  description: 'Des cadeaux uniques chinés ou upcyclés à Paris : bijoux, sacs, foulards, lunettes. Trésors à moins de 50 € et pièces d’exception. NOUVELLE RIVE, 8 rue des Ecouffes.',
  alternates: { canonical: 'https://www.nouvellerive.eu/cadeaux-noel' },
}

// Catégories « idée cadeau »
const CADEAUX = new Set(['collier', 'bague', 'bracelet', 'boucles-d-oreilles', 'broche', 'broches', 'charms', 'earcuff', 'piercing',
  'foulard', 'echarpe', 'sac', 'portefeuille', 'lunettes', 'ceinture', 'chapeau', 'gants', 'porte-briquet', 'accessoires', 'vase', 'bijou-de-cravates-et-foulards'])

// Special present : pièces choisies à la main (SKU), affichées en premier
const SPECIAL_CHOISIES = ['IP160', 'IP175', 'IP133', 'STRC57', 'MAS19']

export default async function CadeauxNoelPage() {
  let pieces: (PieceCadeau & { luxe: boolean; sku: string; categorie: string })[] = []
  let tuiles: TuileCadeau[] = []
  try {
    const all = await getAllProduitsCached()
    // « Nos plus beaux cadeaux » : 5 tuiles, photo = une vraie pièce en vente qui correspond
    const enVente = all.filter(({ raw: p }) => !p.vendu && (p.quantite ?? 1) > 0 && p.statut !== 'supprime' && p.statut !== 'retour' && !p.statutRecuperation && p.hidden !== true && p.imageUrls?.[0])
    const nom = (p: any) => String(p.nom || '').toLowerCase()
    const marque = (p: any) => String(p.marque || '').toLowerCase()
    const premiere = (f: (p: any) => boolean) => enVente.find(({ raw }) => f(raw))?.raw.imageUrls?.[0] || ''
    tuiles = [
      { fr: 'Un foulard Hermès', en: 'An Hermès scarf', href: '/foulard/hermes#titre', image: premiere(p => getTypeSlug(p.categorie) === 'foulard' && marque(p).includes('herm')) },
      { fr: 'Un trench Burberry', en: 'A Burberry trench', href: '/les-iconiques/trench-burberry', image: premiere(p => nom(p).includes('trench') && marque(p).includes('burberry')) },
      { fr: 'Une pochette de luxe', en: 'A luxury clutch', href: '/luxe#titre', image: premiere(p => nom(p).includes('pochette') && isMarqueLuxe(p.marque)) },
      { fr: 'Un sac de luxe', en: 'A luxury bag', href: '/sac#titre', image: premiere(p => getTypeSlug(p.categorie) === 'sac' && isMarqueLuxe(p.marque) && !nom(p).includes('pochette')) },
      { fr: 'Des lunettes Chanel', en: 'Chanel sunglasses', href: '/lunettes/chanel#titre', image: premiere(p => getTypeSlug(p.categorie) === 'lunettes' && marque(p).includes('chanel')) },
    ]
    pieces = all
      .filter(({ raw: p }) =>
        !p.vendu && (p.quantite ?? 1) > 0 && p.statut !== 'supprime' && p.statut !== 'retour' && !p.statutRecuperation &&
        p.hidden !== true && p.recu !== false && Number(p.prix) > 0 && p.imageUrls?.[0] && CADEAUX.has(getTypeSlug(p.categorie)))
      .map(({ id, raw: p }) => ({
        id,
        nom: String(p.nom || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, '').replace(/^[A-Z]+\d+_[A-Z]+\d+\s*[-–]?\s*/i, ''),
        marque: p.marque || '',
        prix: Number(p.prix),
        remiseBlackWeek: Number(p.remiseBlackWeek) || 0,
        image: p.imageUrls[0],
        href: '/' + buildProduitSlug({ id, ...p }) + '#titre',
        likes: Number(p.likesCount) || 0,
        luxe: isMarqueLuxe(p.marque),
        sku: String(p.sku || ''),
        categorie: String(p.categorie || ''),
      }))
      .sort((a, b) => b.likes - a.likes)
  } catch (err) {
    console.error('[cadeaux-noel] erreur:', err)
  }
  // Special present : pièces choisies en tête, puis complété auto (50–300 €, pas plus de 3 pièces par chineuse)
  const choisies = SPECIAL_CHOISIES.map(sku => pieces.find(p => p.sku === sku)).filter((p): p is (typeof pieces)[number] => !!p)
  const parChineuse = new Map<string, number>()
  const trig = (sku: string) => sku.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || ''
  choisies.forEach(p => parChineuse.set(trig(p.sku), (parChineuse.get(trig(p.sku)) || 0) + 1))
  const auto = pieces.filter(p => {
    if (p.luxe || p.prix < 50 || p.prix > 300 || choisies.includes(p)) return false
    const n = parChineuse.get(trig(p.sku)) || 0
    if (n >= 3) return false
    parChineuse.set(trig(p.sku), n + 1)
    return true
  })
  const special = [...choisies, ...auto].slice(0, 18)
  const pepites = pieces.filter(p => p.prix < 20 && getTypeSlug(p.categorie) === 'porte-briquet')
  const moins50 = pieces.filter(p => p.prix < 50 && !pepites.includes(p)).slice(0, 12)
  // « Special present » : comme les pièces fav de l'accueil, 2 blocs « vidéo + 6 pièces »,
  // vidéo = celle de la chineuse d'une pièce du bloc (trigramme SKU, longest-match), 2 chineuses différentes.
  const specialBlocs: { produits: PieceCadeau[]; video: string }[] = []
  try {
    const tris = (await getChineusesLiteCached())
      .filter(c => c.trigramme && c.videos?.length)
      .sort((a, b) => b.trigramme.length - a.trigramme.length)
    const dejaPris = new Set<string>()
    for (const bloc of [special.slice(0, 6), special.slice(6, 12), special.slice(12, 18)]) {
      if (bloc.length === 0) continue
      let video = ''
      for (const p of bloc) {
        const prefix = p.sku.match(/^[A-Za-z]+/)?.[0]?.toUpperCase()
        const ch = prefix ? tris.find(c => prefix.startsWith(c.trigramme.toUpperCase())) : undefined
        if (ch && !dejaPris.has(ch.trigramme)) { video = ch.videos[0]; dejaPris.add(ch.trigramme); break }
      }
      specialBlocs.push({ produits: bloc, video })
    }
  } catch (err) {
    console.error('[cadeaux-noel] vidéos:', err)
    if (special.length) specialBlocs.push({ produits: special.slice(0, 6), video: '' })
  }
  return <CadeauxNoelClient tuiles={tuiles} specialBlocs={specialBlocs} moins50={moins50} pepites={pepites} />
}
