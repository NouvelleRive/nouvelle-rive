// app/api/newsletter/desinscription/route.ts
// Lien « Se désinscrire » du mail de bienvenue (signé HMAC).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest } from 'next/server'
import { desinscrire } from '@/lib/clubNR'

export async function GET(req: NextRequest) {
  const e = req.nextUrl.searchParams.get('e') || ''
  const t = req.nextUrl.searchParams.get('t') || ''
  const ok = await desinscrire(e, t).catch(() => false)
  const msg = ok
    ? 'Vous êtes désinscrite du club NOUVELLE RIVE. / You have been unsubscribed.'
    : 'Lien invalide. / Invalid link.'
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NOUVELLE RIVE</title>
     <div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:80px auto;padding:0 16px;text-align:center">
       <p style="font-weight:700;font-size:22px">NOUVELLE RIVE</p><p>${msg}</p>
       <p><a href="https://www.nouvellerive.eu" style="color:#0000FF">nouvellerive.eu</a></p></div>`,
    { status: ok ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )
}
