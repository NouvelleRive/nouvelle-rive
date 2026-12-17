'use client'

import { useEffect, useState, useCallback } from 'react'
import { trackAddToCart } from './backstage'
import { marketingAllowed } from './consent'
import { pixelAddToCart } from './metaPixel'

export type CartItem = {
  id: string
  nom: string
  prix: number
  imageUrl: string | null
  marque?: string | null
  sku?: string | null
}

const STORAGE_KEY = 'nouvelle-rive-cart'
const EVENT = 'nouvelle-rive-cart-update'

// Re-export depuis lib/shipping pour les anciens consommateurs
export {
  SEUIL_LIVRAISON_OFFERTE,
  FRAIS_LIVRAISON_FR,
  FRAIS_LIVRAISON_EU,
  FRAIS_LIVRAISON_INTL,
  PAYS_LIVRAISON,
  getZonePays,
  getFraisLivraison,
} from './shipping'

import { getFraisLivraison as _getFrais, FRAIS_LIVRAISON_FR as _FR } from './shipping'

// Compat : ancien export utilisé par d'autres fichiers
export const FRAIS_LIVRAISON = _FR

function readCart(): CartItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeCart(items: CartItem[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new CustomEvent(EVENT))
  syncPanierAttente()
}

// ── Panier oublié pour visiteur connu ─────────────────────────────────────────
// Email connu = saisi au checkout ('nouvelle-rive-client') ou au Club NR ('nr-contact').
// À chaque changement de panier, on le rattache à cet email → relance « panier oublié ».
const CONTACT_KEY = 'nr-contact'

export function memoriserContact(email: string, prenom?: string) {
  try {
    const mail = String(email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return
    localStorage.setItem(CONTACT_KEY, JSON.stringify({ email: mail, prenom: prenom || '' }))
  } catch {}
}

function lireContact(): { email: string; prenom: string; paysCode?: string } | null {
  try {
    const client = JSON.parse(localStorage.getItem('nouvelle-rive-client') || 'null')
    const adresse = JSON.parse(localStorage.getItem('nouvelle-rive-adresse') || 'null')
    const club = JSON.parse(localStorage.getItem(CONTACT_KEY) || 'null')
    const c = club?.email ? club : client?.email ? client : null
    if (!c) return null
    return { email: c.email, prenom: c.prenom || client?.prenom || '', paysCode: adresse?.paysCode }
  } catch { return null }
}

let syncTimer: ReturnType<typeof setTimeout> | null = null
export function syncPanierAttente() {
  if (typeof window === 'undefined') return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    const contact = lireContact()
    if (!contact) return
    fetch('/api/panier/attente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        ...contact,
        lang: location.pathname.startsWith('/en') ? 'en' : 'fr',
        articles: readCart().map(i => ({ id: i.id, nom: i.nom, prix: i.prix, image: i.imageUrl })),
      }),
    }).catch(() => {})
  }, 1500)
}

export function useCart() {
  const [items, setItems] = useState<CartItem[]>([])
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setItems(readCart())
    setHydrated(true)
    const refresh = () => setItems(readCart())
    window.addEventListener(EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const addItem = useCallback((item: CartItem) => {
    const current = readCart()
    if (current.some(i => i.id === item.id)) return false
    writeCart([...current, item])
    trackAddToCart([item.marque, item.nom].filter(Boolean).join(' — ') || item.nom)
    if (marketingAllowed()) {
      pixelAddToCart({ id: item.sku || item.id, value: item.prix, name: item.nom })
    }
    return true
  }, [])

  const removeItem = useCallback((id: string) => {
    writeCart(readCart().filter(i => i.id !== id))
  }, [])

  const clearCart = useCallback(() => {
    writeCart([])
  }, [])

  const hasItem = useCallback((id: string) => {
    return items.some(i => i.id === id)
  }, [items])

  const sousTotal = items.reduce((s, i) => s + (i.prix || 0), 0)

  return {
    items,
    hydrated,
    count: items.length,
    sousTotal,
    addItem,
    removeItem,
    clearCart,
    hasItem,
  }
}

export function calculerLivraison(
  sousTotal: number,
  modeLivraison: 'retrait' | 'livraison',
  codePays: string = 'FR'
) {
  if (modeLivraison !== 'livraison') return 0
  return _getFrais(codePays, sousTotal)
}
