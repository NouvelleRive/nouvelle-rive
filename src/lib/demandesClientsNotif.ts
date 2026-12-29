// lib/demandesClientsNotif.ts
// Envoi auto des mails « demande cliente » à la fin d'un restock (étape cache, quand les pièces
// sont reçues, photographiées et live sur le site). Appelé par /api/cache/refresh-produits.
// Coût : 1 requête sur les demandes actives (limit 500) par restock. Une pièce n'est jamais
// envoyée 2 fois à la même cliente (champ `envoyes`). Un seul mail par cliente, même si
// plusieurs pièces correspondent.
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebaseAdmin'
import { produitCorrespond, type DemandeCliente } from '@/lib/demandesClients'
import { sendMailDemande } from '@/lib/emails/demandeCliente'

type Item = { id: string; raw: any }

export async function notifierDemandesClients(pieces: Item[]): Promise<number> {
  const recues = pieces.filter(p => p.raw?.recu === true)
  if (!recues.length) return 0

  const snap = await adminDb.collection('demandesClients').where('statut', '==', 'active').limit(500).get()
  let envoyes = 0
  for (const doc of snap.docs) {
    const demande = { ...(doc.data() as any), id: doc.id } as DemandeCliente
    const deja = new Set(demande.envoyes || [])
    const matches = recues.filter(p => !deja.has(p.id) && produitCorrespond(demande, p.raw))
    if (!matches.length) continue

    const res = await sendMailDemande(demande, matches.map(({ id, raw }) => ({
      id, nom: raw.nom, marque: raw.marque, prix: raw.prix, taille: raw.taille,
      color: raw.color, categorie: raw.categorie, image: raw.imageUrls?.[0] || '',
    })))
    if (!res.success) continue
    await doc.ref.update({
      envoyes: FieldValue.arrayUnion(...matches.map(m => m.id)),
      dernierEnvoiAt: Timestamp.now(),
    })
    envoyes++
  }
  return envoyes
}
