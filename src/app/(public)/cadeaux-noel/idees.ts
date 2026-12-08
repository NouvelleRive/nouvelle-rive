// Idées « Nos plus beaux cadeaux » : même filtre pour la photo de la tuile et pour la grille au clic.
import { getTypeSlug } from '@/lib/produitSlug'
import { isMarqueLuxe } from '@/lib/marquesLuxe'

const nom = (p: any) => String(p.nom || '').toLowerCase()
const marque = (p: any) => String(p.marque || '').toLowerCase()
const FOURRURE = /\b(fourrures?|fur|furs|mink|vison|lapin|rabbit|renard|fox|astrakan|chinchilla|zibeline|mouton retourn[ée]|shearling|poney|pony)\b/i
const FOURRURES_EN_PLUS = ['SOI234' /* patchwork long coat */]
const estFourrure = (p: any) => FOURRURES_EN_PLUS.includes(String(p.sku || '').toUpperCase()) || FOURRURE.test(`${p.nom || ''} ${p.material || ''} ${p.matiere || ''} ${p.description || ''}`)
const estPochette = (p: any) => /pochette|clutch/.test(nom(p))

export type IdeeCadeau = { slug: string; fr: string; en: string; href?: string; imageSku?: string; grand?: boolean; filtre: (p: any) => boolean }

// « Une pièce de créateur » : pièces choisies à la main (SKU), affichées en grand au clic
const PIECES_CREATEUR = ['PS294', 'PS264', 'MIS207', 'SOI238', 'PS268', 'PS289', 'CAM256', 'CAM243', 'CAM249', 'BOU270', 'NR762', 'PS319', 'MIS211', 'PRI270', 'PS316', 'PS313', 'PS309', 'PS307', 'PS306', 'PS302', 'PS300', 'PS297', 'PS296', 'PS298', 'PS292', 'PS288', 'PS267']

export const IDEES: IdeeCadeau[] = [
  { slug: 'foulard-hermes', fr: 'Un foulard Hermès', en: 'An Hermès scarf', href: '/foulard/hermes#titre', imageSku: 'DTGG8dkvQYFNc2soQgIj' /* carré Égypte */, filtre: p => getTypeSlug(p.categorie) === 'foulard' && marque(p).includes('herm') },
  { slug: 'trench-burberry', fr: 'Un trench Burberry', en: 'A Burberry trench', filtre: p => nom(p).includes('trench') && marque(p).includes('burberry') },
  { slug: 'pochette-luxe', fr: 'Une pochette de luxe', en: 'A luxury clutch', filtre: p => estPochette(p) && isMarqueLuxe(p.marque) },
  { slug: 'sac-luxe', fr: 'Un sac de luxe', en: 'A luxury bag', imageSku: 'PS242' /* Dior Book Tote rose */, filtre: p => getTypeSlug(p.categorie) === 'sac' && isMarqueLuxe(p.marque) && !estPochette(p) },
  { slug: 'fourrure', fr: 'Une fourrure', en: 'A fur', imageSku: 'SOI248' /* manteau vison blanc */, filtre: estFourrure },
  { slug: 'piece-createur', fr: 'Une pièce de créateur', en: 'A designer piece', imageSku: 'BOU270' /* pantalon Kenzo */, grand: true, filtre: p => PIECES_CREATEUR.includes(String(p.sku || '').toUpperCase()) },
  // Toutes les pièces MAKI (SKU MAK…, y compris MAKCHA / MAKDIO…)
  { slug: 'lunettes-designer', fr: 'Des lunettes de designer', en: 'Designer sunglasses', filtre: p => /^MAK/i.test(String(p.sku || '')) },
]

export const enVente = (p: any) =>
  !p.vendu && (p.quantite ?? 1) > 0 && p.statut !== 'supprime' && p.statut !== 'retour' && !p.statutRecuperation && p.hidden !== true && p.imageUrls?.[0]
