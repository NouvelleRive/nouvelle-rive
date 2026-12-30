// app/api/demandes-clients/route.ts
// Demandes clientes (vendeuse + admin) :
//  GET   → liste des demandes (limit 300, jamais de scan complet)
//  POST  → crée une demande + renvoie les pièces déjà en stock qui correspondent (blob, 0 read)
//  PATCH → change le statut (active / stop) ou modifie la demande
//  DELETE → supprime la demande (poubelle)
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { adminAuth, adminDb } from '@/lib/firebaseAdmin'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { TYPES_DEMANDE, produitCorrespond, estVetement, normaliserTelephone, champsDemande, marquesExistantes } from '@/lib/demandesClients'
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

// GET ?count=1 → nb de demandes actives avec des pièces en stock pas encore vues (badge nav vendeuse)
// GET (liste)  → toutes les demandes ; les pièces affichées passent en « vues » (la notif s'éteint)
export async function GET(req: NextRequest) {
  if (!(await staff(req))) return deny()
  const all = await getAllProduitsCached()
  const pasVues = (x: any, matches: { id: string }[]) => {
    const vus = new Set([...(x.vus || []), ...(x.envoyes || [])])
    return matches.filter(m => !vus.has(m.id))
  }
  if (req.nextUrl.searchParams.get('count')) {
    const snap = await adminDb.collection('demandesClients').where('statut', '==', 'active').limit(500).get()
    const count = snap.docs.filter(d => pasVues(d.data(), matchesEnStock(all, d.data())).length > 0).length
    return NextResponse.json({ success: true, count })
  }
  const snap = await adminDb.collection('demandesClients').orderBy('createdAt', 'desc').limit(300).get()
  const batch = adminDb.batch()
  let aMarquer = 0
  const demandes = snap.docs.map(d => {
    const x = d.data()
    const matches = x.statut === 'active' ? matchesEnStock(all, x) : []
    const nouveaux = pasVues(x, matches)
    if (nouveaux.length) { batch.update(d.ref, { vus: FieldValue.arrayUnion(...nouveaux.map(m => m.id)) }); aMarquer++ }
    return { ...x, id: d.id, token: undefined, vus: undefined, createdAt: x.createdAt?.toMillis?.() || null, nbMatches: matches.length, nbNouveaux: nouveaux.length, matches: matches.slice(0, 12) }
  })
  if (aMarquer) await batch.commit()
  return NextResponse.json({ success: true, demandes, marques: marquesExistantes(all) })
}

// Validation commune création / modification → champs à écrire, ou message d'erreur
function valider(b: any): { erreur: string } | { champs: Record<string, any> } {
  const email = String(b.email || '').trim().toLowerCase()
  const type = TYPES_DEMANDE.find(t => t.slug === b.type)
  const champs = { email, telephone: normaliserTelephone(String(b.indicatif || '+33'), String(b.telephone || '')), type: type?.slug || '', couleur: '', ...champsDemande(b) }
  if (!email && !champs.telephone) return { erreur: 'Email ou téléphone obligatoire' }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erreur: 'Email invalide' }
  if (!champs.prenom) return { erreur: 'Prénom requis' }
  if (!type) return { erreur: 'Type de pièce requis' }
  if (estVetement(type.slug) && !champs.tailles.length) return { erreur: 'Taille obligatoire pour un vêtement' }
  return { champs }
}

export async function POST(req: NextRequest) {
  const user = await staff(req)
  if (!user) return deny()
  const b = await req.json()
  const v = valider(b)
  if ('erreur' in v) return NextResponse.json({ success: false, error: v.erreur }, { status: 400 })
  const demande = {
    ...v.champs,
    statut: 'active',
    token: randomBytes(16).toString('hex'),
    envoyes: [] as string[],
    creePar: String(b.creePar || user.email || ''),
    source: 'boutique',
    createdAt: Timestamp.now(),
  }
  const ref = await adminDb.collection('demandesClients').add(demande)
  const matches = matchesEnStock(await getAllProduitsCached(), demande)
  return NextResponse.json({ success: true, id: ref.id, matches })
}

// PATCH { id, statut } → arrêter / réactiver ; PATCH { id, edit: true, ...champs } → modifier la demande
export async function PATCH(req: NextRequest) {
  if (!(await staff(req))) return deny()
  const b = await req.json()
  const id = String(b.id || '')
  if (!id) return NextResponse.json({ success: false, error: 'Paramètres invalides' }, { status: 400 })
  const ref = adminDb.collection('demandesClients').doc(id)
  if (b.edit) {
    const v = valider(b)
    if ('erreur' in v) return NextResponse.json({ success: false, error: v.erreur }, { status: 400 })
    await ref.update({ ...v.champs, majAt: Timestamp.now() })
    return NextResponse.json({ success: true, matches: matchesEnStock(await getAllProduitsCached(), v.champs) })
  }
  if (!['active', 'stop'].includes(b.statut)) return NextResponse.json({ success: false, error: 'Paramètres invalides' }, { status: 400 })
  await ref.update({ statut: b.statut, majAt: Timestamp.now(), ...(b.statut === 'active' ? { stopParCliente: false } : {}) })
  return NextResponse.json({ success: true })
}

export async function DELETE(req: NextRequest) {
  if (!(await staff(req))) return deny()
  const { id } = await req.json().catch(() => ({}))
  if (!id) return NextResponse.json({ success: false, error: 'Paramètres invalides' }, { status: 400 })
  await adminDb.collection('demandesClients').doc(String(id)).delete()
  return NextResponse.json({ success: true })
}
