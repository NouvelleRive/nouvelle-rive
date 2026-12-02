'use client'

// Décompte jusqu'à la fin de l'opération en cours (lib/remiseOperation), fond noir.
// Affiché sous la vidéo de l'accueil, uniquement pendant l'opération.
import { useEffect, useState } from 'react'
import { OPERATION_EN_COURS } from '@/lib/remiseOperation'
import { useLang, t } from '@/lib/i18n'

// `fin` = dernier jour inclus (heure de Paris) → l'opération se termine à minuit, heure de Paris.
function finOperationMs(fin: string): number {
  const minuitUtc = Date.parse(`${fin}T00:00:00Z`) + 24 * 3600 * 1000
  // décalage Paris à cette date (1 h l'hiver, 2 h l'été)
  const paris = new Date(new Date(minuitUtc).toLocaleString('en-US', { timeZone: 'Europe/Paris' }))
  const utc = new Date(new Date(minuitUtc).toLocaleString('en-US', { timeZone: 'UTC' }))
  return minuitUtc - (paris.getTime() - utc.getTime())
}

const pad = (n: number) => String(n).padStart(2, '0')

export default function DecompteOperation() {
  const lang = useLang()
  const [reste, setReste] = useState<number | null>(null)

  useEffect(() => {
    const fin = finOperationMs(OPERATION_EN_COURS.fin)
    const tick = () => setReste(Math.max(0, fin - Date.now()))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  if (reste === null || reste <= 0) return null

  const s = Math.floor(reste / 1000)
  const blocs: [string, string, string][] = [
    [String(Math.floor(s / 86400)), 'Jours', 'Days'],
    [pad(Math.floor((s % 86400) / 3600)), 'Heures', 'Hours'],
    [pad(Math.floor((s % 3600) / 60)), 'Minutes', 'Minutes'],
    [pad(s % 60), 'Secondes', 'Seconds'],
  ]
  const nom = OPERATION_EN_COURS.labelSite || OPERATION_EN_COURS.label

  return (
    <div
      className="bg-black text-white flex flex-wrap items-center justify-center gap-x-6 md:gap-x-10 gap-y-2 px-4 py-4 md:py-6"
      style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}
    >
      <span style={{ fontSize: 'clamp(13px, 1.8vw, 22px)' }}>{t('Plus que :', 'Only:', lang)}</span>
      <div className="flex items-start gap-2 md:gap-4">
        {blocs.map(([v, fr, en], i) => (
          <div key={fr} className="flex items-start gap-2 md:gap-4">
            {i > 0 && <span style={{ fontSize: 'clamp(24px, 4vw, 52px)', lineHeight: 1 }}>:</span>}
            <div className="flex flex-col items-center">
              <span className="tabular-nums" style={{ fontSize: 'clamp(24px, 4vw, 52px)', lineHeight: 1 }}>{v}</span>
              <span className="mt-1 uppercase" style={{ fontSize: 'clamp(8px, 0.9vw, 12px)', letterSpacing: '0.08em' }}>{t(fr, en, lang)}</span>
            </div>
          </div>
        ))}
      </div>
      <span style={{ fontSize: 'clamp(13px, 1.8vw, 22px)' }}>
        {t(`Avant la fin de la ${nom} !`, `Until the end of ${nom}!`, lang)}
      </span>
    </div>
  )
}
