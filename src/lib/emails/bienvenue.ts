// lib/emails/bienvenue.ts
// Mail de bienvenue « club NR » envoyé à l'inscription newsletter (pop-up) :
// logo, mot de bienvenue, 6 pièces (son panier si elle en a, sinon nos pièces fav),
// puis le code CLUBNR. Même module que les mails de commande (Resend, noreply, signature).
import { Resend } from 'resend'
import { SIGNATURE } from '@/lib/emails/commandes'
import { phrasePromo } from '@/lib/emails/promoPiece'

const resend = new Resend(process.env.RESEND_API_KEY)
const FROM = 'Nouvelle Rive <noreply@nouvellerive.eu>'
const BASE_URL = 'https://www.nouvellerive.eu'

export type PieceMail = { nom: string; marque?: string | null; prix: number; image: string; url: string; prixAvant?: number; remisePct?: number }

const pick = (lang: 'fr' | 'en', fr: string, en: string) => (lang === 'en' ? en : fr)
const prixFr = (n: number) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function grille(pieces: PieceMail[], fond: 'noir' | 'blanc' = 'noir') {
  const txt = fond === 'noir' ? '#fff' : '#000'
  const sous = fond === 'noir' ? '#aaa' : '#777'
  const carte = (p: PieceMail, largeur: string) => `
      <td width="${largeur}" valign="top" style="padding:8px;" ${largeur === '100%' ? 'colspan="2" align="center"' : ''}>
        <a href="${p.url}" style="text-decoration:none;color:${txt};display:block;${largeur === '100%' ? 'max-width:260px;margin:0 auto;' : ''}">
          <img src="${p.image}" alt="" width="240" style="display:block;width:100%;max-width:240px;height:auto;border:0;background:#fff;${largeur === '100%' ? 'margin:0 auto;' : ''}" />
          <p style="margin:10px 0 0 0;font-size:12px;line-height:1.5;color:${txt};text-align:center;">${esc(p.nom)}</p>
          ${p.marque ? `<p style="margin:2px 0 0 0;font-size:11px;color:${sous};text-align:center;text-transform:uppercase;letter-spacing:1px;">${esc(String(p.marque))}</p>` : ''}
          <p style="margin:6px 0 0 0;font-size:12px;color:${txt};text-align:center;">${p.prixAvant && p.prixAvant > p.prix ? `<span style="text-decoration:line-through;color:${sous};margin-right:6px;">${prixFr(p.prixAvant)}</span><strong>${prixFr(p.prix)}</strong> <span style="color:#0000FF;font-weight:700;">-${p.remisePct} %</span>` : prixFr(p.prix)}</p>
        </a>
      </td>`
  const lignes: string[] = []
  for (let i = 0; i < pieces.length; i += 2) {
    // Pièce seule sur sa ligne (1 pièce, ou nombre impair) → centrée
    lignes.push(pieces[i + 1] ? `<tr>${carte(pieces[i], '50%')}${carte(pieces[i + 1], '50%')}</tr>` : `<tr>${carte(pieces[i], '100%')}</tr>`)
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${lignes.join('')}</table>`
}

type ParamsBienvenue = { email: string; lang: 'fr' | 'en'; pieces: PieceMail[]; depuisPanier: boolean; lienDesinscription: string }

export function htmlBienvenueClub(params: ParamsBienvenue): string {
  const { lang, pieces, depuisPanier, lienDesinscription } = params
  const titrePieces = depuisPanier
    ? pick(lang, 'Les pièces qui vous ont tapé dans l’œil', 'The pieces that caught your eye')
    : pick(lang, 'Nos pièces préférées', 'Our favourite pieces')

  const html = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang,
            'Bienvenue dans le club NR. Nous sommes une boutique indépendante parisienne, women owned.<br>Nous sélectionnons des créatrices / curateurices vintage, upcycling, régénéré. Chaque pièce est unique et cruelty free.',
            'Welcome to the NR club. We are an independent Parisian boutique, women owned.<br>We select vintage, upcycling and regenerated designers / curators. Every piece is one of a kind and cruelty free.')}
        </p>
        <p style="margin:16px 0 32px 0;font-size:14px;line-height:1.8;">
          ${pick(lang,
            'Chaque membre du club est une nouvelle amie potentielle, nous espérons vous garder lontemps avec nous. Laissez nous vous présenter ce que nous faisons de mieux, et vous offrir un cadeau de bienvenue.',
            'Every club member is a potential new friend, and we hope to keep you with us for a long time. Let us show you what we do best, and give you a welcome gift.')}
        </p>
      </div>
      ${pieces.length ? `
      <div style="background:#000;padding:28px 24px;">
        <p style="margin:0 0 16px 0;font-size:15px;color:#fff;text-align:center;letter-spacing:1px;">${titrePieces}</p>
        ${grille(pieces.slice(0, 6))}
        ${phrasePromo(pieces.slice(0, 6), lang) ? `<p style="margin:16px 0 0 0;font-size:14px;line-height:1.7;font-weight:700;color:#fff;text-align:center;">${phrasePromo(pieces.slice(0, 6), lang)}</p>` : ''}
      </div>` : ''}
      <div style="padding:32px;text-align:center;">
        <p style="margin:0 0 14px 0;font-size:20px;letter-spacing:2px;">${pick(lang, 'VOTRE CADEAU', 'YOUR GIFT')}</p>
        <a href="${BASE_URL}" style="display:inline-block;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Profitez de -10 % avec le code CLUBNR', 'Enjoy 10% off with the code CLUBNR')}
        </a>
        <p style="margin:14px 0 0 0;font-size:11px;line-height:1.6;color:#777;">
          ${pick(lang,
            'Valable sur votre première commande en ligne, avec cette adresse email.<br>Non cumulable avec les pièces déjà remisées.',
            'Valid on your first online order, with this email address.<br>Not combinable with already discounted pieces.')}
        </p>
        <div style="text-align:left;padding:0 0 8px 0;">${SIGNATURE}</div>
        <p style="margin:16px 0 0 0;font-size:10px;color:#999;">
          ${pick(lang, 'Vous recevez ce mail car vous vous êtes inscrite au club NOUVELLE RIVE.', 'You are receiving this email because you joined the NOUVELLE RIVE club.')}
          <a href="${lienDesinscription}" style="color:#999;">${pick(lang, 'Se désinscrire', 'Unsubscribe')}</a>
        </p>
      </div>
    </div>
  </div>`
  return html
}

export async function sendBienvenueClub(params: ParamsBienvenue) {
  const { email, lang } = params
  const html = htmlBienvenueClub(params)
  try {
    await resend.emails.send({
      from: FROM,
      to: email,
      subject: pick(lang, '💙 Bienvenue dans le club NOUVELLE RIVE', '💙 Welcome to the NOUVELLE RIVE club'),
      html,
    })
    return { success: true }
  } catch (error) {
    console.error('[EMAIL] bienvenue club KO:', error)
    return { success: false, error }
  }
}
