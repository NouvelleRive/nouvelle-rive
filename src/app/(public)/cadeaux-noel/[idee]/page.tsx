// Grille d'une idée cadeau (trench Burberry, pochettes de luxe, sacs de luxe…) — cache produits, 0 lecture Firestore par visite.
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getAllProduitsCached } from '@/lib/getAllProduitsCached'
import { serialize } from '@/lib/produitsServer'
import ProductGrid from '@/components/ProductGrid'
import { IDEES, enVente } from '../idees'
import TitreIdee from './TitreIdee'

export const revalidate = 3600

export function generateStaticParams() {
  return IDEES.filter(i => !i.href).map(i => ({ idee: i.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ idee: string }> }): Promise<Metadata> {
  const { idee: slug } = await params
  const idee = IDEES.find(i => i.slug === slug)
  return idee ? { title: `${idee.fr} — Christmas gifts`, alternates: { canonical: `https://www.nouvellerive.eu/cadeaux-noel/${idee.slug}` } } : {}
}

export default async function IdeePage({ params }: { params: Promise<{ idee: string }> }) {
  const { idee: slug } = await params
  const idee = IDEES.find(i => i.slug === slug)
  if (!idee) notFound()
  let produits: any[] = []
  try {
    produits = (await getAllProduitsCached())
      .filter(({ raw }) => enVente(raw) && idee.filtre(raw))
      .map(({ id, raw }) => serialize(id, raw))
  } catch (err) {
    console.error('[cadeaux-noel/idee] erreur:', err)
  }
  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
      <TitreIdee fr={idee.fr} en={idee.en} />
      <div className="w-full border-t border-black" />
      <ProductGrid produits={produits} columns={idee.grand || produits.length <= 2 ? 2 : 3} showFilters={produits.length > 6} emphasizeBrand />
    </div>
  )
}
