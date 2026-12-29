// lib/emails/demandeCliente.ts
// Mail envoyé à une cliente quand une pièce correspondant à sa demande arrive en stock.
// Même DA que le mail MERCI. Lien « Je ne recherche plus cette pièce » en petit en bas.
import { Resend } from 'resend'
import { SIGNATURE } from '@/lib/emails/commandes'
import { buildProduitPath } from '@/lib/produitSlug'
import { formatPrix } from '@/lib/formatPrix'
import { type DemandeCliente, TYPES_DEMANDE } from '@/lib/demandesClients'

const BASE_URL = 'https://www.nouvellerive.eu'
const pick = (lang: 'fr' | 'en', fr: string, en: string) => (lang === 'en' ? en : fr)

export type PieceMail = { id: string; nom?: string; marque?: string; prix?: number; taille?: string; color?: string; categorie?: unknown; image?: string }

export function demandeLibelle(d: Pick<DemandeCliente, 'type' | 'marque' | 'couleur' | 'lang'>): string {
  const t = TYPES_DEMANDE.find(x => x.slug === d.type)
  const type = d.lang === 'en' ? (t?.labelEn || 'piece') : (t?.label.toLowerCase() || 'pièce')
  // FR : « pantalon Cavalli noir » / EN : « black Cavalli trousers »
  return (d.lang === 'en' ? [d.couleur, d.marque, type] : [type, d.marque, d.couleur]).filter(Boolean).join(' ')
}

export function mailDemandeHtml(demande: Pick<DemandeCliente, 'id' | 'token' | 'prenom' | 'type' | 'marque' | 'couleur' | 'lang'> & { tailles?: string[] }, pieces: PieceMail[]): string {
  const lang = demande.lang === 'en' ? 'en' : 'fr'
  const plusieurs = pieces.length > 1
  // « pile ta taille » seulement si la cliente a donné une taille (pas pour un sac, un collier…)
  const taille = demande.tailles?.length ? pick(lang, ', et pile ta taille !', ', and in your size!') : '.'
  const stopUrl = `${BASE_URL}/api/demandes-clients/stop?id=${encodeURIComponent(demande.id)}&t=${encodeURIComponent(demande.token)}`
  const cartes = pieces.map(p => {
    const url = `${BASE_URL}/${buildProduitPath(p as any)}`
    return `
      <a href="${url}" style="display:block;text-decoration:none;color:#000;margin:24px 0 0 0;">
        ${p.image ? `<img src="${p.image}" width="320" alt="" style="display:block;margin:0 auto;width:320px;max-width:100%;height:auto;border:0;" />` : ''}
        <p style="margin:12px 0 0 0;font-size:13px;letter-spacing:1px;text-transform:uppercase;font-weight:700;">${p.marque || ''}</p>
        <p style="margin:4px 0 0 0;font-size:14px;">${(p.nom || '').replace(/^[A-Z]{2,10}\d{0,4}\s*[-–]\s*/, '')}${p.taille ? ` — ${p.taille}` : ''}</p>
        <p style="margin:4px 0 0 0;font-size:14px;font-weight:700;">${formatPrix(p.prix)} €</p>
      </a>`
  }).join('')
  return `
  <div style="background:#f4f4f4;padding:24px 0;">
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#000;">
      <div style="padding:36px 32px 32px 32px;text-align:center;">
        <a href="${BASE_URL}" style="text-decoration:none;color:#000;font-size:26px;font-weight:700;letter-spacing:-0.5px;">NOUVELLE RIVE</a>
        <div style="border-top:1px solid #000;margin:24px 0 0 0;"></div>
        <p style="margin:32px 0 0 0;font-size:15px;line-height:1.8;">
          ${pick(lang, 'Tu te souviens de nous ? Ton vintage shop bleu préféré.', 'Remember us? Your favourite blue vintage shop.')}
        </p>
        <p style="margin:12px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang, 'Tu nous avais dit de chercher cette pépite pour toi', 'You asked us to hunt down this gem for you')} : <b>${demandeLibelle(demande)}</b>.
        </p>
        <p style="margin:12px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang,
            `Eh bien madame / monsieur est servi/e !<br>${plusieurs ? 'Voici les trésors qui viennent d’entrer' : 'Voici le trésor qui vient d’entrer'}${taille}`,
            `Well, your wish is our command!<br>${plusieurs ? 'Here are the treasures that just came in' : 'Here is the treasure that just came in'}${taille}`)}
        </p>
        ${cartes}
        <a href="${pieces[0] ? `${BASE_URL}/${buildProduitPath(pieces[0] as any)}` : BASE_URL}" style="display:inline-block;margin-top:28px;background:#000;color:#fff;padding:16px 28px;border-radius:10px;text-decoration:none;font-size:14px;letter-spacing:1px;">
          ${pick(lang, 'Voir la pièce', 'See the piece')}
        </a>
        <p style="margin:24px 0 0 0;font-size:14px;line-height:1.8;">
          ${pick(lang, 'Tu peux commander en ligne directement, ou bien venir nous voir en boutique,<br>8 rue des Écouffes 💙', 'You can order online right away, or come and see us in the shop,<br>8 rue des Écouffes, Paris 💙')}<br>
          ${pick(lang, 'Attention, comme tu le sais ce sont des pièces uniques, il vaut mieux ne pas traîner !', 'Careful: as you know, these are one-of-a-kind pieces, so better not wait!')}
        </p>
        <div style="text-align:left;">${SIGNATURE}</div>
        <p style="margin:24px 0 0 0;font-size:11px;line-height:1.6;color:#999;">
          ${pick(lang, 'Ce mail est envoyé par une adresse noreply : pour toute question, écris-nous en DM sur', 'This email comes from a noreply address: for any question, DM us on')}
          <a href="https://instagram.com/nouvellerive" style="color:#999;text-decoration:underline;">IG @nouvellerive</a>.
        </p>
        <p style="margin:8px 0 0 0;font-size:11px;line-height:1.6;color:#999;">
          ${pick(lang, 'Tu reçois ce mail parce que tu nous as confié ta recherche.', 'You are receiving this email because you shared your search with us.')}
          <a href="${stopUrl}" style="color:#999;text-decoration:underline;">${pick(lang, 'Je ne recherche plus cette pièce', 'I am no longer looking for this piece')}</a>
        </p>
      </div>
    </div>
  </div>`
}

export async function sendMailDemande(demande: DemandeCliente, pieces: PieceMail[]) {
  const resend = new Resend(process.env.RESEND_API_KEY)
  try {
    await resend.emails.send({
      from: 'Nouvelle Rive <noreply@nouvellerive.eu>',
      to: demande.email,
      subject: demande.lang === 'en'
        ? `🌊 Your search: ${demandeLibelle(demande)} just arrived`
        : `🌊 Ta recherche : ${demandeLibelle(demande)} vient d’arriver`,
      html: mailDemandeHtml(demande, pieces),
    })
    return { success: true }
  } catch (error) {
    console.error('[EMAIL] demande cliente KO:', error)
    return { success: false, error }
  }
}
