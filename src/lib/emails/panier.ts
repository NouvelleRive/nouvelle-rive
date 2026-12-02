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

export async function sendRelancePanier(params: {
  email: string
  prenom: string
  pieces: PieceMail[]
  relance: 1 | 2
  lang?: 'fr' | 'en'
}) {
  const { email, prenom, pieces, relance, lang = 'fr' } = params
  if (pieces.length === 0) return { success: false, error: 'no pieces' }
  const une = pieces.length === 1
  const bonjour = prenom ? pick(lang, `Bonjour ${prenom},`, `Hello ${prenom},`) : pick(lang, 'Bonjour,', 'Hello,')
  const texte = relance === 1
    ? pick(lang,
        une ? 'Votre pièce vous attend toujours. Elle est unique : nous l’avons gardée de côté encore un peu, mais pas pour longtemps.'
            : 'Vos pièces vous attendent toujours. Elles sont uniques : nous les avons gardées de côté encore un peu, mais pas pour longtemps.',
        une ? 'Your piece is still waiting for you. It is one of a kind: we kept it aside a little longer, but not for long.'
            : 'Your pieces are still waiting for you. They are one of a kind: we kept them aside a little longer, but not for long.')
    : pick(lang,
        une ? 'Dernier petit mot : votre pièce est encore disponible, mais il n’en existe qu’une. Si elle vous plaît, c’est maintenant.'
            : 'Dernier petit mot : vos pièces sont encore disponibles, mais il n’en existe qu’une de chaque. Si elles vous plaisent, c’est maintenant.',
        une ? 'One last note: your piece is still available, but there is only one. If you love it, now is the time.'
            : 'One last note: your pieces are still available, but there is only one of each. If you love them, now is the time.')

  const html = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 0 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:14px;line-height:1.8;">${bonjour}</p>
        <p style="margin:12px 0 32px 0;font-size:14px;line-height:1.8;">${texte}</p>
      </div>
      <div style="background:#000;padding:28px 24px;">
        <p style="margin:0 0 16px 0;font-size:15px;color:#fff;text-align:center;letter-spacing:1px;">
          ${une ? pick(lang, 'Votre pièce', 'Your piece') : pick(lang, 'Vos pièces', 'Your pieces')}
        </p>
        ${grille(pieces.slice(0, 6))}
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
