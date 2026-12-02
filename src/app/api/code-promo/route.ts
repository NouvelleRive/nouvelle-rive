// app/api/code-promo/route.ts
// Aperçu au checkout : le code existe-t-il, quel %, sur quelles pièces.
// Le calcul qui fait foi est refait dans /api/checkout au moment de payer.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { lireCodePromo } from '@/lib/codesPromo'
import { CLUB_CODE, CLUB_REMISE_PCT } from '@/lib/clubNR'

export async function POST(req: NextRequest) {
  try {
    const { code } = await req.json()
    // CLUBNR : tout le panier (`tout`). L'éligibilité (inscrite + 1er achat) est vérifiée au paiement.
    if (String(code || '').trim().toUpperCase() === CLUB_CODE) {
      return NextResponse.json({ valid: true, code: CLUB_CODE, remisePct: CLUB_REMISE_PCT, skus: [], tout: true }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const promo = await lireCodePromo(String(code || ''))
    if (!promo) {
      // Bon fidélité « PRÉNOM10 » : vérifié au paiement avec l'email (aperçu sur tout le panier)
      const c = String(code || '').trim().toUpperCase()
      if (/^[A-Z]{2,}10$/.test(c)) {
        return NextResponse.json({ valid: true, code: c, remisePct: 10, skus: [], tout: true }, { headers: { 'Cache-Control': 'no-store' } })
      }
      return NextResponse.json({ valid: false }, { headers: { 'Cache-Control': 'no-store' } })
    }
    return NextResponse.json({ valid: true, ...promo }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ valid: false }, { status: 400 })
  }
}
