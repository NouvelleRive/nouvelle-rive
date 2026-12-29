// app/api/demandes-clients/route.ts
// Demandes clientes (vendeuse + admin) :
//  GET   → liste des demandes (limit 300, jamais de scan complet)
//  POST  → crée une demande + renvoie les pièces déjà en stock qui correspondent (blob, 0 read)
//  PATCH → change le statut (active / stop)
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { Timestamp } from 'firebase-admin/firestore'
import { adminAuth, adminDb } from '@/lib/firebaseAdmin'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { TYPES_DEMANDE, produitCorrespond, estVetement, normaliserTelephone, parseMotsCles } from '@/lib/demandesClients'
import { buildProduitPath } from '@/lib/produitSlug'

const STAFF_EMAILS = new Set([
  'nouvelleriveparis@gmail.com',
  'nouvellerivecommandes@gmail.com',
])

async function staff(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  if (!token) return null
  try {
    const d = await adminAuth.verifyIdToken(token)
    return d.email && STAFF_EMAILS.has(d.email) ? d : null
  } catch { return null }
}

const deny = () => NextResponse.json({ success: false, error: 'Réservé au staff' }, { status: 403 })

// Pièces en vente qui correspondent à une demande (blob produits, 0 read Firestore)
function matchesEnStock(all: { id: string; raw: any }[], demande: any) {
  return all
    .filter(({ raw }) => produitCorrespond(demande, raw))
    .map(({ id, raw }) => ({
      id, sku: raw.sku || '', nom: raw.nom || '', marque: raw.marque || '', taille: raw.taille || '', prix: raw.prix || 0,
      image: raw.imageUrls?.[0] || '', url: `https://www.nouvellerive.eu/${buildProduitPath({ ...raw, id })}`,
    }))
}

export async function GET(req: NextRequest) {
  if (!(await staff(req))) return deny()
  const snap = await adminDb.collection('demandesClients').orderBy('createdAt', 'desc').limit(300).get()
  const all = await getAllProduitsCached()
  const demandes = snap.docs.map(d => {
    const x = d.data()
    const matches = x.statut === 'active' ? matchesEnStock(all, x) : []
    return { ...x, id: d.id, token: undefined, createdAt: x.createdAt?.toMillis?.() || null, nbMatches: matches.length, matches: matches.slice(0, 12) }
  })
  return NextResponse.json({ success: true, demandes })
}

export async function POST(req: NextRequest) {
  const user = await staff(req)
  if (!user) return deny()
  const b = await req.json()
  const email = String(b.email || '').trim().toLowerCase()
  const type = TYPES_DEMANDE.find(t => t.slug === b.type)
  const tailles: string[] = Array.isArray(b.tailles) ? b.tailles.map(String).filter(Boolean) : []
  if (!email && !String(b.telephone || '').trim()) return NextResponse.json({ success: false, error: 'Email ou téléphone obligatoire' }, { status: 400 })
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ success: false, error: 'Email invalide' }, { status: 400 })
  if (!String(b.prenom || '').trim()) return NextResponse.json({ success: false, error: 'Prénom requis' }, { status: 400 })
  if (!type) return NextResponse.json({ success: false, error: 'Type de pièce requis' }, { status: 400 })
  if (estVetement(type.slug) && !tailles.length) return NextResponse.json({ success: false, error: 'Taille obligatoire pour un vêtement' }, { status: 400 })

  const budget = Number(b.budgetMax)
  const demande = {
    email,
    telephone: normaliserTelephone(String(b.indicatif || '+33'), String(b.telephone || '')),
    prenom: String(b.prenom || '').trim(),
    type: type.slug,
    tailles,
    marque: String(b.marque || '').trim(),
    couleur: String(b.couleur || '').trim(),
    budgetMax: budget > 0 ? budget : null,
    lang: b.lang === 'en' ? 'en' : 'fr',
    motsCles: parseMotsCles(b.motsCles),
    notes: String(b.notes || '').trim(),
    statut: 'active',
    token: randomBytes(16).toString('hex'),
    envoyes: [] as string[],
    creePar: String(b.creePar || user.email || ''),
    source: 'boutique',
    createdAt: Timestamp.now(),
  }
  const ref = await adminDb.collection('demandesClients').add(demande)
  const matches = matchesEnStock(await getAllProduitsCached(), demande).slice(0, 30)
  return NextResponse.json({ success: true, id: ref.id, matches })
}

export async function PATCH(req: NextRequest) {
  if (!(await staff(req))) return deny()
  const { id, statut } = await req.json()
  if (!id || !['active', 'stop'].includes(statut)) return NextResponse.json({ success: false, error: 'Paramètres invalides' }, { status: 400 })
  await adminDb.collection('demandesClients').doc(String(id)).update({ statut, majAt: Timestamp.now() })
  return NextResponse.json({ success: true })
}
