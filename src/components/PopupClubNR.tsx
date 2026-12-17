'use client'

// Pop-up newsletter : -10 % sur le 1er achat (code CLUBNR, non cumulable).
// Affiché une seule fois par navigateur, après quelques secondes, hors tunnel d'achat.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useLang, t } from '@/lib/i18n'
import { pixelLead } from '@/lib/metaPixel'
import { marketingAllowed } from '@/lib/consent'
import { memoriserContact, syncPanierAttente } from '@/lib/cart'

const CLE_VU = 'nr-club-popup-vu'
const PAGES_EXCLUES = ['/checkout', '/panier', '/confirmation', '/client']

export default function PopupClubNR() {
  const lang = useLang()
  const pathname = usePathname() || '/'
  const [ouvert, setOuvert] = useState(false)
  const [email, setEmail] = useState('')
  const [etat, setEtat] = useState<'saisie' | 'envoi' | 'ok' | 'erreur'>('saisie')

  useEffect(() => {
    if (PAGES_EXCLUES.some(p => pathname.startsWith(p))) return
    let dejaVu = false
    try { dejaVu = !!localStorage.getItem(CLE_VU) } catch { dejaVu = true }
    if (dejaVu) return
    const id = setTimeout(() => setOuvert(true), 6000)
    return () => clearTimeout(id)
  }, [pathname])

  const fermer = () => {
    setOuvert(false)
    try { localStorage.setItem(CLE_VU, '1') } catch {}
  }

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault()
    setEtat('envoi')
    try {
      const r = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Son panier (navigateur) → le mail de bienvenue lui montre ses pièces repérées
        body: JSON.stringify({
          email,
          lang,
          panier: (() => { try { return JSON.parse(localStorage.getItem('nouvelle-rive-cart') || '[]') } catch { return [] } })(),
          vus: (() => { try { return JSON.parse(localStorage.getItem('nr-vus') || '[]') } catch { return [] } })(),
        }),
      })
      const data = await r.json()
      setEtat(data.ok ? 'ok' : 'erreur')
      if (data.ok) {
        try { localStorage.setItem(CLE_VU, '1') } catch {}
        memoriserContact(email)
        syncPanierAttente()
        if (marketingAllowed()) pixelLead() // Meta : inscription = prospect (seulement si cookies pub acceptés)
      }
    } catch {
      setEtat('erreur')
    }
  }

  if (!ouvert) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 px-4 pb-4 sm:pb-0"
      onClick={fermer}
      style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-md bg-white border border-black p-8"
        onClick={e => e.stopPropagation()}
      >
        <button onClick={fermer} aria-label={t('Fermer', 'Close', lang)} className="absolute top-3 right-4 text-xl leading-none hover:opacity-50">×</button>

        {etat === 'ok' ? (
          <div className="text-center">
            <p className="uppercase" style={{ fontSize: '11px', letterSpacing: '0.15em' }}>
              {t('Bienvenue au club', 'Welcome to the club', lang)}
            </p>
            <p className="mt-4 font-bold" style={{ fontSize: '40px', letterSpacing: '-0.02em', color: '#0000FF' }}>CLUBNR</p>
            <p className="mt-4" style={{ fontSize: '13px', lineHeight: 1.6 }}>
              {t(
                '-10 % sur votre première commande en ligne, avec cette adresse email. Non cumulable.',
                '10% off your first online order, with this email address. Not combinable with other offers.',
                lang
              )}
            </p>
            <button onClick={fermer} className="mt-6 px-6 py-2 border border-black hover:bg-black hover:text-white transition uppercase" style={{ fontSize: '10px', letterSpacing: '0.15em', fontWeight: 600 }}>
              {t('Je file chiner', 'Start shopping', lang)}
            </button>
          </div>
        ) : (
          <form onSubmit={envoyer}>
            <p className="uppercase" style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#0000FF' }}>
              {t('Rejoindre le club', 'Join the club', lang)}
            </p>
            <p className="mt-3 uppercase font-bold" style={{ fontSize: 'clamp(28px, 7vw, 40px)', letterSpacing: '-0.02em', lineHeight: 0.95 }}>
              {t('-10 % sur votre premier achat', '10% off your first order', lang)}
            </p>
            <p className="mt-4" style={{ fontSize: '13px', lineHeight: 1.6, color: '#333' }}>
              {t(
                'Nos nouveautés en avant-première.',
                'Our new arrivals, before everyone else.',
                lang
              )}
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={t('Votre email', 'Your email', lang)}
              className="mt-6 w-full border border-black px-4 py-3 outline-none"
              style={{ fontSize: '13px' }}
            />
            <button
              type="submit"
              disabled={etat === 'envoi'}
              className="mt-3 w-full bg-black text-white py-3 uppercase hover:bg-[#0000FF] transition disabled:opacity-50"
              style={{ fontSize: '11px', letterSpacing: '0.15em', fontWeight: 600 }}
            >
              {t('Recevoir mon code', 'Get my code', lang)}
            </button>
            {etat === 'erreur' && (
              <p className="mt-3" style={{ fontSize: '12px', color: '#c00' }}>
                {t('Email invalide, réessayez.', 'Invalid email, please try again.', lang)}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
