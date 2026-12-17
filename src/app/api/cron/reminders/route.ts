// app/api/cron/reminders/route.ts
// Endpoint déclenché par Vercel Cron.
// Vérifie l'heure de Paris et envoie les notifs au tel boutique :
// - 11h10 / 14h10 : rappel pointage arrivée (poste matin ouvre 11h, poste soir ouvre 14h) si pas pointé
// - 10 min avant chaque restock : "[Nom] arrive dans 10 min" (13h/16h, +18h le mardi
//   jusqu'au 30/09/2026 ; 14h/16h, +12h le mardi à partir du 01/10/2026)
// - 17h55 / 19h55 : rappel pointage départ (poste matin ferme 18h, poste soir ferme 20h) si pas pointé
// NB: les clés Firestore des postes restent '11-17' (matin) / '12-20' (soir) — identifiants
// historiques stables ; leurs horaires réels deviennent 11h-18h et 14h-20h le 01/10/2026.
export const runtime = 'nodejs'

import { NextRequest, NextResponse } from 'next/server'
import { HORAIRES_CUTOVER, TOUS_CRENEAUX_RESTOCK } from '@/lib/horairesVendeuses'
import { adminDb } from '@/lib/firebaseAdmin'
import { FieldValue } from 'firebase-admin/firestore'
import { sendPushToOwner } from '@/lib/webpush'
import { publishDueReseaux } from '@/lib/reseauxPublish'
import { langFromPays } from '@/lib/emails/commandes'
import { sendMerci } from '@/lib/emails/merci'
import { creerBonFidelite, bumpBonStat } from '@/lib/promoCodes'
import { sendRelancePanier } from '@/lib/emails/panier'
import { prixMail } from '@/lib/emails/promoPiece'
import { buildProduitSlug } from '@/lib/produitSlug'
import { getChineusesLiteCached, type ChineuseLite } from '@/lib/getChineusesLiteCached'

// Créatrice d'une pièce (trigramme, longest-match pour MAKCHA → MAK) : nom + accroche pour le mail panier
function createurDe(p: any, liste: ChineuseLite[]) {
  const tri = String(p.trigramme || '').toUpperCase() || String(p.sku || '').match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || ''
  if (!tri) return {}
  if (tri === 'NR' || tri === 'ACH') return { maison: true }
  const c = [...liste].sort((a, b) => (b.trigramme || '').length - (a.trigramme || '').length).find(x => x.trigramme && tri.startsWith(x.trigramme.toUpperCase()))
  return c ? { createur: c.nom || '', accroche: c.accroche || '', description: c.description || '', trigramme: c.trigramme || '' } : {}
}

// Nom complet comme sur les cartes du site : nom sans SKU ni marque + matière + couleur + taille
function nomCompletPiece(p: any, repli?: string) {
  let t = String(p.nom || repli || '').replace(/^[A-Z]+\d+\s*[-–]\s*/i, '')
  if (p.marque) t = t.replace(new RegExp('^\\s*' + String(p.marque).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[-–:]?\\s*', 'i'), '').trim() // marque retirée en tête seulement (« Lady Dior » reste)
  const bas = t.toLowerCase()
  const extras = [p.material, p.color].map((v: any) => String(v || '').split(',')[0].trim()).filter((v: string) => v && !bas.includes(v.toLowerCase())).map((v: string) => v.toLowerCase())
  if (p.taille && !bas.includes(String(p.taille).toLowerCase())) extras.push(String(p.taille).toLowerCase())
  return [t, ...extras].join(' ').replace(/\s+/g, ' ').trim()
}
import { Resend } from 'resend'
import { etatCycle, pivotOrange, pivotRouge } from '@/lib/cycleBaisse'

const CRON_SECRET = process.env.CRON_SECRET
const resend = new Resend(process.env.RESEND_API_KEY)

// Renvoie {h, m} en heure de Paris (gère CET/CEST automatiquement)
function parisHM(): { h: number; m: number; dateStr: string } {
  const now = new Date()
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour12: false,
  })
  const parts = fmt.formatToParts(now)
  const get = (t: string) => parts.find(p => p.type === t)?.value || ''
  const h = parseInt(get('hour'), 10)
  const m = parseInt(get('minute'), 10)
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`
  return { h, m, dateStr }
}

// Fenêtre de 5 min autour d'un horaire cible (pour tolérer le timing du cron)
function inWindow(h: number, m: number, targetH: number, targetM: number): boolean {
  const cur = h * 60 + m
  const t = targetH * 60 + targetM
  return Math.abs(cur - t) <= 4
}

// --- Chroniques réseaux : rappel contenu aux vendeuses ----------------------
// Aligné avec /vendeuse/reseaux. key/jour(getDay)/titre/responsable(prénom).
const CHRONIQUES_RESEAUX = [
  { key: 'infinite-slider', day: 0, titre: 'INFINITE SLIDER', responsable: 'Salomé', email: 'nouvelleriveparis@gmail.com' },
  { key: 'compo-de-lo', day: 1, titre: 'LES COMPO DE LO', responsable: 'Loah', email: '' },
  { key: 'book-olga', day: 2, titre: "LE BOOK D'OLGA", responsable: 'Olga', email: '' },
  { key: 'couleurs-celeste', day: 3, titre: 'LES COULEURS DE CÉLESTE', responsable: 'Céleste', email: '' },
  { key: 'microboutique-hina', day: 4, titre: "LA MICROBOUTIQUE D'HINA", responsable: 'Hina', email: '' },
  { key: 'fond-blanc', day: 4, titre: 'WEEK FAV', responsable: 'Équipe', email: '' },
  { key: 'shabbat-quote', day: 5, titre: 'SHABBAT QUOTE', responsable: 'Salomé', email: 'nouvelleriveparis@gmail.com' },
  { key: 'energies-sarah', day: 6, titre: 'LES ENERGIES DE SARAH', responsable: 'Sarah', email: '' },
]
const NB_OCCURRENCES_RESEAUX = 12

const normPrenom = (s: string) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Nombre de contenus prêts d'avance (vidéo présente) pour une chronique.
async function nbContenusPrets(key: string, weekday: number): Promise<number> {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const delta = (weekday - today.getDay() + 7) % 7
  const first = new Date(today); first.setDate(today.getDate() + delta)
  const refs = []
  for (let i = 0; i < NB_OCCURRENCES_RESEAUX; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i * 7)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    refs.push(adminDb.collection('reseauxContenu').doc(`${key}_${iso}`))
  }
  const snaps = await adminDb.getAll(...refs)
  return snaps.filter((s) => s.exists && (s.data() as any).videoUrl).length
}

type PieceInfo = { sku: string; nom: string; imageUrl: string; categorie: string; prix?: number; ancienPrix?: number }

// Liste les pièces "à récupérer" (pastille rouge) et "prix à baisser" (pastille orange)
// pour une chineuse donnée, évaluées à la date du restock (refDate).
// - rouge : statutRecuperation = 'aRecuperer' OU réception +3 mois
// - orange : 2 mois sans baisse OU dernière baisse il y a +1 mois (cf. lib/cycleBaisse)
async function actionsChineuse(
  trigramme: string,
  refDate: Date,
): Promise<{ aRecuperer: PieceInfo[]; prixABaisser: PieceInfo[]; stockActif: number }> {
  if (!trigramme) return { aRecuperer: [], prixABaisser: [], stockActif: 0 }
  const snap = await adminDb.collection('produits').where('trigramme', '==', trigramme.toUpperCase()).get()
  const aRecuperer: PieceInfo[] = []
  const prixABaisser: PieceInfo[] = []
  let stockActif = 0
  const toInfo = (p: any): PieceInfo => ({
    sku: p.sku || '',
    nom: (p.nom || '').replace(`${p.sku || ''} - `, ''),
    imageUrl: p.imageUrl || p.photos?.face || '',
    categorie: typeof p.categorie === 'object' ? (p.categorie?.label || '') : (p.categorie || ''),
    prix: p.prix,
    ancienPrix: p.ancienPrix,
  })
  for (const d of snap.docs) {
    const p = d.data() as any
    if (p.vendu === true) continue
    if (p.statut === 'vendu' || p.statut === 'supprime' || p.statut === 'retour') continue
    if (p.statutRecuperation === 'aRecuperer') { aRecuperer.push(toInfo(p)); continue }
    // Cycle : cf. lib/cycleBaisse (3 mois → rouge, 2 mois / baisse +1 mois → orange)
    const etat = etatCycle(p.dateReception, p.prixBaisseLe, refDate)
    if (etat === 'red') { aRecuperer.push(toInfo(p)); continue }
    if (etat === 'orange') prixABaisser.push(toInfo(p))
    if (p.recu === true) stockActif++
  }
  return { aRecuperer, prixABaisser, stockActif }
}

// Recherche une chineuse à partir du nom (uppercase dans les slots) ou trigramme
async function findChineuse(nom: string | undefined, trigramme?: string): Promise<{ authUid?: string; email?: string; emails?: string[]; prenom?: string; nom?: string; trigramme?: string } | null> {
  if (trigramme) {
    const snap = await adminDb.collection('chineuse').where('trigramme', '==', trigramme.toUpperCase()).limit(1).get()
    if (!snap.empty) return snap.docs[0].data() as any
  }
  if (nom) {
    const snap = await adminDb.collection('chineuse').get()
    const target = nom.toUpperCase()
    const match = snap.docs.find(d => ((d.data() as any).nom || '').toUpperCase() === target)
    if (match) return match.data() as any
  }
  return null
}

export async function GET(req: NextRequest) {
  // Vercel Cron : envoie Authorization: Bearer ${CRON_SECRET}
  const auth = req.headers.get('authorization') || ''
  if (CRON_SECRET && auth !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 })
  }

  const { h, m, dateStr } = parisHM()
  const monthKey = dateStr.slice(0, 7)
  const actions: string[] = []

  // Bascule horaires vendeuses : à partir du 01/10/2026, poste matin 11h-18h et
  // poste soir 14h-20h. Avant, anciens horaires (12h-20h / 11h-17h).
  // Les créneaux restock (13h / 16h / 18h) ne bougent pas.
  const avantBascule = dateStr < HORAIRES_CUTOVER

  // Traçage des mails envoyés pour le récap (owner exclu du récap et des copies).
  const OWNER_EMAIL = 'nouvelleriveparis@gmail.com'
  const sentMails: { to: string; subject: string; pieces: PieceInfo[] }[] = []
  const sendMail = async (opts: any, pieces: PieceInfo[] = []) => {
    const res = await resend.emails.send(opts)
    const toStr = Array.isArray(opts.to) ? opts.to.join(', ') : String(opts.to || '')
    if (!toStr.includes(OWNER_EMAIL)) sentMails.push({ to: toStr, subject: opts.subject, pieces })
    return res
  }

  // Rappels pointage arrivée — déclenchés 10 min après le début de chaque créneau.
  // Poste matin ouvre 11h (11h10) les deux ères ; poste soir 12h avant le 14/09 (12h10), 14h après (14h10).
  const arriveeSlots = [
    { name: '11-17', label: avantBascule ? '11-17' : '11-18', trigH: 11, trigM: 10 },
    { name: '12-20', label: avantBascule ? '12-20' : '14-20', trigH: avantBascule ? 12 : 14, trigM: 10 },
  ]
  for (const slot of arriveeSlots) {
    if (!inWindow(h, m, slot.trigH, slot.trigM)) continue
    const planningSnap = await adminDb.collection('planning').doc(monthKey).get()
    const slots = planningSnap.exists ? (planningSnap.data()?.slots || {}) : {}
    const vid = slots[`${dateStr}_${slot.name}`]
    if (!vid) continue
    const ptg = await adminDb.collection('pointages').doc(`${dateStr}_${vid}`).get()
    if (!ptg.exists || !ptg.data()?.arrivee) {
      await sendPushToOwner('boutique', {
        title: '👑 QUEEN es tu là ?',
        body: `Pointe avant de faire péter le record 🧿🍀🧧 (créneau ${slot.label})`,
        url: '/vendeuse/calendrier',
        tag: `arrivee-${slot.name}-${dateStr}`,
      })
      actions.push(`rappel-arrivee-${slot.name}`)
    }
  }

  // 12h15 — récap du jour : tâches + restocks
  if (inWindow(h, m, 12, 15)) {
    // Tâches
    const tachesSnap = await adminDb.collection('taches').doc(dateStr).get()
    const tasks: { texte: string }[] = tachesSnap.exists ? (tachesSnap.data()?.items || []) : []

    // Restocks
    const restockSnap = await adminDb.collection('restocks').doc(monthKey).get()
    const restockSlots = restockSnap.exists ? (restockSnap.data()?.slots || {}) : {}
    const restocksAujourdhui: { heure: string; nom: string }[] = []
    for (const heure of TOUS_CRENEAUX_RESTOCK) {
      const data = restockSlots[`${dateStr}_${heure}`]
      if (data?.nom) restocksAujourdhui.push({ heure, nom: data.nom })
    }

    if (tasks.length > 0 || restocksAujourdhui.length > 0) {
      const lignes: string[] = []
      if (restocksAujourdhui.length > 0) {
        lignes.push('📦 ' + restocksAujourdhui.map(r => `${r.nom} ${r.heure}`).join(', '))
      }
      if (tasks.length > 0) {
        lignes.push('📋 ' + tasks.map(t => t.texte).join(' · '))
      }
      await sendPushToOwner('boutique', {
        title: '☀️ Récap du jour',
        body: lignes.join(' — '),
        url: '/vendeuse/calendrier',
        tag: `recap-${dateStr}`,
      })
      actions.push('recap-jour')
    }
  }

  // 11h00 — rappel "départ pas pointé" envoyé à la vendeuse uniquement
  // les jours où elle travaille (sinon notif inutile pour celles qui n'ont pas oublié).
  // La vendeuse doit nous envoyer son horaire de départ — la correction se fait côté admin.
  if (inWindow(h, m, 11, 0)) {
    const planningSnap = await adminDb.collection('planning').doc(monthKey).get()
    const slots = planningSnap.exists ? (planningSnap.data()?.slots || {}) : {}
    const vendeusesAujourdhui = new Set<string>()
    const v1117 = slots[`${dateStr}_11-17`]
    const v1220 = slots[`${dateStr}_12-20`]
    if (v1117) vendeusesAujourdhui.add(v1117)
    if (v1220) vendeusesAujourdhui.add(v1220)

    if (vendeusesAujourdhui.size > 0) {
      const vendSnap = await adminDb.collection('vendeuses').get()
      const prenomById = new Map<string, string>()
      vendSnap.docs.forEach(d => prenomById.set(d.id, (d.data() as any).prenom || d.id))
      const monthNames = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

      for (const vid of vendeusesAujourdhui) {
        const ptgSnap = await adminDb.collection('pointages').where('vendeuseId', '==', vid).get()
        const incomplete = ptgSnap.docs.filter(d => {
          const x = d.data()
          return x.date < dateStr && x.arrivee && !x.depart
        })
        if (incomplete.length === 0) continue

        const prenom = prenomById.get(vid) || vid
        for (const doc of incomplete) {
          const x = doc.data() as any
          const [, mm, dd] = (x.date as string).split('-')
          const dateLabel = `${parseInt(dd, 10)} ${monthNames[parseInt(mm, 10) - 1]}`
          await sendPushToOwner('boutique', {
            title: '⏰ Départ pas pointé',
            body: `${prenom}, envoie-nous ton heure de départ du ${dateLabel} pour qu'on ferme ta journée 💙`,
            url: '/vendeuse/calendrier',
            tag: `depart-oublie-${x.date}-${vid}`,
          })
          actions.push(`depart-oublie-${vid}-${x.date}`)
        }
      }
    }
  }

  // Rappels pointage départ — déclenchés 5 min avant la fin de chaque créneau.
  // Poste matin ferme 17h avant le 14/09 (16h55), 18h après (17h55) ; poste soir ferme 20h (19h55) les deux ères.
  const departSlots = [
    { name: '11-17', trigH: avantBascule ? 16 : 17, trigM: 55 },
    { name: '12-20', trigH: 19, trigM: 55 },
  ]
  for (const slot of departSlots) {
    if (!inWindow(h, m, slot.trigH, slot.trigM)) continue
    const planningSnap = await adminDb.collection('planning').doc(monthKey).get()
    const slots = planningSnap.exists ? (planningSnap.data()?.slots || {}) : {}
    const vid = slots[`${dateStr}_${slot.name}`]
    if (!vid) continue
    const ptg = await adminDb.collection('pointages').doc(`${dateStr}_${vid}`).get()
    const x = ptg.exists ? ptg.data() : null
    if (x?.arrivee && !x?.depart) {
      await sendPushToOwner('boutique', {
        title: 'MERCI pour la journée',
        body: `N'oublie pas que t'es une 💣 (et aussi de depointer 💙)`,
        url: '/vendeuse/calendrier',
        tag: `depart-${slot.name}-${dateStr}`,
      })
      actions.push(`rappel-depart-${slot.name}`)
    }
  }

  // Restocks : 10 min avant chaque créneau possible (les créneaux changent au
  // 01/10/2026, on balaie donc tous les libellés ayant existé — un créneau non
  // réservé ne déclenche rien).
  const restockTargets = TOUS_CRENEAUX_RESTOCK.map(slot => ({
    trigH: parseInt(slot, 10) - 1, trigM: 50, slot,
  }))
  for (const r of restockTargets) {
    if (!inWindow(h, m, r.trigH, r.trigM)) continue
    const restockSnap = await adminDb.collection('restocks').doc(monthKey).get()
    const restockSlots = restockSnap.exists ? (restockSnap.data()?.slots || {}) : {}
    const data = restockSlots[`${dateStr}_${r.slot}`]
    if (data?.nom) {
      let bodySuffix = ''
      if (data?.type === 'chineuse') {
        const tri = (data.trigramme || '').toString().toUpperCase()
        if (tri) {
          const { aRecuperer, prixABaisser } = await actionsChineuse(tri, new Date())
          const parts: string[] = []
          if (aRecuperer.length > 0) parts.push(`${aRecuperer.length} à récupérer`)
          if (prixABaisser.length > 0) parts.push(`${prixABaisser.length} prix à baisser`)
          if (parts.length > 0) bodySuffix = ` — ${parts.join(', ')}`
        }
      }
      await sendPushToOwner('boutique', {
        title: `📦 ${data.nom} arrive dans 10 min`,
        body: `Restock prévu à ${r.slot}${bodySuffix}`,
        url: '/vendeuse/restock',
        tag: `restock-${dateStr}-${r.slot}`,
      })
      actions.push(`restock-${r.slot}`)
    }
  }

  // Rappel chineuse — 30 min avant son restock. Push uniquement, à la chineuse
  // elle-même (ownerId = authUid).
  const chineuseRestockTargets = TOUS_CRENEAUX_RESTOCK.map(slot => ({
    trigH: parseInt(slot, 10) - 1, trigM: 30, slot,
  }))
  for (const r of chineuseRestockTargets) {
    if (!inWindow(h, m, r.trigH, r.trigM)) continue
    const restockSnap = await adminDb.collection('restocks').doc(monthKey).get()
    const restockSlots = restockSnap.exists ? (restockSnap.data()?.slots || {}) : {}
    const data = restockSlots[`${dateStr}_${r.slot}`]
    if (!data?.nom || data?.type !== 'chineuse') continue
    const chin = await findChineuse(data.nom, data.trigramme)
    if (!chin?.authUid) continue
    await sendPushToOwner(chin.authUid, {
      title: `📦 Ton restock dans 30 min`,
      body: `Rendez-vous à ${r.slot} en boutique 💙`,
      url: '/chineuse/calendrier',
      tag: `chineuse-restock-30-${dateStr}-${r.slot}`,
    })
    actions.push(`chineuse-restock-30-${r.slot}`)
  }

  // 18h00 — rappel J-1 aux déposantes dont le RDV est confirmé pour demain
  if (inWindow(h, m, 18, 0)) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const tomorrowStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(tomorrow)
    const tomorrowMonthKey = tomorrowStr.slice(0, 7)
    const restockSnap = await adminDb.collection('restocks').doc(tomorrowMonthKey).get()
    const slots = restockSnap.exists ? (restockSnap.data()?.slots || {}) : {}
    const sentSnap = await adminDb.collection('rdvReminders').doc(tomorrowStr).get()
    const alreadySent = new Set<string>(sentSnap.exists ? (sentSnap.data()?.uids || []) : [])
    const newlySent: string[] = []

    for (const [key, slot] of Object.entries(slots as Record<string, any>)) {
      if (!key.startsWith(tomorrowStr + '_')) continue
      if (slot?.type !== 'deposante') continue
      if (slot?.acceptee !== true) continue
      const trigramme = (slot?.trigramme || '').toUpperCase()
      if (!trigramme) continue
      const depSnap = await adminDb.collection('deposante').where('trigramme', '==', trigramme).limit(1).get()
      if (depSnap.empty) continue
      const depDoc = depSnap.docs[0]
      const dep = depDoc.data() as any
      if (alreadySent.has(depDoc.id)) continue
      if (!dep.email) continue
      const creneau = key.slice(tomorrowStr.length + 1)
      const piecesIds: string[] = Array.isArray(slot?.pieceIds) ? slot.pieceIds : []
      const dateFr = new Date(tomorrowStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

      const piecesData: { sku: string; nom: string; imageUrl: string; categorie: string }[] = []
      for (const pid of piecesIds) {
        try {
          const ps = await adminDb.collection('produits').doc(pid).get()
          if (!ps.exists) continue
          const pd = ps.data() as any
          piecesData.push({
            sku: pd.sku || '',
            nom: (pd.nom || '').replace(`${pd.sku || ''} - `, ''),
            imageUrl: pd.imageUrl || pd.photos?.face || '',
            categorie: (pd.categorie || '').replace('DEP - ', ''),
          })
        } catch {}
      }

      const piecesHtml = piecesData.length > 0
        ? `<table cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr>${piecesData.map(p => `
            <td style="padding:6px;vertical-align:top;text-align:center;width:120px;">
              ${p.imageUrl ? `<img src="${p.imageUrl}" alt="" width="100" height="100" style="display:block;object-fit:cover;border:1px solid #eee;border-radius:6px;margin:0 auto 6px;" />` : ''}
              <div style="font-size:11px;font-weight:bold;color:#22209C;">${p.sku}</div>
              <div style="font-size:11px;color:#444;">${p.nom}</div>
              <div style="font-size:10px;color:#888;">${p.categorie}</div>
            </td>`).join('')}</tr></table>`
        : ''

      try {
        await sendMail({
          from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
          to: dep.email,
          subject: `Rappel — votre dépôt demain à ${creneau} 💙`,
          html: `
            <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
              <h1 style="color:#22209C;">À demain 💙</h1>
              <p>Bonjour ${dep.prenom || ''},</p>
              <p>Petit rappel : votre rendez-vous de dépôt est confirmé pour <strong>${dateFr} à ${creneau}</strong>, en boutique au 8 rue des Écouffes, 75004 Paris.</p>
              <p style="margin-top:16px;"><strong>🪪 Pensez à apporter votre pièce d'identité.</strong></p>
              <p style="margin-top:16px;"><strong>Vos ${piecesData.length} pièce${piecesData.length > 1 ? 's' : ''} à déposer :</strong></p>
              ${piecesHtml}
              <p style="margin-top:24px;">
                <a href="https://www.nouvellerive.eu/deposante/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Voir mon RDV</a>
              </p>
              <p style="font-size:12px;color:#888;margin-top:32px;">À demain en boutique 🌊</p>
            </div>
          `,
        })
        newlySent.push(depDoc.id)
      } catch (e: any) {
        console.error(`[cron/reminders] rappel déposante échoué ${depDoc.id}:`, e?.message)
      }
    }

    if (newlySent.length > 0) {
      await adminDb.collection('rdvReminders').doc(tomorrowStr).set({
        uids: Array.from(new Set([...Array.from(alreadySent), ...newlySent])),
      }, { merge: true })
      actions.push(`rappel-deposantes-${newlySent.length}`)
    }

    // Rappel J-1 chineuse — mail + push pour son restock du lendemain
    const sentChinSnap = await adminDb.collection('rdvReminders').doc(tomorrowStr).get()
    const alreadySentChin = new Set<string>(sentChinSnap.exists ? (sentChinSnap.data()?.chineuseUids || []) : [])
    const newlySentChin: string[] = []

    for (const [key, slot] of Object.entries(slots as Record<string, any>)) {
      if (!key.startsWith(tomorrowStr + '_')) continue
      if (slot?.type !== 'chineuse') continue
      if (!slot?.nom) continue
      const creneau = key.slice(tomorrowStr.length + 1)
      const chin = await findChineuse(slot.nom, slot.trigramme) as any
      if (!chin) continue
      if (chin.mailingRestockActif === false) continue
      const chinKey = (chin.authUid || chin.email || slot.nom) as string
      if (alreadySentChin.has(chinKey)) continue
      const dateFr = new Date(tomorrowStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

      // Compte les actions à prévoir, évaluées à la date du restock (demain)
      const triForCount = (slot.trigramme || chin.trigramme || '').toString().toUpperCase()
      const refDate = new Date(tomorrowStr + 'T12:00:00')
      const rawActions = await actionsChineuse(triForCount, refDate)
      // Petites séries : pas de cycle "faire tourner" (récupération/destock ni baisse),
      // aligné avec cycles=[] plus bas. On garde uniquement le restock ("amène X pièces").
      const isSmallBatch = chin.stockType === 'smallBatch'
      const aRecuperer = isSmallBatch ? [] : rawActions.aRecuperer
      const prixABaisser = isSmallBatch ? [] : rawActions.prixABaisser
      const stockActif = rawActions.stockActif
      const cible = typeof chin.cibleStock === 'number' ? chin.cibleStock : 0
      const aAmener = Math.max(0, cible - stockActif - aRecuperer.length)
      const renderPieces = (pieces: PieceInfo[]) => pieces.length === 0 ? '' : `
                <table cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr>${pieces.map(p => `
                  <td style="padding:6px;vertical-align:top;text-align:center;width:120px;">
                    ${p.imageUrl ? `<img src="${p.imageUrl}" alt="" width="100" height="100" style="display:block;object-fit:cover;border:1px solid #eee;border-radius:6px;margin:0 auto 6px;" />` : ''}
                    <div style="font-size:11px;font-weight:bold;color:#22209C;">${p.sku}</div>
                    <div style="font-size:11px;color:#444;">${p.nom}</div>
                    ${p.categorie ? `<div style="font-size:10px;color:#888;">${p.categorie}</div>` : ''}
                  </td>`).join('')}</tr></table>`
      const recapItems: string[] = []
      if (cible > 0 && aAmener > 0) recapItems.push(`📦 Amène au moins <strong>${aAmener} nouvelle${aAmener > 1 ? 's' : ''} pièce${aAmener > 1 ? 's' : ''}</strong>`)
      if (aRecuperer.length > 0) recapItems.push(`🚨 <strong>${aRecuperer.length} pièce${aRecuperer.length > 1 ? 's' : ''} à récupérer</strong>`)
      if (prixABaisser.length > 0) recapItems.push(`💸 <strong>${prixABaisser.length} pièce${prixABaisser.length > 1 ? 's' : ''} dont le prix doit être baissé</strong>`)
      const recapHtml = recapItems.length === 0 ? '' : `
                <p style="margin-top:20px;"><strong>Petit récap :</strong></p>
                <ul style="padding-left:20px;line-height:1.7;">
                  ${recapItems.map(i => `<li>${i}</li>`).join('')}
                </ul>`
      const detailsPiecesHtml = (aRecuperer.length > 0 || prixABaisser.length > 0) ? `
                ${aRecuperer.length > 0 ? `
                <p style="margin-top:16px;margin-bottom:4px;">🚨 Pièces à récupérer :</p>
                ${renderPieces(aRecuperer)}` : ''}
                ${prixABaisser.length > 0 ? `
                <p style="margin-top:16px;margin-bottom:4px;">💸 Prix à baisser :</p>
                ${renderPieces(prixABaisser)}` : ''}` : ''

      // Email
      const emails: string[] = Array.isArray(chin.emails) && chin.emails.length > 0 ? chin.emails : (chin.email ? [chin.email] : [])
      if (emails.length > 0) {
        try {
          await sendMail({
            from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
            to: emails,
            subject: `Rappel — ton restock demain à ${creneau} 💙`,
            html: `
              <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
                <h1 style="color:#22209C;">À demain 💙</h1>
                <p>Hello ${chin.prenom || chin.nom || ''},</p>
                <p>N'oublie pas ton restock demain <strong>${dateFr} à ${creneau}</strong>, en boutique au 8 rue des Écouffes, 75004 Paris. On a hâte de te voir !!! 💙</p>
                ${recapHtml}
                ${detailsPiecesHtml}
                <p style="margin-top:24px;"><strong>As-tu bien préparé ton restock ?</strong></p>
                <ul style="padding-left:20px;line-height:1.7;">
                  <li>produits créés dans l'app</li>
                  <li>photos détourées proprement et portés vérifiés</li>
                  <li>produits étiquetés avec prix et SKU</li>
                </ul>
                <p style="margin-top:20px;">Au fait les filles en surface organisent leur temps de travail et leurs pauses autour des restocks, donc si tu arrives avec plus de 10 mn de retard, pense à leur ramener un cookie !</p>
                <p style="margin-top:12px;">On attend tes pépites avec impatience ! 🌊</p>
                <p style="margin-top:24px;">
                  <a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Voir mon RDV</a>
                </p>
                <p style="font-size:12px;color:#888;margin-top:32px;">À demain 🌊</p>
              </div>
            `,
          }, [...aRecuperer, ...prixABaisser])
        } catch (e: any) {
          console.error(`[cron/reminders] rappel chineuse mail échoué ${chinKey}:`, e?.message)
        }
      }

      // Push
      if (chin.authUid) {
        await sendPushToOwner(chin.authUid, {
          title: `📦 Restock demain à ${creneau}`,
          body: `Rdv ${dateFr} en boutique 💙`,
          url: '/chineuse/calendrier',
          tag: `chineuse-restock-j1-${tomorrowStr}-${creneau}`,
        })
      }

      newlySentChin.push(chinKey)
    }

    if (newlySentChin.length > 0) {
      await adminDb.collection('rdvReminders').doc(tomorrowStr).set({
        chineuseUids: Array.from(new Set([...Array.from(alreadySentChin), ...newlySentChin])),
      }, { merge: true })
      actions.push(`rappel-chineuses-${newlySentChin.length}`)
    }
  }

  // 10h00 — rappels chineuses "faire tourner" + "récupérer"
  // Deux cycles parallèles, mêmes règles :
  // - orange : pièces sans prixBaisseLe, datePivot = dateReception + 2 mois (passage en "à baisser")
  // - rouge  : pièces avec prixBaisseLe, datePivot = prixBaisseLe + 1 mois (passage en "à récupérer")
  // Par cycle : J-10 / J-7 (push+mail "prends rdv" si pas de RDV dans la fenêtre, 1 envoi par pivot),
  // puis jour J (mail liste + push, relance 2j si pas de RDV dans 10j, notif/mail admin par chineuse).
  if (inWindow(h, m, 10, 0)) {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const twoMonthsAgo = new Date(today); twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2)
    const oneMonthAgo = new Date(today); oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1)
    const threeMonthsAgo = new Date(today); threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
    const daysBetween = (a: Date, b: Date) => Math.ceil((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24))

    // Index des RDV futurs (≤ 11 jours) par trigramme
    const futureRdvByTri: Record<string, Date[]> = {}
    const monthsToCheck = new Set<string>()
    for (let i = 0; i <= 11; i++) {
      const d = new Date(today); d.setDate(d.getDate() + i)
      monthsToCheck.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    }
    for (const mk of monthsToCheck) {
      const sn = await adminDb.collection('restocks').doc(mk).get()
      if (!sn.exists) continue
      const slots = (sn.data()?.slots || {}) as Record<string, any>
      for (const [key, slot] of Object.entries(slots)) {
        if (slot?.type !== 'chineuse') continue
        const dStr = key.split('_')[0]
        const slotDate = new Date(dStr + 'T12:00:00')
        if (slotDate < today) continue
        const tri = (slot.trigramme || '').toString().toUpperCase()
        if (!tri) continue
        ;(futureRdvByTri[tri] ||= []).push(slotDate)
      }
    }

    const toInfo = (p: any): PieceInfo => ({
      sku: p.sku || '',
      nom: (p.nom || '').replace(`${p.sku || ''} - `, ''),
      imageUrl: p.imageUrl || p.photos?.face || '',
      categorie: typeof p.categorie === 'object' ? (p.categorie?.label || '') : (p.categorie || ''),
      prix: p.prix,
      ancienPrix: p.ancienPrix,
    })

    type CycleKind = 'orange' | 'rouge'
    type CycleStage = 'jour-j' | 'j7' | 'j10'

    const piecesHtmlOf = (pieces: PieceInfo[]) => `<table cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr>${pieces.map(p => `
      <td style="padding:6px;vertical-align:top;text-align:center;width:120px;">
        ${p.imageUrl ? `<img src="${p.imageUrl}" alt="" width="100" height="100" style="display:block;object-fit:cover;border:1px solid #eee;border-radius:6px;margin:0 auto 6px;" />` : ''}
        <div style="font-size:11px;font-weight:bold;color:#22209C;">${p.sku}</div>
        <div style="font-size:11px;color:#444;">${p.nom}</div>
        ${typeof p.prix === 'number' ? `<div style="font-size:11px;color:#888;">${p.prix}€</div>` : ''}
      </td>`).join('')}</tr></table>`

    async function runCycle(opts: {
      kind: CycleKind
      stage: CycleStage
      pivotISO: string
      pieces: PieceInfo[]
      chin: any
      chinId: string
      tri: string
      rappels: any
    }): Promise<Record<string, any> | null> {
      const { kind, stage, pivotISO, pieces, chin, chinId, tri, rappels } = opts
      const prenom = chin.prenom || chin.nom || ''
      const nomCourt = chin.prenom || chin.nom || tri
      const emails: string[] = Array.isArray(chin.emails) && chin.emails.length > 0 ? chin.emails : (chin.email ? [chin.email] : [])

      // Cooldown / anti-spam
      const keyForPivot = kind === 'orange'
        ? (stage === 'j10' ? 'orangeJ10ForPivot' : stage === 'j7' ? 'orangeJ7ForPivot' : null)
        : (stage === 'j10' ? 'rougeJ10ForPivot' : stage === 'j7' ? 'rougeJ7ForPivot' : null)
      const keyForJourJ = kind === 'orange' ? 'orangeJourJSentAt' : 'rougeJourJSentAt'

      if (keyForPivot && rappels[keyForPivot] === pivotISO) return null
      if (stage === 'jour-j') {
        const lastSent = rappels[keyForJourJ]?.toDate?.() as Date | undefined
        if (lastSent && (today.getTime() - lastSent.getTime()) < 2 * 24 * 3600 * 1000) return null
      }

      // Textes
      let subject = ''
      let html = ''
      let pushTitle = ''
      let pushBody = ''
      let pushUrl = '/chineuse/calendrier'

      if (stage === 'j10' && kind === 'orange') {
        subject = `Tu nous amènes de nouvelles pépites ? 💙`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Tu nous amènes de nouvelles pépites ? 💙</h1>
            <p>Hello ${prenom},</p>
            <p>Certaines de tes pièces passent bientôt en « prix à baisser ». Il est temps de prendre rdv pour faire tourner ton stock 🌊</p>
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV</a></p>
          </div>`
        pushTitle = `🌊 Tu nous amènes des pépites ?`
        pushBody = `Il est temps de prendre rdv pour faire tourner ton stock`
      } else if (stage === 'j7' && kind === 'orange') {
        subject = `Plus que 7j pour prendre rdv ma vie ! 💙`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Plus que 7j ma vie ! ⏰</h1>
            <p>Hello ${prenom},</p>
            <p>Tes plus anciennes pièces vont passer en "à faire tourner" dans une semaine. Prends rdv au plus vite pour les renouveler 🌊</p>
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV</a></p>
          </div>`
        pushTitle = `⏰ Plus que 7j ma vie !`
        pushBody = `Prends rdv au plus vite pour faire tourner ton stock`
      } else if (stage === 'jour-j' && kind === 'orange') {
        subject = `Il est temps de baisser les prix 💸`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Il est temps de baisser les prix 💸</h1>
            <p>Hello ${prenom},</p>
            <p>Les ${pieces.length} pièce${pieces.length > 1 ? 's' : ''} ci-dessous ${pieces.length > 1 ? 'sont' : 'est'} en boutique depuis +2 mois (ou baissée${pieces.length > 1 ? 's' : ''} il y a +1 mois). Il est temps de baisser leur prix (ou de prendre rdv pour venir les chercher) 🌊</p>
            ${piecesHtmlOf(pieces)}
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/mes-produits" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Voir mes pièces</a></p>
          </div>`
        pushTitle = `💸 ${pieces.length} prix à baisser`
        pushBody = `Il est temps de faire tourner ton stock en boutique`
        pushUrl = '/chineuse/mes-produits'
      } else if (stage === 'j10' && kind === 'rouge') {
        subject = `Tes pièces baissées arrivent à échéance 💙`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Pense à venir chercher tes pièces 💙</h1>
            <p>Hello ${prenom},</p>
            <p>Plusieurs de tes pièces atteignent 3 mois en boutique et passent à "à récupérer" dans 10 jours. Prends rdv pour les emporter (et nous amener de nouvelles pépites en passant !) 🌊</p>
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV</a></p>
          </div>`
        pushTitle = `💙 Pense à venir chercher tes pièces`
        pushBody = `Tes pièces passent à "à récupérer" dans 10 jours`
      } else if (stage === 'j7' && kind === 'rouge') {
        subject = `Plus que 7j pour venir chercher tes pièces ma vie ! 💙`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Plus que 7j ma vie ! ⏰</h1>
            <p>Hello ${prenom},</p>
            <p>Tes pièces atteignent 3 mois en boutique et passent à "à récupérer" dans une semaine. Prends rdv au plus vite pour venir les chercher 🌊</p>
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV</a></p>
          </div>`
        pushTitle = `⏰ Plus que 7j pour venir chercher !`
        pushBody = `Prends rdv au plus vite pour récupérer tes pièces`
      } else {
        // jour-j rouge
        subject = `Il est temps de venir chercher tes pièces 💙`
        html = `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <h1 style="color:#22209C;">Il est temps de venir chercher tes pièces 💙</h1>
            <p>Hello ${prenom},</p>
            <p>Les ${pieces.length} pièce${pieces.length > 1 ? 's' : ''} ci-dessous ${pieces.length > 1 ? 'sont' : 'est'} en boutique depuis 3 mois et ${pieces.length > 1 ? 'doivent' : 'doit'} être récupérée${pieces.length > 1 ? 's' : ''}. Prends rdv pour les emporter 🌊</p>
            ${piecesHtmlOf(pieces)}
            <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV</a></p>
          </div>`
        pushTitle = `💙 ${pieces.length} pièce${pieces.length > 1 ? 's' : ''} à récupérer`
        pushBody = `Prends rdv pour venir les chercher en boutique`
      }

      // Mail chineuse
      if (emails.length > 0) {
        try {
          await sendMail({
            from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
            to: emails,
            subject,
            html,
          }, pieces)
        } catch (e: any) {
          console.error(`[cron/reminders] ${kind}-${stage} mail échoué ${chinId}:`, e?.message)
        }
      }

      // Push chineuse
      if (chin.authUid) {
        await sendPushToOwner(chin.authUid, {
          title: pushTitle,
          body: pushBody,
          url: pushUrl,
          tag: `chineuse-${kind}-${stage}-${chinId}-${dateStr}`,
        })
      }

      // Notif + mail admin uniquement pour le jour J
      if (stage === 'jour-j') {
        const verb = kind === 'orange' ? 'à baisser' : 'à récupérer'
        const intro = kind === 'orange' ? 'Mail "baisse de prix" envoyé' : 'Mail "récupération" envoyé'
        await sendPushToOwner('boutique', {
          title: `${kind === 'orange' ? '💸' : '💙'} ${pieces.length} ${kind === 'orange' ? 'prix' : 'pièces'} ${nomCourt} ${verb}`,
          body: `${intro} à la chineuse — relance dans 2j si rien ne bouge`,
          url: '/admin/nos-produits',
          tag: `admin-${kind}-jour-j-${chinId}-${dateStr}`,
        })
        // Plus de mail admin direct : l'owner voit tout dans le mail récap.
      }

      actions.push(`chineuse-${kind}-${stage}-${chinId}`)

      if (stage === 'jour-j') return { [keyForJourJ]: FieldValue.serverTimestamp() }
      if (keyForPivot) return { [keyForPivot]: pivotISO }
      return null
    }

    const chineusesSnap = await adminDb.collection('chineuse').get()
    for (const chinDoc of chineusesSnap.docs) {
      const chin = chinDoc.data() as any
      const tri = (chin.trigramme || '').toString().toUpperCase()
      if (!tri) continue
      // Chineuse en pause : aucun mail/push automatique
      if (chin.mailingRestockActif === false) continue
      // Petites séries : pas de cycle "faire tourner" (normal qu'elles gardent les refs longtemps),
      // mais le mail "stock bas" reste actif (cf. bloc plus bas)
      const isSmallBatch = chin.stockType === 'smallBatch'

      // Charger les produits actifs une seule fois et trier par cycle
      const prodsSnap = await adminDb.collection('produits').where('trigramme', '==', tri).get()
      let dateMinCreated: Date | null = null
      let dateMinBaisse: Date | null = null
      const piecesOranges: PieceInfo[] = []
      const piecesRouges: PieceInfo[] = []
      const piecesUnMois: PieceInfo[] = []
      const recepUnMois: Date[] = []
      let maxRecepUnMois: Date | null = null
      let stockActif = 0
      let dateLastRestock: Date | null = null
      type VenteInfo = { sku: string; nom: string; imageUrl: string; prix: number; dateVente: Date }
      const toutesVentes: VenteInfo[] = []
      for (const d of prodsSnap.docs) {
        const p = d.data() as any
        // Collecter toutes les ventes ; on filtrera par "depuis le dernier restock" après la boucle
        if (p.vendu === true || p.statut === 'vendu') {
          const dv = p.dateVente?.toDate?.()
          if (dv instanceof Date) {
            toutesVentes.push({
              sku: p.sku || '',
              nom: (p.nom || '').replace(`${p.sku || ''} - `, ''),
              imageUrl: p.imageUrl || p.photos?.face || '',
              prix: p.prixVenteReel || p.prix || 0,
              dateVente: dv,
            })
          }
          continue
        }
        if (p.statut === 'supprime' || p.statut === 'retour') continue
        if (p.statutRecuperation === 'aRecuperer') continue
        if (p.recu === true) {
          stockActif++
          const dr = p.dateReception?.toDate?.()
          if (dr instanceof Date && (!dateLastRestock || dr > dateLastRestock)) dateLastRestock = dr
        }
        // Cycle : cf. lib/cycleBaisse. Pivots = date de bascule la plus proche.
        const recep = p.dateReception?.toDate?.()
        if (!(recep instanceof Date)) continue
        const etat = etatCycle(recep, p.prixBaisseLe, today)
        const pr = pivotRouge(recep)
        if (pr && (!dateMinBaisse || pr < dateMinBaisse)) dateMinBaisse = pr
        if (etat === 'red') { piecesRouges.push(toInfo(p)); continue }
        const po = pivotOrange(recep, p.prixBaisseLe)
        if (po && (!dateMinCreated || po < dateMinCreated)) dateMinCreated = po
        if (etat === 'orange') { piecesOranges.push(toInfo(p)); continue }
        // Info 1 mois : jamais baissé, entre 1 et 2 mois de présence
        if (!p.prixBaisseLe && p.recu === true && recep < oneMonthAgo && recep >= twoMonthsAgo) {
          piecesUnMois.push(toInfo(p))
          if (!maxRecepUnMois || recep > maxRecepUnMois) maxRecepUnMois = recep
          recepUnMois.push(recep)
        }
      }
      // Ventes depuis le dernier restock (fallback 30j si jamais reçu)
      const cutoff30j = new Date(today); cutoff30j.setDate(cutoff30j.getDate() - 30)
      const ventesCutoff = dateLastRestock || cutoff30j
      const ventesDepuisRestock = toutesVentes.filter(v => v.dateVente >= ventesCutoff)
      ventesDepuisRestock.sort((a, b) => b.dateVente.getTime() - a.dateVente.getTime())
      const ventesCount = ventesDepuisRestock.length
      const top3 = ventesDepuisRestock.slice(0, 3)

      const rdvs = futureRdvByTri[tri] || []
      const hasRdvWithinDays = (n: number) => rdvs.some(r => {
        const days = daysBetween(r, today)
        return days >= 0 && days <= n
      })

      const rappelsDoc = await adminDb.collection('rappelsChineuse').doc(chinDoc.id).get()
      const rappels = rappelsDoc.exists ? (rappelsDoc.data() as any) : {}
      const updates: Record<string, any> = {}

      const cycles: Array<{ kind: CycleKind; dateMin: Date | null; offsetMonths: number; pieces: PieceInfo[] }> = isSmallBatch
        ? []
        : [
          // dateMin = pivot déjà calculé (lib/cycleBaisse) → offset 0
          { kind: 'orange', dateMin: dateMinCreated, offsetMonths: 0, pieces: piecesOranges },
          { kind: 'rouge', dateMin: dateMinBaisse, offsetMonths: 0, pieces: piecesRouges },
        ]

      // Phase 1 : identifier les stages candidats pour chaque cycle
      type Candidate = { cyc: typeof cycles[number]; stage: CycleStage; pivotISO: string }
      const candidates: Candidate[] = []
      for (const cyc of cycles) {
        if (!cyc.dateMin) continue
        const datePivot = new Date(cyc.dateMin); datePivot.setMonth(datePivot.getMonth() + cyc.offsetMonths)
        const daysToPivot = daysBetween(datePivot, today)
        let stage: CycleStage | null = null
        if (cyc.pieces.length > 0) stage = 'jour-j'
        else if (daysToPivot >= 1 && daysToPivot <= 7) stage = 'j7'
        else if (daysToPivot >= 8 && daysToPivot <= 10) stage = 'j10'
        if (!stage) continue

        const rdvWindow = stage === 'j7' ? 7 : 10
        if (hasRdvWithinDays(rdvWindow)) continue

        const pivotISO = `${datePivot.getFullYear()}-${String(datePivot.getMonth() + 1).padStart(2, '0')}-${String(datePivot.getDate()).padStart(2, '0')}`
        candidates.push({ cyc, stage, pivotISO })
      }

      // Phase 2 : envoyer tous les "jour-j" (orange et rouge peuvent coexister, c'est légitime)
      for (const c of candidates.filter(c => c.stage === 'jour-j')) {
        const update = await runCycle({
          kind: c.cyc.kind,
          stage: c.stage,
          pivotISO: c.pivotISO,
          pieces: c.cyc.pieces,
          chin,
          chinId: chinDoc.id,
          tri,
          rappels: { ...rappels, ...updates },
        })
        if (update) Object.assign(updates, update)
      }

      // Phase 3 : 1 seul rappel "prends rdv" par exécution
      // Priorité : J-10 d'abord (s'il est candidat) — J-7 ne tourne jamais en même temps.
      // À stage égal : rouge > orange (urgent côté action).
      const rdvCands = candidates.filter(c => c.stage === 'j7' || c.stage === 'j10')
      if (rdvCands.length > 0) {
        rdvCands.sort((a, b) => {
          if (a.stage !== b.stage) return a.stage === 'j10' ? -1 : 1
          return a.cyc.kind === 'rouge' ? -1 : 1
        })
        const c = rdvCands[0]
        const update = await runCycle({
          kind: c.cyc.kind,
          stage: c.stage,
          pivotISO: c.pivotISO,
          pieces: c.cyc.pieces,
          chin,
          chinId: chinDoc.id,
          tri,
          rappels: { ...rappels, ...updates },
        })
        if (update) Object.assign(updates, update)
      }

      // Info 1 mois : « tes pièces sont en boutique depuis 1 mois, tu peux baisser maintenant
      // ou attendre encore un mois ». 1 envoi par lot de réception (watermark unMoisLastReception).
      const unMoisWatermark = rappels.unMoisLastReception?.toDate?.() as Date | undefined
      const unMoisNew = isSmallBatch ? [] : piecesUnMois.filter((_, i) => !unMoisWatermark || recepUnMois[i] > unMoisWatermark)
      if (unMoisNew.length > 0 && maxRecepUnMois) {
        const prenom = chin.prenom || chin.nom || ''
        const emails: string[] = Array.isArray(chin.emails) && chin.emails.length > 0 ? chin.emails : (chin.email ? [chin.email] : [])
        const n = unMoisNew.length
        const skus = unMoisNew.map(p => p.sku).filter(Boolean).join(', ')
        if (emails.length > 0) {
          try {
            await sendMail({
              from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
              to: emails,
              subject: `Tes pièces sont en boutique depuis 1 mois 💙`,
              html: `
                <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
                  <h1 style="color:#22209C;">Déjà 1 mois en boutique 💙</h1>
                  <p>Hello ${prenom},</p>
                  <p>Ça fait un mois que ${n > 1 ? `les pièces ${skus} sont` : `la pièce ${skus} est`} en boutique. Tu peux baisser ${n > 1 ? 'leur' : 'son'} prix dès maintenant ou attendre encore un mois 🌊</p>
                  ${piecesHtmlOf(unMoisNew)}
                  <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/mes-produits" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Voir mes pièces</a></p>
                </div>`,
            }, unMoisNew)
          } catch (e: any) {
            console.error(`[cron/reminders] un-mois mail échoué ${chinDoc.id}:`, e?.message)
          }
        }
        if (chin.authUid) {
          await sendPushToOwner(chin.authUid, {
            title: `💙 ${n} pièce${n > 1 ? 's' : ''} en boutique depuis 1 mois`,
            body: `Tu peux baisser le prix maintenant ou attendre encore un mois`,
            url: '/chineuse/mes-produits',
            tag: `chineuse-un-mois-${chinDoc.id}-${dateStr}`,
          })
        }
        updates.unMoisLastReception = maxRecepUnMois
        actions.push(`chineuse-un-mois-${chinDoc.id}`)
      }

      // Stock bas : nb pièces en boutique < cibleStock * 0.8 + pas de RDV dans 10j
      // Cooldown 7j pour ne pas spammer. Cible 0 = désactivé.
      const cible = typeof chin.cibleStock === 'number' ? chin.cibleStock : 0
      if (cible > 0 && stockActif < cible * 0.8 && !hasRdvWithinDays(10)) {
        const stockBasLastSent = (rappels.stockBasSentAt?.toDate?.() as Date | undefined)
        const cooldownOK = !stockBasLastSent || (today.getTime() - stockBasLastSent.getTime()) >= 7 * 24 * 3600 * 1000
        if (cooldownOK) {
          const prenom = chin.prenom || chin.nom || ''
          const nomCourt = chin.prenom || chin.nom || tri
          const manquantes = cible - stockActif
          const pct = Math.round((1 - stockActif / cible) * 100)
          const emails: string[] = Array.isArray(chin.emails) && chin.emails.length > 0 ? chin.emails : (chin.email ? [chin.email] : [])

          const top3Html = top3.length === 0 ? '' : `
            <p style="margin-top:24px;"><strong>Tes ${top3.length > 1 ? `${top3.length} dernières` : 'dernière'} ventes :</strong></p>
            <table cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr>${top3.map(v => `
              <td style="padding:6px;vertical-align:top;text-align:center;width:120px;">
                ${v.imageUrl ? `<img src="${v.imageUrl}" alt="" width="100" height="100" style="display:block;object-fit:cover;border:1px solid #eee;border-radius:6px;margin:0 auto 6px;" />` : ''}
                <div style="font-size:11px;font-weight:bold;color:#22209C;">${v.sku}</div>
                <div style="font-size:11px;color:#444;">${v.nom}</div>
                ${v.prix > 0 ? `<div style="font-size:11px;color:#888;">${v.prix}€</div>` : ''}
              </td>`).join('')}</tr></table>`
          const manquantesText = manquantes > 0
            ? `Amène-nous <strong>${manquantes} nouvelle${manquantes > 1 ? 's' : ''} pépite${manquantes > 1 ? 's' : ''}</strong> pour remplir le portant !`
            : `Time to restock !`

          if (emails.length > 0) {
            try {
              await sendMail({
                from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
                to: emails,
                subject: ventesCount > 0
                  ? `WOUAOU t'as vendu ${ventesCount} pièce${ventesCount > 1 ? 's' : ''}, time to restock 🌊`
                  : `Viens nous amener tes pépites ma vie 🌊`,
                html: `
                  <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
                    <h1 style="color:#22209C;">${ventesCount > 0 ? `WOUAOU bravo ${prenom} 🦾` : `Viens nous amener tes pépites 🌊`}</h1>
                    <p>Hello ${prenom},</p>
                    ${ventesCount > 0
                      ? `<p>Tu as vendu <strong>${ventesCount} pièce${ventesCount > 1 ? 's' : ''}</strong> depuis ton dernier restock, c'est ouf 💙</p>`
                      : ''}
                    <p>Il te reste <strong>${stockActif} pièce${stockActif > 1 ? 's' : ''}</strong> en boutique (cible : ${cible}). ${manquantesText}</p>
                    ${top3Html}
                    <p style="margin-top:24px;font-size:13px;color:#666;">Pour info, tu peux consulter tes best sellers et tes stats sur ta <a href="https://www.nouvellerive.eu/chineuse/performance" style="color:#22209C;font-weight:bold;">page performance</a> 🌊</p>
                    <p style="margin-top:24px;"><a href="https://www.nouvellerive.eu/chineuse/calendrier" style="display:inline-block;background:#22209C;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;">Prendre RDV restock</a></p>
                  </div>`,
              })
            } catch (e: any) {
              console.error(`[cron/reminders] stock-bas mail échoué ${chinDoc.id}:`, e?.message)
            }
          }

          if (chin.authUid) {
            await sendPushToOwner(chin.authUid, {
              title: `🌊 Viens nous amener tes pépites`,
              body: `Il te reste ${stockActif} pièces en boutique (cible ${cible})`,
              url: '/chineuse/calendrier',
              tag: `chineuse-stock-bas-${chinDoc.id}-${dateStr}`,
            })
          }

          // Notif + mail admin
          await sendPushToOwner('boutique', {
            title: `📉 Stock ${nomCourt} bas`,
            body: `${stockActif} pièces (cible ${cible}, -${pct}%) — il en manque ${manquantes}`,
            url: '/admin/selectionneuses',
            tag: `admin-stock-bas-${chinDoc.id}-${dateStr}`,
          })
          try {
            await sendMail({
              from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
              to: 'nouvelleriveparis@gmail.com',
              subject: `Stock ${nomCourt} bas : ${stockActif}/${cible} (-${pct}%)`,
              html: `<p>Stock ${nomCourt} bas : <strong>${stockActif} pièces en boutique</strong> (cible ${cible}, manque ${manquantes}). Mail "viens restocker" envoyé à la chineuse, relance dans 7j si rien ne bouge.</p>`,
            })
          } catch {}

          updates.stockBasSentAt = FieldValue.serverTimestamp()
          actions.push(`chineuse-stock-bas-${chinDoc.id}`)
        }
      }

      if (Object.keys(updates).length > 0) {
        await adminDb.collection('rappelsChineuse').doc(chinDoc.id).set(updates, { merge: true })
      }
    }
  }

  // Publication auto du contenu réseaux — 1×/heure pile (minute 0-4), gratuit.
  // Réutilise le même "posteur" (lib/reseauxPublish → igWeekly), aucun cron dédié.
  if (m <= 4) {
    try {
      const r = await publishDueReseaux()
      if (r?.published) actions.push(`reseaux-publie-${r.chronique}`)
    } catch (err) {
      console.error('publishDueReseaux (from reminders) failed:', err)
    }
  }

  // 11h00 — rappel-veille par mail : la fille dont la chronique tombe DEMAIN.
  // Mail individuel (Resend), gratuit, direct dans sa boîte perso.
  // Fenêtre serrée (11:00–11:04) : inWindow(±4) attrapait 2 ticks du cron → doublon.
  if (h === 11 && m <= 4) {
    const [ty, tm, td] = dateStr.split('-').map(Number)
    const tomorrowDow = (new Date(ty, tm - 1, td, 12).getDay() + 1) % 7
    const chroniquesDemain = CHRONIQUES_RESEAUX.filter((x) => x.day === tomorrowDow)
    // Email + toggle mailing depuis /admin/vendeuses (par prénom), fallback config.
    const vendSnapMail = await adminDb.collection('vendeuses').get()
    const vendByPrenom = new Map<string, any>()
    vendSnapMail.docs.forEach((d) => vendByPrenom.set(normPrenom((d.data() as any).prenom || ''), d.data()))
    for (const c of chroniquesDemain) {
      const v = vendByPrenom.get(normPrenom(c.responsable))
      if (v && v.mailingActif === false) continue // mailing désactivé pour cette fille
      const email = ((v?.email || c.email) || '').trim()
      if (!email) continue
      try {
        await sendMail({
          from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
          to: email,
          subject: `Demain c'est « ${c.titre} » 🌊`,
          html: `
            <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000; line-height:1.5;">
              <p>Coucou ${c.responsable} 💙</p>
              <p>Demain on doit tourner <strong>${c.titre}</strong> !! Je te le rappelle au cas où tu voudrais préparer quelque chose 🎬</p>
              <p>Blue goddess 🌊💙</p>
            </div>`,
        })
        actions.push(`veille-mail-${c.key}`)
      } catch (err) {
        console.error(`veille-mail ${c.key} failed:`, err)
      }
    }
  }

  // 14h00 — rappel contenu réseaux aux vendeuses présentes en retard (< 2 d'avance)
  // Push sur le tel boutique. Réutilise planning + vendeuses + sendPushToOwner.
  if (inWindow(h, m, 14, 0)) {
    const planningSnap = await adminDb.collection('planning').doc(monthKey).get()
    const slots = planningSnap.exists ? (planningSnap.data()?.slots || {}) : {}
    const presentes = new Set<string>()
    for (const s of ['11-17', '12-20']) {
      const vid = slots[`${dateStr}_${s}`]
      if (vid) presentes.add(vid)
    }
    if (presentes.size > 0) {
      const vendSnap = await adminDb.collection('vendeuses').get()
      const prenomById = new Map<string, string>()
      vendSnap.docs.forEach((d) => prenomById.set(d.id, (d.data() as any).prenom || ''))

      for (const vid of presentes) {
        const prenom = prenomById.get(vid) || ''
        const chroniques = CHRONIQUES_RESEAUX.filter((c) => normPrenom(c.responsable) === normPrenom(prenom))
        for (const c of chroniques) {
          const prets = await nbContenusPrets(c.key, c.day)
          if (prets >= 2) continue
          await sendPushToOwner('boutique', {
            title: `🌊 Ton contenu « ${c.titre} »`,
            body: `${prenom}, profite d'être là pour préparer tes vidéos : plus que ${prets} d'avance. Onglet Réseaux 💙`,
            url: '/vendeuse/reseaux',
            tag: `contenu-${c.key}-${dateStr}`,
          })
          actions.push(`rappel-contenu-${c.key}`)
        }
      }
    }
  }

  // MERCI — ~10 jours après une commande site : mail de remerciement + bon -10 % « PRÉNOM10 » (1 mois, nominatif).
  // Une fois par heure (premier tick de l'heure) ; lecture bornée aux commandes passées il y a 10 à 11 jours.
  if (new Date().getMinutes() < 5) {
    try {
      const maintenant = Date.now()
      const de = new Date(maintenant - 11 * 24 * 3600 * 1000)
      const a = new Date(maintenant - 10 * 24 * 3600 * 1000)
      const snapC = await adminDb.collection('commandes').where('dateCommande', '>=', de).where('dateCommande', '<=', a).limit(200).get()
      const parEmail = new Map<string, { prenom: string; paysCode?: string; refs: any[] }>()
      for (const doc of snapC.docs) {
        const c = doc.data() as any
        if (c.merciSentAt) continue
        const email = String(c.client?.email || '').trim().toLowerCase()
        if (!email) continue
        const e = parEmail.get(email) || { prenom: c.client?.prenom || '', paysCode: c.adresse?.paysCode, refs: [] as any[] }
        e.refs.push(doc.ref)
        parEmail.set(email, e)
      }
      for (const [email, e] of parEmail) {
        const { code, expiresAt } = await creerBonFidelite(email, e.prenom)
        const r = await sendMerci({ email, prenom: e.prenom, code, expire: expiresAt, lang: langFromPays(e.paysCode) })
        if (!(r as any).success) continue
        await Promise.all(e.refs.map(ref => ref.update({ merciSentAt: FieldValue.serverTimestamp() })))
        await bumpBonStat('envoyes')
        actions.push(`merci-${email}`)
      }
    } catch (e: any) {
      console.error('[cron/reminders] merci KO:', e?.message)
    }
  }

  // Panier oublié — relance ~1h puis ~24h. NON gated par l'heure : tourne à chaque
  // tick du cron 5 min. Collection volontairement petite (doc supprimé au paiement
  // ou après 26h), donc getDocs borné à 100 reste négligeable côté coûts.
  // Règle : on revérifie la dispo de CHAQUE pièce au moment de l'envoi — jamais de
  // relance sur une pièce vendue/récupérée entre-temps.
  try {
    const now = Date.now()
    const H1 = 60 * 60 * 1000
    const H24 = 24 * H1
    const D7 = 7 * H24
    const D8 = 8 * H24
    const snap = await adminDb.collection('paniersEnAttente').limit(100).get()
    const chineusesLite = snap.empty ? [] : await getChineusesLiteCached().catch(() => [])
    // Un checkout abandonné prime sur le panier « visiteur connu » (e_…) du même email → jamais 2 relances
    const emailsCheckout = new Set(snap.docs.filter(x => !x.id.startsWith('e_')).map(x => x.data().email))
    for (const doc of snap.docs) {
      const d = doc.data() as any
      if (d.paye === true) { await doc.ref.delete(); continue }
      if (doc.id.startsWith('e_') && emailsCheckout.has(d.email)) { await doc.ref.delete(); continue }
      const created = d.createdAt?.toDate?.()?.getTime?.()
      if (!created) continue
      const age = now - created
      // 3 relances : ~1 h (complète), ~24 h (simple), ~7 j (-10 % sur ses pièces). Nettoyage après 8 j.
      if (age > D8) { await doc.ref.delete(); continue }

      let relance: 1 | 2 | 3 | null = null
      if (age >= D7 && !d.relance3SentAt) relance = 3
      else if (age >= H24 && age < D7 && !d.relance2SentAt) relance = 2
      else if (age >= H1 && age < H24 && !d.relance1SentAt) relance = 1
      if (!relance) continue

      // Revérif dispo au moment de l'envoi
      const articles = Array.isArray(d.articles) ? d.articles : []
      const dispo: { id: string; sku: string; nom: string; marque: string | null; prix: number; prixAvant?: number; remisePct?: number; image: string | null; url: string; createur?: string; accroche?: string; description?: string; maison?: boolean; trigramme?: string }[] = []
      for (const a of articles) {
        if (!a?.id) continue
        const ps = await adminDb.collection('produits').doc(a.id).get()
        if (!ps.exists) continue
        const p = ps.data() as any
        if (p.vendu === true) continue
        if (p.statut === 'vendu' || p.statut === 'supprime' || p.statut === 'retour') continue
        if (p.statutRecuperation) continue
        if ((p.quantite == null ? 1 : p.quantite) <= 0) continue
        dispo.push({
          id: a.id,
          sku: String(p.sku || '').toUpperCase(),
          nom: nomCompletPiece(p, a.nom),
          marque: p.marque || null,
          ...prixMail({ prix: p.prix ?? a.prix, remiseBlackWeek: p.remiseBlackWeek }),
          image: (p.imageUrls && p.imageUrls[0]) || a.image || p.imageUrl || p.photos?.face || null,
          url: `https://www.nouvellerive.eu/${buildProduitSlug({ id: a.id, ...p })}#titre`,
          ...createurDe(p, chineusesLite),
        })
      }
      // Plus rien de dispo → pas de mail, on nettoie.
      if (dispo.length === 0) { await doc.ref.delete(); continue }

      // J+7 : code -10 % ciblé sur ses pièces encore dispo et pas déjà remisées (financé par NR)
      let code: string | undefined
      let codeExpire: Date | undefined
      let piecesMail = dispo
      if (relance === 3) {
        piecesMail = dispo.filter(x => !x.remisePct && x.sku)
        if (piecesMail.length === 0) { await doc.ref.delete(); continue }
        code = `MERCI10${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        codeExpire = new Date(Date.now() + 7 * H24)
        await adminDb.collection('codesPromoArticles').doc(code).set({
          remisePct: 10, skus: piecesMail.map(x => x.sku), actif: true,
          expiresAt: codeExpire, source: 'panier-oublie-j7', email: d.email, createdAt: new Date(),
        })
      }
      await sendRelancePanier({
        email: d.email,
        prenom: d.prenom || '',
        pieces: piecesMail.filter(x => x.image).map(x => ({ nom: x.nom, marque: x.marque, prix: x.prix, prixAvant: x.prixAvant, remisePct: x.remisePct, image: x.image as string, url: x.url, createur: x.createur, accroche: x.accroche, description: x.description, maison: x.maison, trigramme: x.trigramme })),
        relance,
        lang: d.lang || langFromPays(d.paysCode),
        code,
        codeExpire,
      })
      // Compteur pour la page Performance du site (doc journalier backstage_jours)
      await adminDb.collection('backstage_jours').doc(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }))
        .set({ relances: { [`r${relance}`]: FieldValue.increment(1) } }, { merge: true }).catch(() => {})
      if (relance === 3) { await doc.ref.delete() } else {
        await doc.ref.update(relance === 1
          ? { relance1SentAt: FieldValue.serverTimestamp() }
          : { relance2SentAt: FieldValue.serverTimestamp() })
      }
      actions.push(`panier-oublie-r${relance}-${doc.id}`)
    }
  } catch (e: any) {
    console.error('[cron/reminders] panier oublié KO:', e?.message)
  }

  // Récap : un seul mail à l'owner listant les mails partis dans ce run (gratuit).
  if (sentMails.length > 0) {
    try {
      await resend.emails.send({
        from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
        to: OWNER_EMAIL,
        subject: `📬 Récap — ${sentMails.length} mail${sentMails.length > 1 ? 's' : ''} envoyé${sentMails.length > 1 ? 's' : ''}`,
        html: `
          <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color:#000;">
            <p>Mails partis à ${h}:${String(m).padStart(2, '0')} :</p>
            ${sentMails.map(s => `
              <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid #eee;">
                <div><strong>${s.subject}</strong></div>
                <div style="font-size:12px;color:#888;">→ ${s.to}</div>
                ${s.pieces.length > 0 ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:13px;color:#444;">
                  ${s.pieces.map(p => `<li>${p.sku} — ${p.nom}${typeof p.prix === 'number' ? ` — ${p.prix}€` : ''}</li>`).join('')}
                </ul>` : ''}
              </div>`).join('')}
          </div>`,
      })
    } catch (err) {
      console.error('récap mail failed:', err)
    }
  }

  return NextResponse.json({ success: true, parisTime: `${h}:${String(m).padStart(2, '0')}`, dateStr, actions })
}
