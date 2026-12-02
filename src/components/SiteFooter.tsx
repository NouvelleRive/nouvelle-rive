'use client'

// Pied de page du site public (FAQ et Journal ont quitté la nav pour venir ici).
import Link from 'next/link'
import { useLang, t } from '@/lib/i18n'

export default function SiteFooter() {
  const lang = useLang()
  return (
    <footer
      className="relative z-[2] bg-white border-t border-black px-6 md:px-12 py-10 flex flex-wrap gap-x-8 gap-y-3 uppercase"
      style={{ fontSize: '10px', letterSpacing: '0.15em', fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}
    >
      <Link href="/journal" className="hover:text-[#0000FF]">Journal</Link>
      <Link href="/faq#titre" className="hover:text-[#0000FF]">FAQ</Link>
      <Link href="/legal/retours" className="hover:text-[#0000FF]">{t('Retours', 'Returns', lang)}</Link>
      <Link href="/legal/mentions-cgv" className="hover:text-[#0000FF]">{t('Mentions & CGV', 'Legal & T&Cs', lang)}</Link>
      <Link href="/legal/confidentialite" className="hover:text-[#0000FF]">{t('Confidentialité', 'Privacy', lang)}</Link>
      <a href="https://www.instagram.com/nouvellerive/" target="_blank" rel="noopener noreferrer" className="hover:text-[#0000FF]">Instagram</a>
      <a href="https://www.tiktok.com/@nouvelle.rive" target="_blank" rel="noopener noreferrer" className="hover:text-[#0000FF]">TikTok</a>
    </footer>
  )
}
