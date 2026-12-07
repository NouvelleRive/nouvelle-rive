'use client'
import Link from 'next/link'
import { useLang, t } from '@/lib/i18n'

export default function TitreIdee({ fr, en }: { fr: string; en: string }) {
  const lang = useLang()
  return (
    <div className="px-6 py-20">
      <Link href="/cadeaux-noel#titre" className="uppercase hover:underline" style={{ fontSize: '11px', letterSpacing: '0.15em', fontWeight: 600 }}>← Christmas gifts</Link>
      <h1 id="titre" className="mt-6 uppercase" style={{ fontSize: 'clamp(40px, 8vw, 120px)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 0.9 }}>
        {t(fr, en, lang)}
      </h1>
    </div>
  )
}
