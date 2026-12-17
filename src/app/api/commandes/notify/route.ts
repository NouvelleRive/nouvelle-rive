// app/api/commandes/notify/route.ts
// Envoie au CLIENT l'email d'expédition ("Postée") ou de retrait prêt ("Préparée"
// en boutique). Appelée par CommandesPanel après la mise à jour Firestore.
// Idempotent : un flag sur le doc commande empêche tout renvoi.
export const runtime = 'nodejs'

import { NextRequest, NextResponse } from 'next/server'
import { Timestamp } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebaseAdmin'
import { sendConfirmationEnvoi, sendRetraitPret, sendRetraitConfirme, langFromPays, type ArticleCommande } from '@/lib/emails/commandes'

type NotifType = 'envoi' | 'retrait' | 'recupere'

export async function POST(req: NextRequest) {
  try {
    const { commandeId, type } = await req.json() as { commandeId?: string; type?: NotifType }
    if (!commandeId || (type !== 'envoi' && type !== 'retrait' && type !== 'recupere')) {
      return NextResponse.json({ success: false, error: 'params invalides' }, { status: 400 })
    }

    const ref = adminDb.collection('commandes').doc(commandeId)
    const snap = await ref.get()
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: 'commande introuvable' }, { status: 404 })
    }
    const c = snap.data()!

    const email = c.client?.email
    if (!email) {
      return NextResponse.json({ success: false, error: 'email client manquant' }, { status: 400 })
    }

    const flag = type === 'envoi' ? 'confirmEnvoiSentAt'
      : type === 'retrait' ? 'retraitPretSentAt'
      : 'retraitConfirmeSentAt'
    if (c[flag]) {
      return NextResponse.json({ success: true, skipped: 'déjà envoyé' })
    }

    // Panier à plusieurs articles = un doc par article (regroupeAvec) → UN SEUL mail
    // listant toutes les pièces du panier pas encore notifiées, flag posé sur chacune.
    const autresIds: string[] = Array.isArray(c.regroupeAvec) ? c.regroupeAvec : []
    const autres = autresIds.length
      ? (await adminDb.getAll(...autresIds.map(id => adminDb.collection('commandes').doc(id))))
          .filter(s => s.exists && !s.data()![flag] && s.data()!.client?.email === email)
      : []
    const docsPanier = [snap, ...autres]

    const articles: ArticleCommande[] = docsPanier.map(s => {
      const d = s.data()!
      return { nom: d.productName, sku: d.productSku, marque: d.productMarque, prix: d.prix, image: d.productImage }
    })
    const prenom = c.client?.prenom || ''
    const lang = langFromPays(c.adresse?.paysCode)

    let res
    if (type === 'envoi') {
      if (!c.numeroSuivi) {
        return NextResponse.json({ success: false, error: 'numéro de suivi manquant' }, { status: 400 })
      }
      res = await sendConfirmationEnvoi({ email, prenom, articles, numeroSuivi: c.numeroSuivi, transporteur: c.transporteur, lang })
    } else if (type === 'retrait') {
      res = await sendRetraitPret({ email, prenom, articles, lang })
    } else {
      res = await sendRetraitConfirme({ email, prenom, articles, lang })
    }

    if (!res.success) {
      return NextResponse.json({ success: false, error: 'envoi email échoué' }, { status: 500 })
    }

    const now = Timestamp.now()
    const batch = adminDb.batch()
    for (const s of docsPanier) batch.update(s.ref, { [flag]: now })
    await batch.commit()
    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('❌ /api/commandes/notify KO:', error?.message)
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 })
  }
}
