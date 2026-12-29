// lib/demandesClients.ts
// Module « Demandes clientes » : une cliente cherche une pièce précise (ex. pantalon Cavalli, taille M,
// noir, < 300 €). On enregistre sa demande (collection `demandesClients`) et, quand une pièce
// correspondante arrive en stock, on lui envoie un mail (avec lien « je ne recherche plus »).
// Le matching tourne sur le blob produits (0 lecture Firestore). Mail : lib/emails/demandeCliente.ts

export const TYPES_DEMANDE: { slug: string; label: string; vetement: boolean; motsCles: string[] }[] = [
  { slug: 'haut', label: 'Haut', vetement: true, motsCles: ['haut', 'top', 'chemise', 'blouse', 't-shirt', 'debardeur'] },
  { slug: 'pull-gilet', label: 'Pull / Gilet', vetement: true, motsCles: ['pull', 'gilet', 'cardigan', 'sweat'] },
  { slug: 'veste-manteau', label: 'Veste / Manteau', vetement: true, motsCles: ['veste', 'manteau', 'blazer', 'blouson', 'trench', 'perfecto'] },
  { slug: 'robe', label: 'Robe', vetement: true, motsCles: ['robe'] },
  { slug: 'pantalon', label: 'Pantalon', vetement: true, motsCles: ['pantalon', 'jean'] },
  { slug: 'jupe-short', label: 'Jupe / Short', vetement: true, motsCles: ['jupe', 'short'] },
  { slug: 'ensemble', label: 'Ensemble / Combinaison', vetement: true, motsCles: ['ensemble', 'combinaison'] },
  { slug: 'sac', label: 'Sac', vetement: false, motsCles: ['sac', 'pochette', 'cabas'] },
  { slug: 'chaussures', label: 'Chaussures', vetement: false, motsCles: ['chaussure', 'botte', 'bottine', 'escarpin', 'sandale', 'basket', 'mocassin'] },
  { slug: 'bijou', label: 'Bijou', vetement: false, motsCles: ['bague', 'collier', 'bracelet', 'boucles', 'broche', 'earcuff', 'piercing', 'charms'] },
  { slug: 'accessoire', label: 'Accessoire', vetement: false, motsCles: ['ceinture', 'chapeau', 'casquette', 'echarpe', 'foulard', 'gants', 'lunettes', 'portefeuille'] },
]

export const TAILLES_DEMANDE = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL']
export const POINTURES_DEMANDE = ['35', '36', '37', '38', '39', '40', '41', '42']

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

