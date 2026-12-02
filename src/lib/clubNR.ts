// Code CLUBNR : -10 % sur le 1er achat en ligne, offert à l'inscription newsletter (pop-up).
// Règles :
//   - l'email doit être inscrit (newsletter/{email}) ;
//   - aucune commande en ligne déjà passée avec cet email (commandes.client.email) ;
//   - non cumulable : pièces en opération de remise exclues, un seul code par panier.
// Zéro-facture : lecture par ID + 2 requêtes limit(1). Aucun scan.
import { adminDb } from '@/lib/firebaseAdmin'
import { Timestamp } from 'firebase-admin/firestore'

export const CLUB_CODE = 'CLUBNR'
export const CLUB_REMISE_PCT = 10

export const emailKey = (email: string) => (email || '').trim().toLowerCase()
export const emailValide = (email: string) => /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(emailKey(email))

export async function inscrireNewsletter(email: string, lang: string) {
  const key = emailKey(email)
  const ref = adminDb.collection('newsletter').doc(key)
  const snap = await ref.get()
  if (snap.exists) return
  await ref.set({ email: key, lang: lang === 'en' ? 'en' : 'fr', source: 'popup', createdAt: Timestamp.now() })
}

export type ClubValidation = { ok: true } | { ok: false; raison: 'non-inscrite' | 'deja-cliente' }

export async function verifierClubNR(email: string): Promise<ClubValidation> {
  const key = emailKey(email)
  if (!key) return { ok: false, raison: 'non-inscrite' }
  const inscrite = await adminDb.collection('newsletter').doc(key).get()
  if (!inscrite.exists) return { ok: false, raison: 'non-inscrite' }
  const variantes = Array.from(new Set([email.trim(), key]))
  for (const e of variantes) {
    const deja = await adminDb.collection('commandes').where('client.email', '==', e).limit(1).get()
    if (!deja.empty) return { ok: false, raison: 'deja-cliente' }
  }
  return { ok: true }
}
