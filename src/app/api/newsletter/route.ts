// app/api/newsletter/route.ts
// Inscription newsletter depuis le pop-up d'accueil → renvoie le code CLUBNR.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { CLUB_CODE, emailValide, inscrireNewsletter } from '@/lib/clubNR'

export async function POST(req: NextRequest) {
  try {
    const { email, lang } = await req.json()
    if (!emailValide(String(email || ''))) {
      return NextResponse.json({ ok: false }, { status: 400 })
    }
    await inscrireNewsletter(String(email), String(lang || 'fr'))
    return NextResponse.json({ ok: true, code: CLUB_CODE }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}
