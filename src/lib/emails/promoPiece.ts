// Prix d'une pièce dans les mails : tient compte de l'opération de remise en cours (Cyber Week…).
import { OPERATION_EN_COURS, remiseEffective, prixClient } from '@/lib/remiseOperation'

export function prixMail(p: { prix?: number; remiseBlackWeek?: number }) {
  const prix = Number(p.prix) || 0
  const pct = remiseEffective(OPERATION_EN_COURS, Number(p.remiseBlackWeek) || 0)
  return pct ? { prix: prixClient(prix, pct), prixAvant: prix, remisePct: pct } : { prix }
}

/** Phrase en gras si au moins une pièce est remisée : « … jusqu'au dimanche 6 décembre inclus ». */
export function phrasePromo(pieces: { remisePct?: number; prix?: number; prixAvant?: number }[], lang: 'fr' | 'en'): string {
  if (!pieces.some(p => p.remisePct)) return ''
  const fin = new Date(`${OPERATION_EN_COURS.fin}T12:00:00Z`)
  const nom = OPERATION_EN_COURS.labelSite || OPERATION_EN_COURS.label
  const jour = fin.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
  const remisees = pieces.filter(p => p.remisePct)
  const une = remisees.length === 1
  const eco = remisees.reduce((t, p) => t + Math.max(0, (Number(p.prixAvant) || 0) - (Number(p.prix) || 0)), 0)
  const ecoTxt = eco.toLocaleString('fr-FR', { minimumFractionDigits: eco % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €'
  // Jours restants (calculés à l'envoi, heure de Paris) : en texte plutôt qu'un compte à rebours image
  const auj = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })
  const reste = Math.round((Date.parse(`${OPERATION_EN_COURS.fin}T00:00:00Z`) - Date.parse(`${auj}T00:00:00Z`)) / 864e5)
  const urgenceFr = reste <= 0 ? `C’est le dernier jour de la ${nom}.` : reste === 1 ? `Plus qu’un jour avant la fin de la ${nom}.` : `Plus que ${reste} jours avant la fin de la ${nom}.`
  const urgenceEn = reste <= 0 ? `It’s the last day of ${nom}.` : reste === 1 ? `Only one day left before ${nom} ends.` : `Only ${reste} days left before ${nom} ends.`
  return lang === 'en'
    ? `${une ? 'This piece is' : 'Some of these pieces are'} on sale for ${nom} until ${jour} included. That’s ${ecoTxt} saved!!<br>${urgenceEn}`
    : `${une ? 'Cette pièce est' : 'Certaines de ces pièces sont'} en promotion pour la ${nom} jusqu’au ${jour} inclus. Soit ${ecoTxt} d’économies !!<br>${urgenceFr}`
}
