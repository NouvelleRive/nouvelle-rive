// src/lib/promoCodes.ts
// Bons de fidélité NOMINATIFS envoyés dans le mail "MERCI" (10 j après achat).
// Règle : -10% sur TOUT le panier, valable 1 mois, UNIQUEMENT sur le site.
//
// Anti-partage : le bon est rangé PAR EMAIL (doc id = email). Le code lisible est
// « PRÉNOM10 » (ex. SALOME10), mais il ne vaut rien sans l'email auquel il a été
// émis : au checkout on retrouve le bon via l'email saisi, puis on vérifie que le
// code tapé correspond. Deux "MARIE10" pour deux emails différents ne se marchent
// pas dessus, et filer son code à quelqu'un qui n'a jamais commandé ne sert à rien.
//
// Zéro-facture : lectures/écritures PAR ID uniquement (jamais de scan de collection).
import { adminDb } from '@/lib/firebaseAdmin'
import { Timestamp, FieldValue } from 'firebase-admin/firestore'

export const BON_REMISE_PCT = 10
const VALIDITE_JOURS = 30
const COLL = 'codesPromo'
const STATS_COLL = 'backstage_jours' // mêmes docs journaliers que la page perf

const emailKey = (email: string) => (email || '').trim().toLowerCase()

// « Salomé » -> « SALOME10 ». Accents retirés, non alphanumériques retirés.
export function codeFromPrenom(prenom: string): string {
  const base = (prenom || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  return `${base || 'MERCI'}10`
}

// Émet (ou remplace) le bon de fidélité de cet email. 1 bon actif par cliente.
export async function creerBonFidelite(
  email: string,
  prenom: string
): Promise<{ code: string; expiresAt: Date }> {
  const key = emailKey(email)
  const code = codeFromPrenom(prenom)
  const expiresAt = new Date(Date.now() + VALIDITE_JOURS * 24 * 3600 * 1000)
  await adminDb.collection(COLL).doc(key).set({
    email: key,
    prenom: prenom || '',
    code,
    remisePct: BON_REMISE_PCT,
    createdAt: Timestamp.now(),
    expiresAt: Timestamp.fromDate(expiresAt),
    used: false,
    usedAt: null,
    orderId: null,
  })
  return { code, expiresAt }
}

export type BonValidation = {
  valid: boolean
  remisePct?: number
  code?: string
  raison?: 'vide' | 'introuvable' | 'mismatch' | 'utilise' | 'expire'
}

// Valide un couple (code, email). Le code seul ne suffit jamais.
export async function validerBon(code: string, email: string): Promise<BonValidation> {
  const c = (code || '').trim().toUpperCase()
  const key = emailKey(email)
  if (!c || !key) return { valid: false, raison: 'vide' }
  const snap = await adminDb.collection(COLL).doc(key).get()
  if (!snap.exists) return { valid: false, raison: 'introuvable' }
  const d = snap.data() as any
  if ((d.code || '').toUpperCase() !== c) return { valid: false, raison: 'mismatch' }
  if (d.used) return { valid: false, raison: 'utilise' }
  const exp = d.expiresAt?.toMillis?.() || 0
  if (exp && exp < Date.now()) return { valid: false, raison: 'expire' }
  return { valid: true, remisePct: Number(d.remisePct) || BON_REMISE_PCT, code: c }
}

// Marque le bon utilisé de façon idempotente (transaction) : renvoie true UNIQUEMENT
// si on vient de le basculer → permet de compter "utilisé" une seule fois malgré
// les rejeux de webhook Square.
export async function marquerBonUtilise(
  email: string,
  code: string,
  orderId: string
): Promise<boolean> {
  const ref = adminDb.collection(COLL).doc(emailKey(email))
  const c = (code || '').trim().toUpperCase()
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return false
    const d = snap.data() as any
    if ((d.code || '').toUpperCase() !== c) return false
    if (d.used) return false
    tx.set(ref, { used: true, usedAt: Timestamp.now(), orderId }, { merge: true })
    return true
  })
}

// Compteurs bons envoyés / utilisés, posés sur le doc journalier `backstage_jours/{jour}`
// déjà lu par /api/backstage/stats → aucune lecture supplémentaire côté page perf.
function parisDayKey(d = new Date()) {
  return d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })
}
export async function bumpBonStat(field: 'envoyes' | 'utilises', by = 1) {
  try {
    await adminDb
      .collection(STATS_COLL)
      .doc(parisDayKey())
      .set({ bons: { [field]: FieldValue.increment(by) } }, { merge: true })
  } catch (e: any) {
    console.warn('[promoCodes] bumpBonStat KO (non bloquant):', e?.message)
  }
}
