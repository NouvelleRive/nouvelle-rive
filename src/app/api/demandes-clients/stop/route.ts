// app/api/demandes-clients/stop/route.ts
// Lien « Je ne recherche plus cette pièce » en bas du mail : passe la demande en `stop`.
// Public, protégé par le token aléatoire de la demande.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest } from 'next/server'
import { Timestamp } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebaseAdmin'

const page = (msg: string, lang: 'fr' | 'en' = 'fr') => new Response(
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NOUVELLE RIVE</title></head>
  <body style="font-family:Helvetica,Arial,sans-serif;text-align:center;padding:64px 16px;color:#000;">
    <a href="https://www.nouvellerive.eu" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;">NOUVELLE RIVE</a>
    <p style="margin-top:32px;font-size:15px;line-height:1.8;">${msg}</p>
    <a href="https://www.nouvellerive.eu/boutique" style="display:inline-block;margin-top:24px;background:#000;color:#fff;padding:14px 26px;border-radius:10px;text-decoration:none;font-size:14px;">${lang === 'en' ? 'See new arrivals' : 'Voir les nouveautés'}</a>
  </body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
)

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || ''
  const t = req.nextUrl.searchParams.get('t') || ''
  if (!id || !t) return page('Lien invalide.')
  const ref = adminDb.collection('demandesClients').doc(id)
  const snap = await ref.get()
  if (!snap.exists || snap.data()?.token !== t) return page('Lien invalide.')
  const lang = snap.data()?.lang === 'en' ? 'en' : 'fr'
  if (snap.data()?.statut !== 'stop') await ref.update({ statut: 'stop', stopParCliente: true, majAt: Timestamp.now() })
  return page(lang === 'en' ? 'Noted: you will no longer receive emails for this search 💙' : 'C’est noté : tu ne recevras plus de mail pour cette recherche 💙', lang)
}
