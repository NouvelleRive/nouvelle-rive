// app/api/newsletter/route.ts
// Inscription newsletter depuis le pop-up → renvoie le code CLUBNR et, à la 1re inscription,
// envoie le mail de bienvenue (son panier s'il y en a un, sinon nos pièces fav).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { CLUB_CODE, emailValide, inscrireNewsletter, lienDesinscription } from '@/lib/clubNR'
import { sendBienvenueClub, type PieceMail } from '@/lib/emails/bienvenue'
import { getCoupsDeCoeurServer } from '@/lib/produitsServer'
import { buildProduitSlug } from '@/lib/produitSlug'
import { diversifierPieces } from '@/lib/diversifierPieces'
import { prixMail } from '@/lib/emails/promoPiece'
import { adminDb } from '@/lib/firebaseAdmin'
import { FieldValue } from 'firebase-admin/firestore'

const BASE = 'https://www.nouvellerive.eu'
const sansSku = (nom: string) => (nom || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, '')
// Nom complet comme sur les cartes du site : nom (sans SKU ni marque) + matière + couleur + taille
function nomComplet(p: { nom?: string; marque?: string | null; material?: string; color?: string; taille?: string }) {
  let t = sansSku(p.nom || '')
  if (p.marque) t = t.replace(new RegExp('^\\s*' + String(p.marque).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[-–:]?\\s*', 'i'), '').trim() // marque retirée en tête seulement (« Lady Dior » reste)
  const bas = t.toLowerCase()
  const extras = [p.material, p.color].map(v => (v || '').split(',')[0].trim()).filter(v => v && !bas.includes(v.toLowerCase())).map(v => v.toLowerCase())
  if (p.taille && !bas.includes(p.taille.toLowerCase())) extras.push(p.taille.toLowerCase())
  return [t, ...extras].join(' ').replace(/\s+/g, ' ').trim() || sansSku(p.nom || '')
}

export async function POST(req: NextRequest) {
  try {
    const { email, lang, panier, vus } = await req.json()
    if (!emailValide(String(email || ''))) {
      return NextResponse.json({ ok: false }, { status: 400 })
    }
    const langue: 'fr' | 'en' = lang === 'en' ? 'en' : 'fr'
    const nouvelle = await inscrireNewsletter(String(email), langue)

    if (nouvelle) {
      // Pièces du mail (6 max) : son panier, puis les pièces qu'elle a regardées, complétées par nos pièces fav
      const versPiece = (p: any, url: string): PieceMail => ({ nom: p.nomComplet ? String(p.nomComplet) : nomComplet(p), marque: p.marque || null, ...prixMail(p), image: String(p.imageUrl), url })
      const valide = (p: any) => p && p.id && p.imageUrl && typeof p.prix === 'number'
      const vusIds = new Set<string>()
      const pieces: PieceMail[] = []
      // 4 pièces max issues de son panier / de ce qu'elle a regardé → au moins 2 pièces à découvrir
      const MAX_PERSO = 4
      for (const p of (Array.isArray(panier) ? panier : []).filter(valide)) {
        if (pieces.length >= MAX_PERSO || vusIds.has(p.id)) continue
        vusIds.add(p.id); pieces.push(versPiece(p, `${BASE}/boutique/${encodeURIComponent(p.id)}`))
      }
      for (const p of (Array.isArray(vus) ? vus : []).filter(valide)) {
        if (pieces.length >= MAX_PERSO || vusIds.has(p.id)) continue
        const url = typeof p.url === 'string' && p.url.startsWith('/') ? `${BASE}${p.url}` : `${BASE}/boutique/${encodeURIComponent(p.id)}`
        vusIds.add(p.id); pieces.push(versPiece(p, url))
      }
      const depuisPanier = pieces.length > 0
      if (pieces.length < 6) {
        const favs = await getCoupsDeCoeurServer(30).catch(() => [])
        for (const p of diversifierPieces(favs)) {
          if (pieces.length >= 6 || vusIds.has(p.id) || !p.imageUrls?.[0]) continue
          vusIds.add(p.id)
          pieces.push({ nom: nomComplet(p), marque: p.marque || null, ...prixMail(p), image: p.imageUrls[0], url: `${BASE}/${buildProduitSlug(p)}#titre` })
        }
      }
      // Français par défaut ; anglais pour les visiteuses du site en anglais
      // Compteur pour la page Performance du site (1 inscription = 1 mail de bienvenue)
      await adminDb.collection('backstage_jours').doc(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }))
        .set({ club: { inscriptions: FieldValue.increment(1) } }, { merge: true }).catch(() => {})
      await sendBienvenueClub({ email: String(email).trim(), lang: langue, pieces, depuisPanier, lienDesinscription: lienDesinscription(String(email)) })
    }
    return NextResponse.json({ ok: true, code: CLUB_CODE }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}
