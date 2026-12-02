// Code CLUBNR : -10 % sur le 1er achat en ligne, offert à l'inscription newsletter (pop-up).
// Règles :
//   - l'email doit être inscrit (newsletter/{email}) ;
//   - aucune commande en ligne déjà passée avec cet email (commandes.client.email) ;
//   - non cumulable : pièces en opération de remise exclues, un seul code par panier.
// Zéro-facture : lecture par ID + 2 requêtes limit(1). Aucun scan.
import { adminDb } from '@/lib/firebaseAdmin'
import { Timestamp } from 'firebase-admin/firestore'
import { createHmac } from 'crypto'

export const CLUB_CODE = 'CLUBNR'
export const CLUB_REMISE_PCT = 10

export const emailKey = (email: string) => (email || '').trim().toLowerCase()
export const emailValide = (email: string) => /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(emailKey(email))

/** Inscrit l'email ; renvoie true seulement à la 1re inscription (→ mail de bienvenue une seule fois). */
export async function inscrireNewsletter(email: string, lang: string): Promise<boolean> {
  const key = emailKey(email)
  const ref = adminDb.collection('newsletter').doc(key)
  const snap = await ref.get()
  if (snap.exists && !snap.data()?.desinscrit) return false
  await ref.set({ email: key, lang: lang === 'en' ? 'en' : 'fr', source: 'popup', createdAt: Timestamp.now(), desinscrit: false })
  return !snap.exists
}

// Lien de désinscription signé (HMAC) : personne ne peut désinscrire un email qui n'est pas le sien.
export function jetonDesinscription(email: string): string {
  return createHmac('sha256', process.env.RESEND_API_KEY || 'nr').update(emailKey(email)).digest('hex').slice(0, 32)
}
export function lienDesinscription(email: string): string {
  return `https://www.nouvellerive.eu/api/newsletter/desinscription?e=${encodeURIComponent(emailKey(email))}&t=${jetonDesinscription(email)}`
}
export async function desinscrire(email: string, jeton: string): Promise<boolean> {
  if (!email || jeton !== jetonDesinscription(email)) return false
  await adminDb.collection('newsletter').doc(emailKey(email)).set({ desinscrit: true, desinscritAt: Timestamp.now() }, { merge: true })
  return true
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
