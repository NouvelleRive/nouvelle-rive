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
  motsCles?: string[]     // TOUS doivent apparaître dans la fiche (nom, description, matière…)
  marques?: string[]      // choisies dans les marques existantes (blob produits)
  couleurs?: string[]     // champs produit (mêmes listes que la création produit) :
  matieres?: string[]     //   au moins une valeur par champ rempli doit correspondre
  modeles?: string[]
  motifs?: string[]
  manches?: string[]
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
// Longueur de manches : mêmes valeurs que le champ sleeveLength de la fiche produit
export const MANCHES_OPTIONS = ['Sans manches', 'Manches courtes', 'Manches longues']

export function produitEnVente(d: any): boolean {
  return !d.vendu && (d.quantite ?? 1) > 0 && !['supprime', 'retour', 'vendu', 'outOfStock'].includes(d.statut) && !d.statutRecuperation
}

// Texte de la fiche produit pour les mots-clés (accents/pluriels neutralisés : « manches » = « manche »)
const sansPluriel = (s: string) => s.replace(/([a-z])[sx]\b/g, '$1')
function texteFiche(d: any): string {
  return sansPluriel([d.nom, d.description, d.material, d.motif, d.modele, d.sleeveLength, d.collarType, d.garmentLength, d.closureType, d.shoeType, d.color]
    .map(norm).join(' '))
}

// Un champ produit (« Noir, Blanc ») contient-il au moins une des valeurs demandées ?
// Repli sur le texte de la fiche pour les pièces anciennes sans le champ rempli.
function champCorrespond(valeurs: string[] | undefined, champ: unknown, fiche: string): boolean {
  if (!valeurs?.length) return true
  const c = norm(champ)
  return valeurs.some(v => { const n = norm(v); return c.includes(n) || fiche.includes(sansPluriel(n)) })
}

export function produitCorrespond(demande: Pick<DemandeCliente, 'type' | 'tailles' | 'marque' | 'couleur' | 'budgetMax' | 'motsCles' | 'marques' | 'couleurs' | 'matieres' | 'modeles' | 'motifs' | 'manches'>, d: any): boolean {
  if (!produitEnVente(d)) return false
  const type = TYPES_DEMANDE.find(t => t.slug === demande.type)
  if (!type) return false
  const cat = norm(categorieLabel(d.categorie)) + ' ' + norm(d.nom)
  if (!type.motsCles.some(m => cat.includes(m))) return false
  if (demande.marques?.length) {
    if (!demande.marques.some(m => norm(m) === norm(d.marque))) return false
  } else if (demande.marque && !norm(d.marque).includes(norm(demande.marque))) return false
  if (demande.couleur) {
    const c = norm(d.color) + ' ' + norm(d.nom)
    if (!c.includes(norm(demande.couleur))) return false
  }
  if (demande.tailles?.length) {
    const t = norm(d.taille).toUpperCase()
    if (!demande.tailles.some(x => t.split(/[\s/,-]+/).includes(x.toUpperCase()))) return false
  }
  if (demande.budgetMax && Number(d.prix) > demande.budgetMax) return false
  const texte = texteFiche(d)
  if (demande.motsCles?.length && !demande.motsCles.every(m => texte.includes(sansPluriel(norm(m))))) return false
  if (!champCorrespond(demande.couleurs, d.color, texte)) return false
  if (!champCorrespond(demande.matieres, d.material, texte)) return false
  if (!champCorrespond(demande.modeles, d.modele, texte)) return false
  if (!champCorrespond(demande.motifs, d.motif, texte)) return false
  if (!champCorrespond(demande.manches, d.sleeveLength, texte)) return false
  return true
}


// « pantalon Cavalli noir » (FR) / « black Cavalli trousers » (EN)
export function demandeLibelle(d: Pick<DemandeCliente, 'type' | 'marque' | 'couleur' | 'lang' | 'marques' | 'couleurs' | 'matieres' | 'modeles' | 'motifs' | 'motsCles' | 'manches'>): string {
  const t = TYPES_DEMANDE.find(x => x.slug === d.type)
  const type = d.lang === 'en' ? (t?.labelEn || 'piece') : (t?.label.toLowerCase() || 'pièce')
  const couleur = d.couleurs?.length ? d.couleurs.join(' / ').toLowerCase() : d.couleur
  const marque = d.marques?.length ? d.marques.join(' / ') : d.marque
  const details = [...(d.modeles || []), ...(d.manches || []), ...(d.matieres || []), ...(d.motifs || []), ...(d.motsCles || [])].map(x => x.toLowerCase())
  return (d.lang === 'en' ? [couleur, marque, type, ...details] : [type, marque, ...details, couleur]).filter(Boolean).join(' ')
}

// ─── Téléphone / WhatsApp ────────────────────────────────────────────────────
export const INDICATIFS = ['+33', '+32', '+41', '+352', '+44', '+39', '+34', '+49', '+1', '+971']

// Numéro international « +33612345678 » (indicatif + numéro sans le 0 initial)
export function normaliserTelephone(indicatif: string, numero: string): string {
  const brut = String(numero || '').trim()
  if (!brut) return ''
  if (brut.startsWith('+') || brut.startsWith('00')) return '+' + brut.replace(/^00/, '').replace(/\D/g, '')
  return (indicatif || '+33') + brut.replace(/\D/g, '').replace(/^0+/, '')
}

// Lien wa.me avec le message déjà écrit (la vendeuse n'a plus qu'à appuyer sur Envoyer)
export function lienWhatsApp(demande: Pick<DemandeCliente, 'telephone' | 'prenom' | 'type' | 'marque' | 'couleur' | 'lang' | 'tailles'>, urls: string[]): string {
  const tel = String(demande.telephone || '').replace(/\D/g, '')
  const en = demande.lang === 'en'
  const plusieurs = urls.length > 1
  const taille = demande.tailles?.length ? (en ? ', and in your size!' : ', et pile ta taille !') : '.'
  const texte = en
    ? `Hello ${demande.prenom || ''}! Remember us? Your favourite blue vintage shop 💙\nYou asked us to hunt down this gem for you: ${demandeLibelle(demande)}.\nWell, your wish is our command.\n${plusieurs ? 'Here are the treasures that just came in' : 'Here is the treasure that just came in'}${taille}\n\n${urls.join('\n')}\n\nYou can order online right away, or come and see us in the shop, 8 rue des Écouffes, Paris 💙\nCareful: these are one-of-a-kind pieces, so better not wait!`
    : `Coucou ${demande.prenom || ''} ! Tu te souviens de nous ? Ton vintage shop bleu préféré 💙\nTu nous avais dit de chercher cette pépite pour toi : ${demandeLibelle(demande)}.\nEh bien madame / monsieur est servi/e.\n${plusieurs ? 'Voici les trésors qui viennent d’entrer' : 'Voici le trésor qui vient d’entrer'}${taille}\n\n${urls.join('\n')}\n\nTu peux commander en ligne directement, ou bien venir nous voir en boutique, 8 rue des Écouffes 💙\nAttention, comme tu le sais ce sont des pièces uniques, il vaut mieux ne pas traîner !`
  return `https://wa.me/${tel}?text=${encodeURIComponent(texte)}`
}

// « fourrure, sans manches » → ['fourrure', 'sans manches']
export function parseMotsCles(v: unknown): string[] {
  return String(v ?? '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 10)
}

// Champs demande communs création / modification (API)
export function champsDemande(b: any) {
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(String).map(x => x.trim()).filter(Boolean).slice(0, 20) : [])
  const budget = Number(b.budgetMax)
  return {
    prenom: String(b.prenom || '').trim(),
    tailles: liste(b.tailles),
    marque: '',
    marques: liste(b.marques),
    couleurs: liste(b.couleurs),
    matieres: liste(b.matieres),
    modeles: liste(b.modeles),
    motifs: liste(b.motifs),
    manches: liste(b.manches),
    motsCles: parseMotsCles(b.motsCles),
    budgetMax: budget > 0 ? budget : null,
    notes: String(b.notes || '').trim(),
    lang: (b.lang === 'en' ? 'en' : 'fr') as 'fr' | 'en',
  }
}

// Marques existantes dans nos produits (dédoublonnées sans accents/casse, orthographe la plus fréquente)
export function marquesExistantes(produits: { raw: any }[]): string[] {
  const parNorm = new Map<string, Map<string, number>>()
  for (const { raw } of produits) {
    const m = String(raw?.marque || '').trim()
    if (!m) continue
    const k = norm(m)
    const v = parNorm.get(k) || new Map<string, number>()
    v.set(m, (v.get(m) || 0) + 1)
    parNorm.set(k, v)
  }
  return [...parNorm.values()]
    .map(v => [...v.entries()].sort((a, b) => b[1] - a[1])[0][0])
    .sort((a, b) => a.localeCompare(b, 'fr'))
}
