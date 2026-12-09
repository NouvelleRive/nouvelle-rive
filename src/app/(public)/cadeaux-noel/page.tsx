// Page « Cadeaux de Noël » : 3 sélections automatiques (pièces en vente, cache produits = 0 lecture Firestore par visite).
import type { Metadata } from 'next'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { getTypeSlug, buildProduitSlug } from '@/lib/produitSlug'
import { isMarqueLuxe } from '@/lib/marquesLuxe'
import { getChineusesLiteCached } from '@/lib/getChineusesLiteCached'
import { IDEES, enVente } from './idees'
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

// Special present : pièces choisies à la main (SKU ou id), affichées en premier, quelle que soit leur catégorie
const SPECIAL_CHOISIES = ['IP160', 'IP175', 'IP133', 'STRC67' /* Scrunchie marron */, 'MAS19',
  'OKDgNiKTqkMgXfRGprqi' /* Louie BO Tête d'Orange */, 'TDO65' /* Nelly */, 'BrWMJ4mrJVl0faCk4BHm' /* Luna */, 'MACH32' /* maillot lacé */,
  'MIS207', 'SOI238', 'MIS211' /* Roberto Cavalli pantalon, robe, chemise tigre */, 'NAN597' /* Neck bow top SM */, 'NAN610' /* Cape shearling SM */, 'NAN611' /* Fausse fourrure crop pois SM */, 'MACH53', 'MACH60' /* vestes rework */, 'AGE260' /* blazer Jane gris */, 'KIS12' /* corset rose Kissa */]

// Trésors < 50 € : pièces retirées à la main (marque + nom)
const EXCLUS_MOINS50 = [/nike.*short|short.*nike/i, /pull.*daisy|daisy.*pull/i, /nike.*polo|polo.*nike/i, /lululemon/i, /bandana.*made in italy|made in italy.*bandana/i]

export default async function CadeauxNoelPage() {
  let tous: (PieceCadeau & { luxe: boolean; sku: string; categorie: string })[] = []
  let tuiles: TuileCadeau[] = []
  try {
    const all = await getAllProduitsCached()
    // « Nos plus beaux cadeaux » : 5 tuiles, photo = une vraie pièce en vente qui correspond, clic = grille des pièces
    tuiles = IDEES.map(i => ({ fr: i.fr, en: i.en, href: i.href || `/cadeaux-noel/${i.slug}#titre`, image: ((i.imageSku && all.find(({ id, raw }) => (raw.sku === i.imageSku || id === i.imageSku) && enVente(raw))) || all.find(({ raw }) => enVente(raw) && i.filtre(raw)))?.raw.imageUrls?.[0] || '' }))
    tous = all
      .filter(({ raw: p }) =>
        !p.vendu && (p.quantite ?? 1) > 0 && p.statut !== 'supprime' && p.statut !== 'retour' && !p.statutRecuperation &&
        p.hidden !== true && p.recu !== false && Number(p.prix) > 0 && p.imageUrls?.[0])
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
        categorie: getTypeSlug(p.categorie),
      }))
      .sort((a, b) => b.likes - a.likes)
  } catch (err) {
    console.error('[cadeaux-noel] erreur:', err)
  }
  const pieces = tous.filter(p => CADEAUX.has(p.categorie))
  const choisies = SPECIAL_CHOISIES.map(c => tous.find(p => p.sku === c || p.id === c)).filter((p): p is (typeof tous)[number] => !!p)
  // Uniquement les pièces choisies, 3 blocs de 6 ; les suivantes de la liste servent de réserve si des pièces se vendent
  // Mélangées (nouvel ordre à chaque régénération de la page)
  const special = choisies.slice(0, 18).map(p => ({ p, r: Math.random() })).sort((a, b) => a.r - b.r).map(x => x.p)
  const pepites = pieces.filter(p => p.prix < 20 && p.categorie === 'porte-briquet')
  // Trésors < 50 € : toutes les bagues That's not a ring (TNAR) d'abord, puis le reste (sans les briquets)
  const tnar = pieces.filter(p => /^TNAR\d/i.test(p.sku) && p.prix < 50)
  // + les pièces < 50 € les plus likées, vêtements compris (pas que les accessoires), puis tout mélangé
  const moins50 = [...tnar, ...tous.filter(p => p.prix < 50 && !tnar.includes(p) && p.categorie !== 'porte-briquet' && !EXCLUS_MOINS50.some(r => r.test(`${p.marque} ${p.nom}`))).slice(0, 24)]

  // Mélangés, en alternance : un bijou, une autre pièce (vêtement, accessoire), un bijou…
  const melange = <T,>(l: T[]) => l.map(p => ({ p, r: Math.random() })).sort((a, b) => a.r - b.r).map(x => x.p)
  const BIJOUX = new Set(['collier', 'bague', 'bracelet', 'boucles-d-oreilles', 'broche', 'broches', 'charms', 'earcuff', 'piercing'])
  const bijoux50 = melange(moins50.filter(p => BIJOUX.has(p.categorie)))
  const autres50 = melange(tous.filter(p => p.prix < 50 && !BIJOUX.has(p.categorie) && p.categorie !== 'porte-briquet' && !EXCLUS_MOINS50.some(r => r.test(`${p.marque} ${p.nom}`))).slice(0, bijoux50.length))
  const moins50Alterne = Array.from({ length: Math.max(bijoux50.length, autres50.length) }, (_, i) => [bijoux50[i], autres50[i]]).flat().filter((p): p is (typeof moins50)[number] => !!p)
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
  return <CadeauxNoelClient tuiles={tuiles} specialBlocs={specialBlocs} moins50={moins50Alterne} pepites={pepites} />
}
