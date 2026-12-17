// Panier d'un visiteur dont on connaît déjà l'email (checkout saisi, Club NR, commande passée)
// → doc paniersEnAttente/e_<email> relancé par le cron « panier oublié » comme un checkout abandonné.
// Gratuit : 1 lecture + au plus 1 écriture par changement de panier, uniquement pour les visiteurs connus.
import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebaseAdmin'
import { emailValide } from '@/lib/clubNR'
import { idPanierEmail } from '@/lib/panierAttente'

export async function POST(req: NextRequest) {
  try {
    const { email, prenom, paysCode, lang, articles } = await req.json()
    const mail = String(email || '').trim().toLowerCase()
    if (!emailValide(mail)) return NextResponse.json({ ok: false }, { status: 400 })
    const ref = adminDb.collection('paniersEnAttente').doc(idPanierEmail(mail))

    const liste = (Array.isArray(articles) ? articles : [])
      .filter((a: any) => a && typeof a.id === 'string' && a.id.length < 100)
      .slice(0, 20)
      .map((a: any) => ({
        id: a.id,
        nom: String(a.nom || '').slice(0, 200),
        prix: Number(a.prix) || 0,
        image: typeof a.image === 'string' ? a.image.slice(0, 500) : null,
      }))

    if (liste.length === 0) { await ref.delete(); return NextResponse.json({ ok: true }) }

    // Même panier qu'avant → on ne touche à rien (pas de relance re-déclenchée, pas d'écriture)
    const snap = await ref.get()
    const cle = (l: { id: string }[]) => l.map(a => a.id).sort().join(',')
    if (snap.exists && cle(snap.data()?.articles || []) === cle(liste)) return NextResponse.json({ ok: true })

    await ref.set({
      email: mail,
      prenom: String(prenom || '').slice(0, 60),
      paysCode: paysCode ? String(paysCode).slice(0, 3) : null,
      lang: lang === 'en' ? 'en' : 'fr',
      articles: liste,
      paye: false,
      source: 'visiteur-connu',
      createdAt: new Date(),
    })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('[panier/attente] KO:', e?.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
