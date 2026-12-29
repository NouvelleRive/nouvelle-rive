// lib/demandesClients.ts
// Module « Demandes clientes » : une cliente cherche une pièce précise (ex. pantalon Cavalli, taille M,
// noir, < 300 €). On enregistre sa demande (collection `demandesClients`) et, quand une pièce
// correspondante arrive en stock, on lui envoie un mail (avec lien « je ne recherche plus »).
// Le matching tourne sur le blob produits (0 lecture Firestore). Mail : lib/emails/demandeCliente.ts

import { getTaillesPourCategorie, detectTypeTaille } from '@/lib/tailles'

// `categorie` = libellé de catégorie produit → tailles proposées via lib/tailles (comme la création produit).
export type GroupeDemande = 'PAP' | 'Bijoux' | 'Accessoires'
export const GROUPES_DEMANDE: GroupeDemande[] = ['PAP', 'Bijoux', 'Accessoires']

export const TYPES_DEMANDE: { slug: string; groupe: GroupeDemande; label: string; labelEn: string; categorie: string; motsCles: string[] }[] = [
  { slug: 'haut', groupe: 'PAP', label: 'Haut', labelEn: 'top', categorie: 'Haut', motsCles: ['haut', 'top', 'blouse', 't-shirt', 'debardeur', 'corset', 'bustier'] },
  { slug: 'chemise', groupe: 'PAP', label: 'Chemise', labelEn: 'shirt', categorie: 'Chemise', motsCles: ['chemise'] },
  { slug: 'pull-gilet', groupe: 'PAP', label: 'Pull / Gilet', labelEn: 'sweater / cardigan', categorie: 'Pull / Gilet', motsCles: ['pull', 'gilet', 'cardigan', 'sweat'] },
  { slug: 'veste-manteau', groupe: 'PAP', label: 'Veste / Manteau', labelEn: 'jacket / coat', categorie: 'Veste / Manteau', motsCles: ['veste', 'manteau', 'blazer', 'blouson', 'trench', 'perfecto'] },
  { slug: 'robe', groupe: 'PAP', label: 'Robe', labelEn: 'dress', categorie: 'Robe', motsCles: ['robe'] },
  { slug: 'pantalon', groupe: 'PAP', label: 'Pantalon', labelEn: 'trousers', categorie: 'Pantalon', motsCles: ['pantalon', 'jean'] },
  { slug: 'jupe-short', groupe: 'PAP', label: 'Jupe / Short', labelEn: 'skirt / shorts', categorie: 'Jupe / Short', motsCles: ['jupe', 'short'] },
  { slug: 'ensemble', groupe: 'PAP', label: 'Ensemble', labelEn: 'set', categorie: 'Ensemble', motsCles: ['ensemble'] },
  { slug: 'combinaison', groupe: 'PAP', label: 'Combinaison', labelEn: 'jumpsuit', categorie: 'Combinaison', motsCles: ['combinaison'] },
  { slug: 'sac', groupe: 'Accessoires', label: 'Sac', labelEn: 'bag', categorie: 'Sac', motsCles: ['sac', 'pochette', 'cabas'] },
  { slug: 'chaussures', groupe: 'Accessoires', label: 'Chaussures', labelEn: 'shoes', categorie: 'Chaussures', motsCles: ['chaussure', 'botte', 'bottine', 'escarpin', 'sandale', 'basket', 'mocassin'] },
  { slug: 'ceinture', groupe: 'Accessoires', label: 'Ceinture', labelEn: 'belt', categorie: 'Ceinture', motsCles: ['ceinture'] },
  { slug: 'chapeau', groupe: 'Accessoires', label: 'Chapeau / Casquette', labelEn: 'hat / cap', categorie: 'Chapeau', motsCles: ['chapeau', 'casquette'] },
  { slug: 'lunettes', groupe: 'Accessoires', label: 'Lunettes', labelEn: 'sunglasses', categorie: 'Lunettes', motsCles: ['lunettes'] },
  { slug: 'echarpe-foulard', groupe: 'Accessoires', label: 'Écharpe / Foulard', labelEn: 'scarf', categorie: 'Accessoires', motsCles: ['echarpe', 'foulard', 'carre'] },
  { slug: 'bague', groupe: 'Bijoux', label: 'Bague', labelEn: 'ring', categorie: 'Bague', motsCles: ['bague'] },
  { slug: 'collier', groupe: 'Bijoux', label: 'Collier', labelEn: 'necklace', categorie: 'Collier', motsCles: ['collier'] },
  { slug: 'bracelet', groupe: 'Bijoux', label: 'Bracelet', labelEn: 'bracelet', categorie: 'Bracelet', motsCles: ['bracelet'] },
  { slug: 'boucles', groupe: 'Bijoux', label: 'Boucles d’oreilles', labelEn: 'earrings', categorie: "Boucles d'oreilles", motsCles: ['boucles', 'earcuff'] },
  { slug: 'broche', groupe: 'Bijoux', label: 'Broche', labelEn: 'brooch', categorie: 'Broche', motsCles: ['broche'] },
]

// Tailles proposées pour un type (vide = taille unique / pas de taille → pas de sélecteur)
export function taillesPourType(slug: string): string[] {
  const t = TYPES_DEMANDE.find(x => x.slug === slug)
  if (!t) return []
  return getTaillesPourCategorie(t.categorie).filter(x => x !== 'Taille unique')
}

// Taille obligatoire uniquement pour les vêtements
export function estVetement(slug: string): boolean {
  const t = TYPES_DEMANDE.find(x => x.slug === slug)
  return !!t && detectTypeTaille(t.categorie) === 'adulte' && t.slug !== 'ceinture'
}

export type DemandeCliente = {
  id: string
  email: string
  telephone?: string
  prenom?: string
  type: string            // slug de TYPES_DEMANDE
  tailles: string[]       // obligatoire si vêtement
  marque?: string
  couleur?: string
  budgetMax?: number | null
  lang?: 'fr' | 'en'      // langue de la cliente → langue du mail
  notes?: string
  statut: 'active' | 'stop'
  token: string           // pour le lien « je ne recherche plus »
  envoyes: string[]       // ids produits déjà envoyés (jamais 2 fois la même pièce)
  creePar?: string
  source?: 'boutique' | 'site'
  createdAt?: any
}

const norm = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

function categorieLabel(c: unknown): string {
  if (typeof c === 'string') return c
  if (c && typeof c === 'object' && 'label' in (c as any)) return String((c as any).label || '')
  return ''
}

// Pièce réellement en vente (même filtre que /api/produits/all)
export function produitEnVente(d: any): boolean {
  return !d.vendu && (d.quantite ?? 1) > 0 && !['supprime', 'retour', 'vendu', 'outOfStock'].includes(d.statut) && !d.statutRecuperation
}

export function produitCorrespond(demande: Pick<DemandeCliente, 'type' | 'tailles' | 'marque' | 'couleur' | 'budgetMax'>, d: any): boolean {
  if (!produitEnVente(d)) return false
  const type = TYPES_DEMANDE.find(t => t.slug === demande.type)
  if (!type) return false
  const cat = norm(categorieLabel(d.categorie)) + ' ' + norm(d.nom)
  if (!type.motsCles.some(m => cat.includes(m))) return false
  if (demande.marque && !norm(d.marque).includes(norm(demande.marque))) return false
  if (demande.couleur) {
    const c = norm(d.color) + ' ' + norm(d.nom)
    if (!c.includes(norm(demande.couleur))) return false
  }
  if (demande.tailles?.length) {
    const t = norm(d.taille).toUpperCase()
    if (!demande.tailles.some(x => t.split(/[\s/,-]+/).includes(x.toUpperCase()))) return false
  }
  if (demande.budgetMax && Number(d.prix) > demande.budgetMax) return false
  return true
}

