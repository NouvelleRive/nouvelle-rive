// app/api/cron/pennylane-chineuses/route.ts
// Remise en forme automatique des factures chineuses dans Pennylane, puis
// lettrage de chaque facture avec son virement. Appelé chaque matin par le
// cron quotidien (functions/index.js) pour le mois précédent ; idempotent.
//
// Même logique que scripts/pennylane-factures-chineuses.mjs : sans elle,
// Pennylane range la facture en charge (6288) au lieu de 467 + 706101.
//
// GET ?mois=MMAA (défaut : mois précédent)  ·  ?dryRun=1 → rien n'est écrit.
// Firestore n'est lu que si une facture est à corriger.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

import { NextRequest, NextResponse } from 'next/server'
import { Timestamp } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebaseAdmin'

const BASE = 'https://app.pennylane.com/api/external/v2'
const NOMS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

const r2 = (x: number) => Math.round(x * 100) / 100
const simplifie = (s?: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/gi, '').toUpperCase()
const chiffres = (s?: unknown) => String(s ?? '').replace(/\D/g, '')
const reference = (s?: string) => (s || '').toUpperCase().match(/NR\d{4}-[A-Z0-9]+/)?.[0] || null
const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

async function appel(chemin: string, options: RequestInit = {}) {
  for (let essai = 0; essai < 8; essai++) {
    const res = await fetch(BASE + chemin, {
      ...options,
      headers: { Authorization: `Bearer ${process.env.PENNYLANE_API_TOKEN}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
      cache: 'no-store',
    })
    if (res.status !== 429) return res
    await pause(2500)
  }
  return null
}

async function toutesLesPages(chemin: string, filtre?: unknown[]) {
  let items: any[] = []
  let cursor: string | null = null
  for (let page = 0; page < 200; page++) {
    const q = new URLSearchParams({ limit: '100' })
    if (filtre) q.set('filter', JSON.stringify(filtre))
    if (cursor) q.set('cursor', cursor)
    const res = await appel(`${chemin}?${q}`)
    if (!res || !res.ok) break
    const json = await res.json()
    items = items.concat(json.items || [])
    if (!json.has_more) break
    cursor = json.next_cursor
    await pause(150)
  }
  return items
}

// Les totaux du XML Factur-X, pour une chineuse qui n'est plus dans l'app.
async function totauxFacturX(urlPdf: string) {
  try {
    const res = await fetch(urlPdf)
    if (!res.ok) return null
    const pdf = Buffer.from(await res.arrayBuffer())
    const { inflateSync } = await import('node:zlib')
    for (const m of pdf.toString('latin1').matchAll(/stream\r?\n/g)) {
      const debut = (m.index ?? 0) + m[0].length
      const fin = pdf.indexOf('endstream', debut, 'latin1')
      if (fin < 0) continue
      let xml: string
      try { xml = inflateSync(pdf.subarray(debut, fin)).toString('utf8') } catch { continue }
      if (!xml.includes('CrossIndustryInvoice')) continue
      const lire = (b: string) => Number(xml.match(new RegExp(`<ram:${b}[^>]*>(-?[\\d.]+)<`))?.[1])
      const ligneTotal = lire('LineTotalAmount'), tva = Math.abs(lire('TaxTotalAmount')), net = lire('GrandTotalAmount')
      if ([ligneTotal, tva, net].some(v => !Number.isFinite(v))) return null
      const commHT = r2(tva / 0.2)
      return { ca: r2(ligneTotal + commHT), commHT, commTVA: r2(tva), net: r2(net) }
    }
  } catch { /* pas de Factur-X exploitable */ }
  return null
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  if (!process.env.PENNYLANE_API_TOKEN) return NextResponse.json({ error: 'PENNYLANE_API_TOKEN manquant' }, { status: 500 })

  const ecrire = req.nextUrl.searchParams.get('dryRun') !== '1'
  let MOIS = req.nextUrl.searchParams.get('mois') || ''
  if (!/^\d{4}$/.test(MOIS)) {
    const p = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }))
    p.setDate(1); p.setMonth(p.getMonth() - 1)
    MOIS = `${String(p.getMonth() + 1).padStart(2, '0')}${String(p.getFullYear()).slice(2)}`
  }
  const M = Number(MOIS.slice(0, 2)), A = 2000 + Number(MOIS.slice(2))
  const PERIODE = `${NOMS[M - 1]} ${A}`
  const debutMois = `${A}-${MOIS.slice(0, 2)}-01`

  // --- Pennylane : factures du mois, virements, comptes ---
  const factures = (await toutesLesPages('/supplier_invoices', [{ field: 'date', operator: 'gteq', value: debutMois }]))
    .filter(x => new RegExp(`^NR${MOIS}-`).test(x.invoice_number || '') && !x.archived_at)
    .sort((a, b) => a.invoice_number.localeCompare(b.invoice_number))
  if (!factures.length) return NextResponse.json({ mois: PERIODE, factures: 0 })

  const virements = new Map<string, any>()
  for (const t of await toutesLesPages('/transactions', [{ field: 'date', operator: 'gteq', value: debutMois }])) {
    const r = reference(t.label)
    if (r && Number(t.amount) < 0) virements.set(r, t)
  }
  const montantVirement = (num: string) => {
    const v = virements.get(num)
    // Le virement porte les frais bancaires Shine ; la facture, non.
    return v ? r2(Math.abs(Number(v.amount)) - Math.abs(Number(v.currency_fee ?? v.fee ?? 0))) : null
  }

  // --- doublons : on garde celle qui colle au virement ---
  const parReference = new Map<string, any[]>()
  for (const f of factures) {
    if (!parReference.has(f.invoice_number)) parReference.set(f.invoice_number, [])
    parReference.get(f.invoice_number)!.push(f)
  }
  const aArchiver: string[] = []
  const retenues: any[] = []
  for (const [num, liste] of parReference) {
    if (liste.length === 1) { retenues.push(liste[0]); continue }
    const net = montantVirement(num)
    const colle = net !== null ? liste.filter(f => Math.abs(net - Number(f.currency_amount)) <= 0.02) : []
    const gardee = colle.length === 1 ? colle[0] : liste[liste.length - 1]
    retenues.push(gardee)
    for (const f of liste) if (f !== gardee) aArchiver.push(`${num} (${f.filename})`)
  }

  // --- état des lignes de chaque facture ---
  const aCorriger: { f: any; lignes: any[] }[] = []
  for (const f of retenues) {
    const res = await appel(`/supplier_invoices/${f.id}/invoice_lines?limit=50`)
    const lignes = res && res.ok ? ((await res.json()).items || []) : []
    const formeOk = lignes.length === 2
      && /Commission/i.test(lignes[0]?.label || '')
      && /Reversement/i.test(lignes[1]?.label || '')
      && /^467/.test(lignes[1]?.ledger_account?.number || '467')
      && !!f.supplier
    const net = montantVirement(f.invoice_number)
    const totalOk = net === null || Math.abs(Number(f.currency_amount) - net) <= 0.02
    if (!formeOk || !totalOk) aCorriger.push({ f, lignes })
    await pause(150)
  }

  let corrigees = 0
  const restants: string[] = []
  const corrigeesRefs: string[] = []

  if (aCorriger.length) {
    // Firestore seulement maintenant : taux et CA du mois de chaque chineuse.
    const chineuses = (await adminDb.collection('chineuse').limit(500).get()).docs.map(d => d.data()).filter(c => c.trigramme)
    const parTrigramme = new Map(chineuses.map(c => [String(c.trigramme).toUpperCase(), c]))
    const caDuMois = new Map<string, number>()
    const ventes = await adminDb.collection('ventes')
      .where('dateVente', '>=', Timestamp.fromDate(new Date(A, M - 1, 1)))
      .where('dateVente', '<', Timestamp.fromDate(new Date(A, M, 1)))
      .get()
    ventes.forEach(d => {
      const v = d.data()
      if (!v.trigramme) return
      const k = String(v.trigramme).toUpperCase()
      caDuMois.set(k, (caDuMois.get(k) || 0) + Number(v.prixVenteReel || v.prixVente || 0))
    })

    const comptes = await toutesLesPages('/ledger_accounts')
    const id706101 = comptes.find(c => c.number === '706101')?.id
    const comptes467 = new Map<string, number>()
    for (const c of comptes) {
      if (/^467\d{3}$/.test(c.number) && / - Reversement CA$/i.test(c.label || '')) {
        comptes467.set(simplifie(c.label.replace(/ - Reversement CA$/i, '')), c.id)
      }
    }
    const fournisseurs = await toutesLesPages('/suppliers')

    for (const { f, lignes } of aCorriger) {
      const tri = f.invoice_number.split('-')[1]
      const ch = parTrigramme.get(tri)
      const nom = ch?.nom || tri
      const taux = (ch?.taux ?? 40) / 100
      const virement = montantVirement(f.invoice_number)

      const caApp = caDuMois.get(tri)
      const netDepuisApp = caApp !== undefined ? r2(caApp - r2(caApp * taux) - r2(r2(caApp * taux) * 0.2)) : null
      let ca: number | undefined, commHT: number, commTVA: number, net: number
      if (virement !== null && netDepuisApp !== null && Math.abs(netDepuisApp - virement) <= 0.02) ca = caApp
      else if (virement !== null) ca = r2(virement / (1 - taux * 1.2))
      else if (caApp !== undefined) ca = caApp
      if (ca !== undefined) {
        commHT = r2(ca * taux); commTVA = r2(commHT * 0.2); net = r2(ca - commHT - commTVA)
      } else {
        const x = await totauxFacturX(f.public_file_url)
        if (!x) { restants.push(`${f.invoice_number} : ni virement, ni ventes, ni Factur-X lisible`); continue }
        ;({ ca, commHT, commTVA, net } = x)
      }

      const nomFournisseur = fournisseurs.find(s => s.id === f.supplier?.id)?.name
      const idRev = comptes467.get(simplifie(nom)) || (nomFournisseur ? comptes467.get(simplifie(nomFournisseur)) : undefined)
      if (!idRev) { restants.push(`${f.invoice_number} : pas de compte 467 pour ${nomFournisseur || nom}`); continue }

      const siren = chiffres(ch?.siret).slice(0, 9)
      const fournisseur = fournisseurs.find(s => siren.length === 9 && chiffres(s.reg_no) === siren)
        || fournisseurs.find(s => simplifie(s.name) === simplifie(nom))

      if (!ecrire) { corrigeesRefs.push(f.invoice_number); continue }
      const corps: any = {
        currency_amount: net.toFixed(2),
        currency_tax: (-commTVA).toFixed(2),
        invoice_lines: {
          delete: lignes.map((l: any) => ({ id: l.id })),
          create: [
            { label: `Reversement CA - ${PERIODE}`, currency_amount: ca!.toFixed(2), currency_tax: '0.00', vat_rate: 'exempt', ledger_account_id: idRev },
            { label: `Commission NR HT - ${PERIODE}`, currency_amount: (-(commHT + commTVA)).toFixed(2), currency_tax: (-commTVA).toFixed(2), vat_rate: 'FR_200', ledger_account_id: id706101 },
          ],
        },
      }
      if (!f.supplier && fournisseur) corps.supplier_id = fournisseur.id
      const w = await appel(`/supplier_invoices/${f.id}`, { method: 'PUT', body: JSON.stringify(corps) })
      if (w && w.ok) { corrigees++; corrigeesRefs.push(f.invoice_number); f.currency_amount = net.toFixed(2) }
      else restants.push(`${f.invoice_number} : écriture refusée (${w ? w.status : 'pas de réponse'})`)
      await pause(380)
    }
  }

  // --- lettrage facture ↔ virement ---
  const lettrees: string[] = []
  for (const f of retenues) {
    if (f.paid) continue
    const v = virements.get(f.invoice_number)
    const net = montantVirement(f.invoice_number)
    if (!v || net === null || Math.abs(Number(f.currency_amount) - net) > 0.02) continue
    if (!ecrire) { lettrees.push(f.invoice_number); continue }
    const w = await appel(`/supplier_invoices/${f.id}/matched_transactions`, { method: 'POST', body: JSON.stringify({ transaction_id: v.id }) })
    if (w && w.ok) lettrees.push(f.invoice_number)
    else restants.push(`${f.invoice_number} : lettrage refusé (${w ? w.status : 'pas de réponse'})`)
    await pause(200)
  }

  return NextResponse.json({
    mois: PERIODE, ecrire, factures: retenues.length,
    corrigees: ecrire ? corrigees : corrigeesRefs.length, corrigeesRefs, lettrees, aArchiver, restants,
  })
}
