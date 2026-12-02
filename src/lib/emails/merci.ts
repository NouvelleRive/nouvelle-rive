// lib/emails/merci.ts
// Mail MERCI envoyé ~10 jours après une commande sur le site, avec un bon -10 % nominatif « PRÉNOM10 »
// (verrouillé sur l'email, 1 mois, site uniquement — cf. lib/promoCodes). Même DA que les autres mails.
import { Resend } from 'resend'
import { SIGNATURE } from '@/lib/emails/commandes'

const resend = new Resend(process.env.RESEND_API_KEY)
const FROM = 'Nouvelle Rive <noreply@nouvellerive.eu>'
const BASE_URL = 'https://www.nouvellerive.eu'
const pick = (lang: 'fr' | 'en', fr: string, en: string) => (lang === 'en' ? en : fr)

export async function sendMerci(params: { email: string; prenom: string; code: string; expire: Date; lang?: 'fr' | 'en' }) {
  const { email, prenom, code, expire, lang = 'fr' } = params
  const fin = expire.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
  const html = `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 32px 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:15px;line-height:1.8;">
          ${prenom ? pick(lang, `Bonjour ${prenom}, merci pour ta commande !`, `Hello ${prenom}, thank you for your order!`) : pick(lang, 'Bonjour, merci pour ta commande !', 'Hello, thank you for your order!')}
        </p>
        <p style="margin:12px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang,
            'On espère que ta pièce te rend heureuse. En la choisissant, tu as soutenu une créatrice indépendante et fait un petit geste pour la planète.',
            'We hope your piece makes you happy. By choosing it, you supported an independent designer and made a small gesture for the planet.')}
        </p>
        <p style="margin:12px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang,
            'Nous sommes NOUVELLE RIVE une boutique indépendante, parisienne et women owned. Nous sélectionnons des créateurices et curateurices vintage, upcycling, régénéré. Chaque pièce est unique et cruelty free.',
            'We are NOUVELLE RIVE, an independent Parisian boutique, women owned. We select vintage, upcycling and regenerated designers and curators. Every piece is one of a kind and cruelty free.')}
        </p>
        <div style="margin:28px 0 0 0;background:#0000FF;color:#fff;padding:22px 24px;">
          <p style="margin:0;font-size:16px;line-height:1.7;font-weight:700;color:#fff;">
            ${pick(lang, `Pour te remercier : -10 % sur ta prochaine commande avec le code ${code}`, `To thank you: 10% off your next order with the code ${code}`)}
          </p>
          <p style="margin:6px 0 0 0;font-size:12px;line-height:1.6;color:#fff;">
            ${pick(lang, `Valable jusqu’au ${fin}, sur tout le site, avec cette adresse email.<br>Non cumulable avec les pièces déjà remisées.`,
                         `Valid until ${fin}, on the whole website, with this email address.<br>Not combinable with already discounted pieces.`)}
          </p>
        </div>
        <a href="${BASE_URL}/boutique" style="display:inline-block;margin-top:24px;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Voir les nouveautés', 'See new arrivals')}
        </a>
        <div style="text-align:left;">${SIGNATURE}</div>
      </div>
    </div>
  </div>`
  try {
    await resend.emails.send({
      from: FROM,
      to: email,
      subject: pick(lang, '💙 Merci ! Un petit cadeau pour toi', '💙 Thank you! A little gift for you'),
      html,
    })
    return { success: true }
  } catch (error) {
    console.error('[EMAIL] merci KO:', error)
    return { success: false, error }
  }
}
