// lib/demandesClientsNotif.ts
// Envoi auto des mails « demande cliente » à la fin d'un restock (étape cache, quand les pièces
// sont reçues, photographiées et live sur le site). Appelé par /api/cache/refresh-produits.
// Règles :
//  - 1 seul mail par cliente, avec TOUTES les pièces qui correspondent (jamais 1 mail par pièce)
//  - au plus 1 mail tous les 3 jours par demande ; les pièces arrivées entre-temps partent au mail suivant
//  - une pièce n'est jamais envoyée 2 fois (champ `envoyes`)
//  - seules les pièces entrées APRÈS la création de la demande déclenchent un mail
// Coût : 1 requête sur les demandes actives (limit 500) par restock + blob produits (0 read).
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebaseAdmin'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { produitCorrespond, type DemandeCliente } from '@/lib/demandesClients'
import { sendMailDemande } from '@/lib/emails/demandeCliente'

type Item = { id: string; raw: any }

const DELAI_MS = 3 * 24 * 60 * 60 * 1000

// Timestamp Firestore (objet admin) ou sérialisé dans le blob JSON → millisecondes
function ms(t: any): number {
  if (!t) return 0
  if (typeof t.toMillis === 'function') return t.toMillis()
  const sec = t.seconds ?? t._seconds
  return typeof sec === 'number' ? sec * 1000 : 0
}

export async function notifierDemandesClients(pieces: Item[]): Promise<number> {
  // Stock = blob + pièces fraîches du restock (au cas où le cache mémoire n'a pas encore le patch)
  const byId = new Map((await getAllProduitsCached()).map(it => [it.id, it]))
  for (const p of pieces) byId.set(p.id, p)
  const freshIds = new Set(pieces.map(p => p.id))
  const stock = [...byId.values()].filter(p => p.raw?.recu === true)

  const snap = await adminDb.collection('demandesClients').where('statut', '==', 'active').limit(500).get()
  const now = Date.now()
  let envoyes = 0
  for (const doc of snap.docs) {
    const demande = { ...(doc.data() as any), id: doc.id } as DemandeCliente & { dernierEnvoiAt?: any }
    if (!demande.email) continue // demande sans email (téléphone seul) → WhatsApp uniquement
    if (now - ms(demande.dernierEnvoiAt) < DELAI_MS) continue
    const creee = ms(demande.createdAt)
    const deja = new Set(demande.envoyes || [])
    const matches = stock.filter(p =>
      !deja.has(p.id) &&
      (freshIds.has(p.id) || ms(p.raw.dateReception) > creee) &&
      produitCorrespond(demande, p.raw),
    )
    if (!matches.length) continue

    const res = await sendMailDemande(demande, matches.slice(0, 8).map(({ id, raw }) => ({
      id, nom: raw.nom, marque: raw.marque, prix: raw.prix, taille: raw.taille,
      color: raw.color, categorie: raw.categorie, image: raw.imageUrls?.[0] || '',
    })))
    if (!res.success) continue
    await doc.ref.update({
      envoyes: FieldValue.arrayUnion(...matches.slice(0, 8).map(m => m.id)),
      dernierEnvoiAt: Timestamp.now(),
    })
    envoyes++
  }
  return envoyes
}
