// Page « Cadeaux de Noël » : 3 sélections automatiques (pièces en vente, cache produits = 0 lecture Firestore par visite).
import type { Metadata } from 'next'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { getTypeSlug, buildProduitSlug } from '@/lib/produitSlug'
import { isMarqueLuxe } from '@/lib/marquesLuxe'
import CadeauxNoelClient, { type PieceCadeau } from './CadeauxNoelClient'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'CADEAUX DE NOËL — Bijoux, sacs, foulards vintage et upcyclés',
  description: 'Des cadeaux uniques chinés ou upcyclés à Paris : bijoux, sacs, foulards, lunettes. Trésors à moins de 50 € et pièces d’exception. NOUVELLE RIVE, 8 rue des Ecouffes.',
  alternates: { canonical: 'https://www.nouvellerive.eu/cadeaux-noel' },
}

// Catégories « idée cadeau »
const CADEAUX = new Set(['collier', 'bague', 'bracelet', 'boucles-d-oreilles', 'broche', 'broches', 'charms', 'earcuff', 'piercing',
  'foulard', 'echarpe', 'sac', 'portefeuille', 'lunettes', 'ceinture', 'chapeau', 'gants', 'porte-briquet', 'accessoires', 'vase', 'bijou-de-cravates-et-foulards'])

export default async function CadeauxNoelPage() {
  let pieces: (PieceCadeau & { luxe: boolean })[] = []
  try {
    const all = await getAllProduitsCached()
    pieces = all
      .filter(({ raw: p }) =>
        !p.vendu && (p.quantite ?? 1) > 0 && p.statut !== 'supprime' && p.statut !== 'retour' && !p.statutRecuperation &&
        p.hidden !== true && p.recu !== false && Number(p.prix) > 0 && p.imageUrls?.[0] && CADEAUX.has(getTypeSlug(p.categorie)))
      .map(({ id, raw: p }) => ({
        id,
        nom: String(p.nom || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, ''),
        marque: p.marque || '',
        prix: Number(p.prix),
        remiseBlackWeek: Number(p.remiseBlackWeek) || 0,
        image: p.imageUrls[0],
        href: '/' + buildProduitSlug({ id, ...p }) + '#titre',
        likes: Number(p.likesCount) || 0,
        luxe: isMarqueLuxe(p.marque),
      }))
      .sort((a, b) => b.likes - a.likes)
  } catch (err) {
    console.error('[cadeaux-noel] erreur:', err)
  }
  const special = pieces.filter(p => !p.luxe && p.prix >= 50 && p.prix <= 300).slice(0, 12)
  const moins50 = pieces.filter(p => p.prix < 50).slice(0, 12)
  const beaux = pieces.filter(p => p.luxe || p.prix > 300).slice(0, 12)
  return <CadeauxNoelClient special={special} moins50={moins50} beaux={beaux} />
}
