// lib/emails/panier.ts
// Relances « panier oublié » (~1 h puis ~24 h, cron /api/cron/reminders), même DA que le mail club :
// logo, texte, pièces sur fond noir (nom complet, lien vers la fiche), bouton vers le panier, signature.
import { Resend } from 'resend'
import { SIGNATURE } from '@/lib/emails/commandes'
import { grille, type PieceMail } from '@/lib/emails/bienvenue'
import { phrasePromo } from '@/lib/emails/promoPiece'
import { LUXURY_BRANDS } from '@/lib/marquesLuxe'

const resend = new Resend(process.env.RESEND_API_KEY)
const FROM = 'Nouvelle Rive <noreply@nouvellerive.eu>'
const BASE_URL = 'https://www.nouvellerive.eu'
const pick = (lang: 'fr' | 'en', fr: string, en: string) => (lang === 'en' ? en : fr)

export type PiecePanier = PieceMail & { createur?: string; accroche?: string; description?: string; maison?: boolean; trigramme?: string }

// Type de chaque créatrice (aucun champ en base ne le dit) : vintage chiné, upcycling, ou création.
// À tenir à jour quand une créatrice arrive. Par défaut : chinée.
const UPCYCLING = new Set(['AGE', 'DISI', 'IP', 'MNU', 'MACH', 'MAS', 'STRC', 'SAL', 'TDO', 'TNAR', 'UPZ', 'MUS', 'OKA'])
const CREATION = new Set(['AE', 'PRX', 'BRI'])
function typeCreatrice(tri?: string): 'chinee' | 'upcy' | 'creation' {
  const t = (tri || '').toUpperCase()
  if (UPCYCLING.has(t)) return 'upcy'
  if (CREATION.has(t)) return 'creation'
  return 'chinee'
}

const ORDRES_FR = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième']
const ORDRES_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Une phrase par pièce : qui l'a chinée / créée, et son accroche (le détail « marque »).
function phrasePiece(p: PiecePanier, i: number, total: number, lang: 'fr' | 'en') {
  const accroche = ''
  const type = typeCreatrice(p.trigramme)
  // Pièce de luxe (marque de la liste luxe du site) → « sublime » au lieu de « canon »
  const marque = String(p.marque || '').toLowerCase()
  const luxe = !!marque && LUXURY_BRANDS.some((b: string) => marque.includes(String(b).toLowerCase()))
  if (lang === 'en') {
    const qui = p.maison || !p.createur ? 'selected by NOUVELLE RIVE'
      : type === 'upcy' ? `upcycled by ${esc(p.createur)}, an independent designer${accroche}`
      : type === 'creation' ? `created by ${esc(p.createur)}, an independent designer${accroche}`
      : `hand-picked by ${esc(p.createur)}, an independent vintage hunter${accroche}`
    return `${total === 1 ? 'It' : `The ${ORDRES_EN[i]} one`} is a ${luxe ? 'sublime' : 'stunning'} piece ${qui}.`
  }
  const qui = p.maison || !p.createur ? 'sélectionnée par NOUVELLE RIVE'
    : type === 'upcy' ? `upcyclée par ${esc(p.createur)}, créatrice indépendante${accroche}`
    : type === 'creation' ? `créée par ${esc(p.createur)}, créatrice indépendante${accroche}`
    : `chinée par ${esc(p.createur)}, chineuse indépendante${accroche}`
  return `${total === 1 ? 'C’est' : `La ${ORDRES_FR[i]} est`} une pièce ${luxe ? 'sublime' : 'canon'} ${qui}.`
}

export async function sendRelancePanier(params: {
  email: string
  prenom: string
  pieces: PiecePanier[]
  relance: 1 | 2 | 3
  lang?: 'fr' | 'en'
  code?: string
  codeExpire?: Date
}) {
  const { email, prenom, pieces, relance, lang = 'fr', code, codeExpire } = params
  if (pieces.length === 0) return { success: false, error: 'no pieces' }
  const une = pieces.length === 1
  const bonjour = prenom ? pick(lang, `Bonjour ${prenom}, merci pour ta visite !`, `Hello ${prenom}, thank you for your visit!`) : pick(lang, 'Bonjour, merci pour ta visite !', 'Hello, thank you for your visit!')
  const presentation = pick(lang,
    'Nous sommes NOUVELLE RIVE une boutique indépendante, parisienne et women owned. Nous sélectionnons des créateurices et curateurices vintage, upcycling, régénéré. Chaque pièce est unique et cruelty free.',
    'We are NOUVELLE RIVE, an independent Parisian boutique, women owned. We select vintage, upcycling and regenerated designers / curators. Every piece is one of a kind and cruelty free.')
  // Une phrase par pièce + la description complète de sa créatrice (texte de sa page)
  const details = pieces.slice(0, 6).map((p, i) => `
    <p style="margin:0 0 6px 0;font-size:14px;line-height:1.8;font-weight:700;">${phrasePiece(p, i, Math.min(pieces.length, 6), lang)}</p>
    ${p.description && !p.maison ? `<p style="margin:0 0 20px 0;font-size:13px;line-height:1.8;color:#333;">${esc(p.description)}</p>` : '<div style="height:14px"></div>'}`).join('')
  // Qui on soutient : créatrice (upcycling / création) ou curatrice (vintage), selon les marques du panier
  const types = pieces.slice(0, 6).filter(p => !p.maison && p.createur).map(p => typeCreatrice(p.trigramme))
  const crea = types.some(t => t !== 'chinee'), cura = types.some(t => t === 'chinee')
  const soutienFr = types.length === 0 ? 'tu soutiens une boutique indépendante'
    : types.length === 1 ? (crea ? 'tu soutiens cette jeune créatrice' : 'tu soutiens cette jeune curatrice')
    : crea && cura ? 'tu soutiens ces jeunes créatrices et curatrices'
    : crea ? 'tu soutiens ces jeunes créatrices' : 'tu soutiens ces jeunes curatrices'
  const soutienEn = types.length === 0 ? 'you support an independent boutique'
    : types.length === 1 ? (crea ? 'you support a young independent designer' : 'you support a young independent curator')
    : crea && cura ? 'you support young independent designers and curators'
    : crea ? 'you support young independent designers' : 'you support young independent curators'
  const fin = une
    ? pick(lang, `Ce trésor n’existe qu’en un exemplaire, alors s’il t’a tapé dans l’œil, c’est le moment. En choisissant cette pièce, ${soutienFr}, tu fais un petit geste pour la planète et un grand geste pour ta garde-robe.`,
                 `This treasure is one of a kind, so if it caught your eye, now is the time. By choosing this piece, ${soutienEn}, make a small gesture for the planet and a big one for your wardrobe.`)
    : pick(lang, `Ces trésors n’existent qu’en un exemplaire, alors s’ils t’ont tapé dans l’œil, c’est le moment. En choisissant ces pièces, ${soutienFr}, tu fais un petit geste pour la planète et un grand geste pour ta garde-robe.`,
                 `These treasures are one of a kind, so if they caught your eye, now is the time. By choosing these pieces, ${soutienEn}, make a small gesture for the planet and a big one for your wardrobe.`)

  // Relance du lendemain (~24 h) : mail simple
  const htmlSimple = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 24px 0;font-size:15px;line-height:1.8;">
          ${prenom ? pick(lang, `Bonjour ${prenom}, ton panier t’attend toujours.`, `Hello ${prenom}, your cart is still waiting for you.`) : pick(lang, 'Bonjour, ton panier t’attend toujours.', 'Hello, your cart is still waiting for you.')}
        </p>
      </div>
      <div style="padding:0 24px;">${grille(pieces.slice(0, 6), 'blanc')}</div>
      <div style="padding:24px 32px 32px 32px;text-align:center;">
        ${phrasePromo(pieces, lang) ? `<p style="margin:0 0 20px 0;font-size:14px;line-height:1.7;font-weight:700;color:#0000FF;">${phrasePromo(pieces, lang)}</p>` : ''}
        <a href="${BASE_URL}/panier" style="display:inline-block;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Retrouver mon panier', 'Back to my cart')}
        </a>
        <div style="text-align:left;">${SIGNATURE}</div>
      </div>
    </div>
  </div>`

  // Relance J+7 : -10 % sur ses pièces encore dispo (code ciblé à durée limitée)
  const finCode = codeExpire ? codeExpire.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : ''
  const htmlCode = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:15px;line-height:1.8;">
          ${prenom ? pick(lang, `Bonjour ${prenom},`, `Hello ${prenom},`) : pick(lang, 'Bonjour,', 'Hello,')}
        </p>
        <p style="margin:8px 0 24px 0;font-size:15px;line-height:1.8;">
          ${pick(lang,
            une ? 'ta pièce est toujours là, et on a pensé à toi : voici -10 % rien que sur elle.' : 'tes pièces sont toujours là, et on a pensé à toi : voici -10 % rien que sur elles.',
            une ? 'your piece is still here, and we thought of you: here is 10% off, just on it.' : 'your pieces are still here, and we thought of you: here is 10% off, just on them.')}
        </p>
      </div>
      <div style="padding:0 24px;">${grille(pieces.slice(0, 6), 'blanc')}</div>
      <div style="padding:24px 32px 32px 32px;text-align:center;">
        <div style="background:#0000FF;color:#fff;padding:22px 24px;">
          <p style="margin:0;font-size:16px;line-height:1.7;font-weight:700;color:#fff;">
            ${pick(lang, `-10 % avec le code ${code}`, `10% off with the code ${code}`)}
          </p>
          <p style="margin:6px 0 0 0;font-size:12px;line-height:1.6;color:#fff;">
            ${pick(lang, `Valable jusqu’au ${finCode} inclus, sur ${une ? 'cette pièce' : 'ces pièces'}. Non cumulable avec les pièces déjà remisées.`,
                         `Valid until ${finCode} included, on ${une ? 'this piece' : 'these pieces'}. Not combinable with already discounted pieces.`)}
          </p>
        </div>
        <a href="${BASE_URL}/panier" style="display:inline-block;margin-top:24px;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Retrouver mon panier', 'Back to my cart')}
        </a>
        <div style="text-align:left;">${SIGNATURE}</div>
      </div>
    </div>
  </div>`

  const html = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:14px;line-height:1.8;">${bonjour}</p>
        <p style="margin:12px 0 32px 0;font-size:14px;line-height:1.8;">${presentation}</p>
      </div>
      <div style="background:#fff;padding:8px 24px 8px 24px;border-top:1px solid #000;">
        <p style="margin:20px 0 16px 0;font-size:15px;color:#000;text-align:center;letter-spacing:1px;">
          ${pick(lang, 'Tu as ajouté à ton panier :', 'You added to your cart:')}
        </p>
        ${grille(pieces.slice(0, 6), 'blanc')}
      </div>
      <div style="padding:28px 32px 0 32px;text-align:center;">
        ${phrasePromo(pieces, lang) ? `<p style="margin:0 0 20px 0;font-size:15px;line-height:1.7;font-weight:700;color:#0000FF;">${phrasePromo(pieces, lang)}</p>` : ''}
        <div style="text-align:left;">${details}</div>
        <div style="margin:16px 0 0 0;background:#0000FF;color:#fff;padding:22px 24px;">
          <p style="margin:0;font-size:14px;line-height:1.8;font-weight:700;color:#fff;">${fin}</p>
        </div>
      </div>
      <div style="padding:32px;text-align:center;">
        <a href="${BASE_URL}/panier" style="display:inline-block;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Retrouver mon panier', 'Back to my cart')}
        </a>
        <p style="margin:14px 0 0 0;font-size:11px;line-height:1.6;color:#777;">
          ${pick(lang, 'Livraison offerte dès 150 € · Retrait gratuit en boutique, 8 rue des Écouffes', 'Free shipping over €150 · Free in-store pickup, 8 rue des Écouffes')}
        </p>
        <div style="text-align:left;">${SIGNATURE}</div>
      </div>
    </div>
  </div>`

  try {
    await resend.emails.send({
      from: FROM,
      to: email,
      subject: relance === 1
        ? pick(lang, une ? '💙 Votre pièce vous attend' : '💙 Vos pièces vous attendent', une ? '💙 Your piece is waiting' : '💙 Your pieces are waiting')
        : relance === 2
          ? pick(lang, '💙 Ton panier t’attend toujours', '💙 Your cart is still waiting')
          : pick(lang, '💙 -10 % sur ton panier, rien que pour toi', '💙 10% off your cart, just for you'),
      html: relance === 3 ? htmlCode : relance === 2 ? htmlSimple : html,
    })
    return { success: true }
  } catch (error) {
    console.error('[EMAIL] relance panier KO:', error)
    return { success: false, error }
  }
}
