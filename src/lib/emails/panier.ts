// lib/emails/panier.ts
// Relances « panier oublié » (~1 h puis ~24 h, cron /api/cron/reminders), même DA que le mail club :
// logo, texte, pièces sur fond noir (nom complet, lien vers la fiche), bouton vers le panier, signature.
import { Resend } from 'resend'
import { SIGNATURE } from '@/lib/emails/commandes'
import { grille, type PieceMail } from '@/lib/emails/bienvenue'

const resend = new Resend(process.env.RESEND_API_KEY)
const FROM = 'Nouvelle Rive <noreply@nouvellerive.eu>'
const BASE_URL = 'https://www.nouvellerive.eu'
const pick = (lang: 'fr' | 'en', fr: string, en: string) => (lang === 'en' ? en : fr)

export type PiecePanier = PieceMail & { createur?: string; accroche?: string; maison?: boolean; trigramme?: string }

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
  const accroche = p.accroche ? ` (${esc(p.accroche.charAt(0).toUpperCase() + p.accroche.slice(1).toLowerCase())})` : ''
  const type = typeCreatrice(p.trigramme)
  if (lang === 'en') {
    const qui = p.maison || !p.createur ? 'selected by NOUVELLE RIVE'
      : type === 'upcy' ? `upcycled by ${esc(p.createur)}, an independent designer${accroche}`
      : type === 'creation' ? `created by ${esc(p.createur)}, an independent designer${accroche}`
      : `hand-picked by ${esc(p.createur)}, an independent vintage hunter${accroche}`
    return `${total === 1 ? 'It' : `The ${ORDRES_EN[i]} one`} is a stunning piece ${qui}.`
  }
  const qui = p.maison || !p.createur ? 'sélectionnée par NOUVELLE RIVE'
    : type === 'upcy' ? `upcyclée par ${esc(p.createur)}, créatrice indépendante${accroche}`
    : type === 'creation' ? `créée par ${esc(p.createur)}, créatrice indépendante${accroche}`
    : `chinée par ${esc(p.createur)}, chineuse indépendante${accroche}`
  return `${total === 1 ? 'C’est' : `La ${ORDRES_FR[i]} est`} une pièce canon ${qui}.`
}

export async function sendRelancePanier(params: {
  email: string
  prenom: string
  pieces: PiecePanier[]
  relance: 1 | 2
  lang?: 'fr' | 'en'
}) {
  const { email, prenom, pieces, relance, lang = 'fr' } = params
  if (pieces.length === 0) return { success: false, error: 'no pieces' }
  const une = pieces.length === 1
  const bonjour = prenom ? pick(lang, `Bonjour ${prenom}, merci pour ta visite !`, `Hello ${prenom}, thank you for your visit!`) : pick(lang, 'Bonjour, merci pour ta visite !', 'Hello, thank you for your visit!')
  const presentation = pick(lang,
    'Nous sommes une boutique indépendante parisienne, women owned.<br>Nous sélectionnons des créatrices / curateurices vintage, upcycling, régénéré. Chaque pièce est unique et cruelty free. Nous sommes la solution la plus écologique, et la plus chic, après le nu.',
    'We are an independent Parisian boutique, women owned.<br>We select vintage, upcycling and regenerated designers / curators. Every piece is one of a kind and cruelty free. We are the most sustainable, and the most chic, option after going naked.')
  const details = pieces.slice(0, 6).map((p, i) => phrasePiece(p, i, Math.min(pieces.length, 6), lang)).join(' ')
  const fin = une
    ? pick(lang, 'Ce trésor n’existe qu’en un exemplaire, alors s’il t’a tapé dans l’œil, c’est le moment. En choisissant cette pièce, tu soutiens cette jeune créatrice / curatrice, tu fais un petit geste pour la planète et un grand geste pour ta garde-robe.',
                 'This treasure is one of a kind, so if it caught your eye, now is the time. By choosing this piece, you support a young independent designer / curator, make a small gesture for the planet and a big one for your wardrobe.')
    : pick(lang, 'Ces trésors n’existent qu’en un exemplaire, alors s’ils t’ont tapé dans l’œil, c’est le moment. En choisissant ces pièces, tu soutiens ces jeunes créatrices / curatrices, tu fais un petit geste pour la planète et un grand geste pour ta garde-robe.',
                 'These treasures are one of a kind, so if they caught your eye, now is the time. By choosing these pieces, you support young independent designers / curators, make a small gesture for the planet and a big one for your wardrobe.')

  const html = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:14px;line-height:1.8;">${bonjour}</p>
        <p style="margin:12px 0 32px 0;font-size:14px;line-height:1.8;">${presentation}</p>
      </div>
      <div style="background:#000;padding:28px 24px;">
        <p style="margin:0 0 16px 0;font-size:15px;color:#fff;text-align:center;letter-spacing:1px;">
          ${pick(lang, 'Tu as ajouté à ton panier :', 'You added to your cart:')}
        </p>
        ${grille(pieces.slice(0, 6))}
      </div>
      <div style="padding:28px 32px 0 32px;text-align:center;">
        <p style="margin:0;font-size:14px;line-height:1.8;">${details}</p>
        <p style="margin:12px 0 0 0;font-size:14px;line-height:1.8;font-weight:700;">${fin}</p>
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
        : pick(lang, une ? '🌊 Encore là, mais unique' : '🌊 Encore là, mais uniques', une ? '🌊 Still here, but one of a kind' : '🌊 Still here, but one of a kind'),
      html,
    })
    return { success: true }
  } catch (error) {
    console.error('[EMAIL] relance panier KO:', error)
    return { success: false, error }
  }
}
