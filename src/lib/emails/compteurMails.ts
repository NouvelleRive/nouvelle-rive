// Compteur de mails envoyés, par jour et par type (doc journalier backstage_jours, lu par la page Performance du site).
import { adminDb } from '@/lib/firebaseAdmin'
import { FieldValue } from 'firebase-admin/firestore'

export async function compterMail(type: 'confirmation' | 'envoi' | 'retraitPret' | 'retraitConfirme') {
  try {
    const jour = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })
    await adminDb.collection('backstage_jours').doc(jour).set({ mails: { [type]: FieldValue.increment(1) } }, { merge: true })
  } catch { /* non bloquant */ }
}
