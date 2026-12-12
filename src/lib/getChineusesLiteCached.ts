// lib/getChineusesLiteCached.ts
// Cache Vercel 1h de la liste chineuses (40 docs).
// Mutualisé entre /api/chineuses-lite (ProductGrid client) et produitsServer (SSR pages).
// Un seul scan Firestore de `chineuse` par heure, tout confondu.

import { adminDb } from '@/lib/firebaseAdmin'
import { logFirestoreScan } from '@/lib/logFirestoreScan'
import { getBlobCached, forceRebuildBlobCache } from '@/lib/blobCache'

export type ChineuseLite = {
  uid: string
  slug: string
  trigramme: string
  email: string
  emails: string[]
  videos: string[]
  // Champs additionnels pour SSR fiches produit (privés — ne pas exposer via route publique).
  nom?: string
  accroche?: string
  accrocheEn?: string
  description?: string
  descriptionEn?: string
  texteEcoCirculaire?: number
  stockType?: string
  authUid?: string
  imageUrl?: string
  imagePosition?: string
  displayOnWebsite?: boolean
  specialite?: string
  wearType?: string
  ordre?: number
  lien?: string
  instagram?: string
  instagramFeatured?: string
}

// Cache 2-niveaux : mémoire worker + blob Firebase Storage partagé.
const TTL_MS = 6 * 60 * 60 * 1000
const memory: { current: { data: ChineuseLite[]; at: number } | null } = { current: null }
const inflight: { current: Promise<ChineuseLite[]> | null } = { current: null }

async function fetchFresh(): Promise<ChineuseLite[]> {
  const t0 = Date.now()
  const snap = await adminDb.collection('chineuse').get()
  logFirestoreScan('getChineusesLiteCached', snap.docs.length, { elapsedMs: Date.now() - t0 })
  return snap.docs.map(d => {
    const data = d.data() as any
    const videos = Array.isArray(data.videos)
      ? data.videos.filter((u: any) => typeof u === 'string' && /\.mp4(\?|$)/i.test(u))
      : []
    return {
      uid: d.id,
      slug: data.slug || d.id,
      trigramme: (data.trigramme || '').toUpperCase(),
      email: data.email || '',
      emails: Array.isArray(data.emails) ? data.emails : [],
      videos,
      nom: data.nom || '',
      accroche: data.accroche || '',
      accrocheEn: data.accrocheEn || '',
      description: data.description || '',
      descriptionEn: data.descriptionEn || '',
      texteEcoCirculaire: typeof data.texteEcoCirculaire === 'number' ? data.texteEcoCirculaire : 1,
      stockType: data.stockType || 'unique',
      authUid: data.authUid || '',
      imageUrl: data.imageUrl || '',
      imagePosition: data.imagePosition || '50% 50%',
      // Chineuse archivée en admin → jamais affichée sur le site.
      displayOnWebsite: data.displayOnWebsite === true && data.archivee !== true,
      specialite: data.specialite || '',
      wearType: data.wearType || 'womenswear',
      ordre: typeof data.ordre === 'number' ? data.ordre : 0,
      lien: data.lien || '',
      instagram: data.instagram || '',
      instagramFeatured: data.instagramFeatured || '',
    }
  })
}

export async function getChineusesLiteCached(): Promise<ChineuseLite[]> {
  // -v2 : ajout des champs imagePosition / displayOnWebsite → force une reconstruction
  // unique du blob (l'ancien cache ne les contenait pas).
  // Mémoire worker 5 min (relit le blob, pas Firestore) : sinon une modif admin
  // + refresh-chineuses restait masquée jusqu'à 6h par les autres workers.
  return getBlobCached<ChineuseLite[]>('chineuses-lite-v2', TTL_MS, memory, inflight, fetchFresh, 5 * 60 * 1000)
}

/**
 * Reconstruit le blob `chineuses-lite-v2` sans attendre le TTL (6h).
 * Appelé après création/modification d'une chineuse en admin — sinon la
 * nouvelle créatrice n'apparaît ni sur /nos-creatrices ni dans les filtres.
 */
export async function forceRefreshChineusesBlob(): Promise<number> {
  const fresh = await forceRebuildBlobCache<ChineuseLite[]>('chineuses-lite-v2', TTL_MS, memory, fetchFresh)
  return fresh.length
}
