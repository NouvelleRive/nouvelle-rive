// components/PerformanceContent.tsx
'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import { auth, db } from '@/lib/firebaseConfig'
import { collection, Timestamp, doc, getDoc, setDoc, addDoc, getDocs, deleteDoc, orderBy, query, where, documentId, getCountFromServer, limit } from 'firebase/firestore'
import { format, startOfMonth, endOfMonth, subMonths, eachDayOfInterval, differenceInDays, startOfYear, endOfYear, subYears, eachMonthOfInterval } from 'date-fns'
import { fr } from 'date-fns/locale'
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceArea, PieChart, Pie, Cell, Label } from 'recharts'
import { TrendingUp, TrendingDown, Users, ShoppingBag, Euro, Award, Calendar, Zap, Star, Package, MessageCircle, Trash2, RefreshCw } from 'lucide-react'
import { getMonthEvents } from '@/lib/retailEvents'
import { formatPrix } from '@/lib/formatPrix'
import { isHousePurchaseTrigramme, ACHETEUSE_TRIGRAMME } from '@/lib/roles'
import { calcCommissionAchat } from '@/lib/commission'
import { margeTtcVersHt } from '@/lib/marge'
import {
  TAUX_BONUS_VENDEUSE,
  TAUX_FRAIS_PAIEMENT,
  FIXE_VENDEUSE_JOURS,
  FIXE_VENDEUSE_HEURES_PAR_JOUR,
  fixeVendeuseMensuel,
} from '@/lib/coutsVendeuse'

type Produit = {
  id: string
  nom?: string
  sku?: string
  prix?: number
  prixVenteReel?: number
  chineur?: string
  chinpieces?: string
  categorie?: any
  vendu?: boolean
  quantite?: number
  statut?: string
  dateVente?: Timestamp
  dateEntree?: Timestamp
  dateReception?: Timestamp
  createdAt?: Timestamp
  updatedAt?: Timestamp
  marque?: string
  material?: string
  color?: string
  motif?: string
  modele?: string
  dateRetour?: Timestamp | string
  statutRecuperation?: string
  imageUrls?: string[]
}

type Deposant = {
  id: string
  email: string
  nom?: string
  trigramme?: string
  type?: string
  taux?: number
  archivee?: boolean
  'Catégorie de rapport'?: { label?: string; idsquare?: string }[]
}

type VenteDoc = {
  id: string
  produitId?: string
  nom?: string
  sku?: string
  trigramme?: string
  chineur?: string
  chineurUid?: string
  prixVenteReel?: number
  prixInitial?: number
  dateVente?: Timestamp
  createdAt?: Timestamp
  source?: string
}

type VendeusePerf = {
  id: string
  prenom: string
  couleur: string
}

type PerformanceContentProps = {
  role: 'admin' | 'chineuse'
  chineuseTrigramme?: string
}

const moisLabels = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const moisCourt = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']

export default function PerformanceContent({ role, chineuseTrigramme }: PerformanceContentProps) {
  const isAdmin = role === 'admin'
  console.log('PERF DEBUG - role:', role, 'chineuseTrigramme:', chineuseTrigramme)
  const now = new Date()
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth())
  const [selectedYear, setSelectedYear] = useState(now.getFullYear())
  const [showAllChineuses, setShowAllChineuses] = useState(false)
  const [produits, setProduits] = useState<Produit[]>([])
  const [deposants, setDeposants] = useState<Deposant[]>([])
  const [loading, setLoading] = useState(true)
  const [vendeusesList, setVendeusesList] = useState<VendeusePerf[]>([])
  const [planningSlots, setPlanningSlots] = useState<Record<string, string>>({})
  const [ventesData, setVentesData] = useState<VenteDoc[]>([])
  const [noteText, setNoteText] = useState('')
  const [newNoteText, setNewNoteText] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [noteLoaded, setNoteLoaded] = useState(false)
  const [selectedNoteTrigramme, setSelectedNoteTrigramme] = useState('')
  const [noteUpdatedBy, setNoteUpdatedBy] = useState('')
  const [noteUpdatedAt, setNoteUpdatedAt] = useState<Date | null>(null)
  const [noteHistorique, setNoteHistorique] = useState<{message: string, updatedBy: string, updatedAt: Date}[]>([])
  const [showHistorique, setShowHistorique] = useState(false)
  const [loadingHistorique, setLoadingHistorique] = useState(false)
  const [noteHistoriqueIds, setNoteHistoriqueIds] = useState<string[]>([])
  // Produits liés aux ventes chargées (pour l'enrichissement : catégorie, marque, couleur, prixAchat…).
  // On ne charge PLUS toute la collection produits (~5000) : seulement ceux référencés par les ventes du mois.
  const [venteProduits, setVenteProduits] = useState<Produit[]>([])
  const [ventesTotalCount, setVentesTotalCount] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [firstVenteDate, setFirstVenteDate] = useState<Date | null>(null)

  // Charger les déposants (fetch ponctuel, plus de listener temps réel)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const snap = await getDocs(collection(db, 'chineuse'))
      if (!cancelled) setDeposants(snap.docs.map(d => ({ id: d.id, ...d.data() } as Deposant)))
    })()
    return () => { cancelled = true }
  }, [refreshKey])

  // Charger UNIQUEMENT les pièces récupérées (invendus) — pas toute la collection produits.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDocs(query(collection(db, 'produits'), where('statut', '==', 'retour')))
        if (!cancelled) setProduits(snap.docs.map(d => ({ id: d.id, ...d.data() } as Produit)))
      } catch (e) { console.error('load invendus', e) }
    })()
    return () => { cancelled = true }
  }, [refreshKey])

  // Charger les vendeuses (admin only, fetch ponctuel)
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    ;(async () => {
      const snap = await getDocs(collection(db, 'vendeuses'))
      if (!cancelled) setVendeusesList(snap.docs.map(d => ({ id: d.id, ...d.data() } as VendeusePerf)))
    })()
    return () => { cancelled = true }
  }, [isAdmin, refreshKey])

  // Charger les ventes : admin = fenêtre [mois précédent → mois sélectionné] (filtre par date côté serveur) ;
  // chineuse = ses ventes (filtre par trigramme). Plus de scan de toute la collection ventes.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const yearMode = selectedMonth < 0
    const cmStart = yearMode ? startOfYear(new Date(selectedYear, 0, 1)) : startOfMonth(new Date(selectedYear, selectedMonth))
    const cmEnd = yearMode ? endOfYear(new Date(selectedYear, 0, 1)) : endOfMonth(new Date(selectedYear, selectedMonth))
    const pmStart = yearMode ? startOfYear(subYears(cmStart, 1)) : startOfMonth(subMonths(cmStart, 1))
    ;(async () => {
      try {
        const q = !isAdmin && chineuseTrigramme
          ? query(collection(db, 'ventes'), where('trigramme', '==', chineuseTrigramme))
          : query(
              collection(db, 'ventes'),
              where('dateVente', '>=', Timestamp.fromDate(pmStart)),
              where('dateVente', '<=', Timestamp.fromDate(cmEnd)),
            )
        const snap = await getDocs(q)
        if (!cancelled) setVentesData(snap.docs.map(d => ({ id: d.id, ...d.data() } as VenteDoc)))
      } catch (e) {
        console.error('load ventes', e)
        if (!cancelled) setVentesData([])
      }
      if (!cancelled) { setLoading(false); setRefreshing(false) }
    })()
    return () => { cancelled = true }
  }, [isAdmin, chineuseTrigramme, selectedMonth, selectedYear, refreshKey])

  // Compteur total de ventes (agrégation serveur = ~1 read) pour le libellé "X ventes totales" (admin)
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getCountFromServer(collection(db, 'ventes'))
        if (!cancelled) setVentesTotalCount(snap.data().count)
      } catch (e) { console.error('count ventes', e) }
    })()
    return () => { cancelled = true }
  }, [isAdmin, refreshKey])

  // Date de la 1re vente (admin, ~1 read) → borne basse du sélecteur de mois, pour ne pas
  // afficher les mois vides d'avant l'ouverture. La chineuse la déduit de ses ventes chargées.
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDocs(query(collection(db, 'ventes'), orderBy('dateVente', 'asc'), limit(1)))
        const d = snap.docs[0]?.data()?.dateVente
        if (!cancelled && d instanceof Timestamp) setFirstVenteDate(d.toDate())
      } catch (e) { console.error('first vente', e) }
    })()
    return () => { cancelled = true }
  }, [isAdmin, refreshKey])

  // Clé stable = liste triée des produitId présents dans les ventes chargées.
  // Évite les refetch en boucle (les bornes de date sont recréées à chaque render).
  const venteProduitIdsKey = useMemo(
    () => Array.from(new Set(ventesData.map(v => v.produitId).filter(Boolean))).sort().join(','),
    [ventesData],
  )

  // Charger seulement les produits référencés par les ventes chargées (lots de 10 via documentId 'in').
  useEffect(() => {
    const ids = venteProduitIdsKey ? venteProduitIdsKey.split(',') : []
    if (ids.length === 0) { setVenteProduits([]); return }
    let cancelled = false
    ;(async () => {
      try {
        const out: Produit[] = []
        for (let i = 0; i < ids.length; i += 10) {
          const chunk = ids.slice(i, i + 10)
          const snap = await getDocs(query(collection(db, 'produits'), where(documentId(), 'in', chunk)))
          snap.docs.forEach(d => out.push({ id: d.id, ...d.data() } as Produit))
        }
        if (!cancelled) setVenteProduits(out)
      } catch (e) { console.error('load produits ventes', e) }
    })()
    return () => { cancelled = true }
  }, [venteProduitIdsKey])

  // Charger le planning du mois sélectionné (admin only)
  useEffect(() => {
    if (!isAdmin) return
    const fetchPlanning = async () => {
      const mKey = `${selectedYear}-${(selectedMonth + 1).toString().padStart(2, '0')}`
      const snap = await getDoc(doc(db, 'planning', mKey))
      setPlanningSlots(snap.exists() ? (snap.data().slots || {}) : {})
    }
    fetchPlanning()
  }, [selectedMonth, selectedYear, isAdmin])

  useEffect(() => {
    console.log('PERF DEBUG - role:', role, 'trigramme:', chineuseTrigramme, 'ventesTotal:', ventesData.length)
  }, [ventesData, role, chineuseTrigramme])

  // Charger la note chineuse
  const loadHistorique = async (tri: string) => {
    setLoadingHistorique(true)
    try {
      const snap = await getDocs(query(collection(db, 'notes-chineuses', tri, 'historique'), orderBy('updatedAt', 'desc')))
      setNoteHistoriqueIds(snap.docs.map(d => d.id))
      setNoteHistorique(snap.docs.map(d => {
        const data = d.data()
        return {
          message: data.message || '',
          updatedBy: data.updatedBy || '',
          updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : new Date(data.updatedAt),
        }
      }))
    } catch { setNoteHistorique([]) }
    setLoadingHistorique(false)
  }
  const deleteHistoriqueNote = async (index: number) => {
    const id = noteHistoriqueIds[index]
    if (!id || !noteTrigramme) return
    await deleteDoc(doc(db, 'notes-chineuses', noteTrigramme, 'historique', id))
    setNoteHistorique(prev => prev.filter((_, i) => i !== index))
    setNoteHistoriqueIds(prev => prev.filter((_, i) => i !== index))
  }
  const noteTrigramme = isAdmin ? selectedNoteTrigramme : (chineuseTrigramme || '')
  useEffect(() => {
    if (!noteTrigramme) {
      setNoteText('')
      setNewNoteText('')
      setNoteLoaded(false)
      return
    }
    const fetchNote = async () => {
      const snap = await getDoc(doc(db, 'notes-chineuses', noteTrigramme))
      if (snap.exists()) {
        const data = snap.data()
        setNoteText(data.message || '')
        setNewNoteText('')
        setNoteUpdatedBy(data.updatedBy || '')
        setNoteUpdatedAt(data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null)
      } else {
        setNoteText('')
        setNewNoteText('')
        setNoteUpdatedBy('')
        setNoteUpdatedAt(null)
      }
      setNoteLoaded(true)
    }
    fetchNote()
  }, [noteTrigramme])

  const saveNote = async () => {
    if (!noteTrigramme) return
    if (!newNoteText.trim()) return
    setNoteSaving(true)
    try {
      // Archiver la note actuelle si elle existe
      const existing = await getDoc(doc(db, 'notes-chineuses', noteTrigramme))
      if (existing.exists()) {
        const d = existing.data()
        if (d.message) {
          await addDoc(collection(db, 'notes-chineuses', noteTrigramme, 'historique'), {
            message: d.message,
            updatedBy: d.updatedBy || '',
            updatedAt: d.updatedAt || new Date(),
          })
        }
      }
      await setDoc(doc(db, 'notes-chineuses', noteTrigramme), {
        message: newNoteText,
        updatedBy: isAdmin ? 'admin' : 'vendeuse',
        updatedAt: new Date(),
      })
    } catch (err) {
      console.error('Erreur sauvegarde note:', err)
    }
    setNoteText(newNoteText)
    setNewNoteText('')
    setNoteSaving(false)
    setNoteUpdatedBy(isAdmin ? 'admin' : 'vendeuse')
    setNoteUpdatedAt(new Date())
    setShowHistorique(false)
  }

  // Mois disponibles : de la 1re vente (admin) / 1re vente de la chineuse jusqu'au mois courant.
  // Plus aucun mois vide d'avant l'ouverture.
  const availableMonths = useMemo(() => {
    // Borne basse
    let start: Date | null = firstVenteDate
    if (!isAdmin) {
      let min: Date | null = null
      ventesData.forEach(v => {
        const d = v.dateVente instanceof Timestamp ? v.dateVente.toDate()
          : v.createdAt instanceof Timestamp ? v.createdAt.toDate() : null
        if (d && (!min || d < min)) min = d
      })
      start = min
    }
    // Tant qu'on ne connaît pas encore la borne, on n'affiche que le mois courant.
    const startY = start ? start.getFullYear() : now.getFullYear()
    const startM = start ? start.getMonth() : now.getMonth()
    const months: { year: number; month: number; label: string }[] = []
    let y = startY, m = startM
    while (y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth())) {
      months.push({ year: y, month: m, label: `${moisCourt[m]} ${y}` })
      m++; if (m > 11) { m = 0; y++ }
    }
    return months.reverse()
  }, [firstVenteDate, isAdmin, ventesData])

  const produitsMap = useMemo(() => {
    const map = new Map<string, Produit>()
    venteProduits.forEach(p => map.set(p.id, p))
    return map
  }, [venteProduits])

  // Filtrer les ventes (produits vendus)
  const ventes = ventesData

  // Période sélectionnée : mois précis, ou année entière si selectedMonth < 0.
  // Les noms currentMonthStart/End sont conservés (bornes de la période) pour limiter les changements.
  const isYearMode = selectedMonth < 0
  const currentMonthStart = isYearMode ? startOfYear(new Date(selectedYear, 0, 1)) : startOfMonth(new Date(selectedYear, selectedMonth))
  const currentMonthEnd = isYearMode ? endOfYear(new Date(selectedYear, 0, 1)) : endOfMonth(new Date(selectedYear, selectedMonth))
  const previousMonthStart = isYearMode ? startOfYear(subYears(currentMonthStart, 1)) : startOfMonth(subMonths(currentMonthStart, 1))
  const previousMonthEnd = isYearMode ? endOfYear(subYears(currentMonthStart, 1)) : endOfMonth(subMonths(currentMonthStart, 1))
  const periodLabel = isYearMode ? `Année ${selectedYear}` : `${moisCourt[selectedMonth]} ${selectedYear}`

  // Helper pour obtenir la date de vente
  const getDateVente = (v: any): Date | null => {
    if (v.dateVente instanceof Timestamp) return v.dateVente.toDate()
    if (v.createdAt instanceof Timestamp) return v.createdAt.toDate()
    return null
  }

  // Helper pour obtenir la date d'entrée
  const getDateEntree = (p: Produit): Date | null => {
    if (p.dateReception instanceof Timestamp) return p.dateReception.toDate()
    if (p.dateEntree instanceof Timestamp) return p.dateEntree.toDate()
    if (p.createdAt instanceof Timestamp) return p.createdAt.toDate()
    return null
  }

  // Ventes filtrées par trigramme si chineuse
  const ventesCurrentMonth = useMemo(() => {
    return ventes.filter(v => {
      const date = getDateVente(v)
      if (!date) return false
      if (date < currentMonthStart || date > currentMonthEnd) return false
      if (!isAdmin && chineuseTrigramme) {
        if ((v as any).trigramme === chineuseTrigramme) return true
        const skuPrefix = v.sku?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || ''
        if (skuPrefix === chineuseTrigramme) return true
        const dep = deposants.find(d => d.trigramme === chineuseTrigramme)
        if (dep && (v.chineur === dep.email || v.chineurUid === dep.id || (dep as any).authUid && v.chineurUid === (dep as any).authUid)) return true
        return false
      }
      return true
    })
  }, [ventes, currentMonthStart, currentMonthEnd, isAdmin, chineuseTrigramme])

  const ventesPreviousMonth = useMemo(() => {
    return ventes.filter(v => {
      const date = getDateVente(v)
      if (!date) return false
      if (date < previousMonthStart || date > previousMonthEnd) return false
      if (!isAdmin && chineuseTrigramme) {
        if ((v as any).trigramme === chineuseTrigramme) return true
        const skuPrefix = v.sku?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || ''
        if (skuPrefix === chineuseTrigramme) return true
        const dep = deposants.find(d => d.trigramme === chineuseTrigramme)
        if (dep && (v.chineur === dep.email || v.chineurUid === dep.id || (dep as any).authUid && v.chineurUid === (dep as any).authUid)) return true
        return false
      }
      return true
    })
  }, [ventes, previousMonthStart, previousMonthEnd, isAdmin, chineuseTrigramme])

  // KPIs
  const totalCA = ventesCurrentMonth.reduce((sum, v) => sum + (v.prixVenteReel || v.prix || 0), 0)
  const totalVentes = ventesCurrentMonth.length
  const previousCA = ventesPreviousMonth.reduce((sum, v) => sum + (v.prixVenteReel || v.prix || 0), 0)
  const previousVentes = ventesPreviousMonth.length
  // Pro-rata : nb jours écoulés de la période sélectionnée vs nb jours total de la période précédente
  const isCurrentPeriod = isYearMode
    ? selectedYear === now.getFullYear()
    : selectedMonth === now.getMonth() && selectedYear === now.getFullYear()
  const joursEcoules = isCurrentPeriod
    ? differenceInDays(now, currentMonthStart) + 1
    : differenceInDays(currentMonthEnd, currentMonthStart) + 1
  const joursMoisPrecedent = differenceInDays(previousMonthEnd, previousMonthStart) + 1
  const prorata = joursEcoules / joursMoisPrecedent
  const previousCAProrata = Math.round(previousCA * prorata)
  const previousVentesProrata = Math.round(previousVentes * prorata)
  const previousPanierMoyenProrata = previousVentesProrata > 0 ? Math.round(previousCAProrata / previousVentesProrata) : 0

  const caEvolution = previousCAProrata > 0 ? String(Math.round((totalCA - previousCAProrata) / previousCAProrata * 100)) : null
  const ventesEvolution = previousVentesProrata > 0 ? String(Math.round((totalVentes - previousVentesProrata) / previousVentesProrata * 100)) : null
  const panierMoyen = totalVentes > 0 ? Math.round(totalCA / totalVentes) : 0
  const panierEvolution = previousPanierMoyenProrata > 0
    ? String(Math.round((panierMoyen - previousPanierMoyenProrata) / previousPanierMoyenProrata * 100))
    : null

  // Marge nette stock maison (NR + acheteuse ACH) : (prixVente − prixAchat) ÷ 1,20
  // (TVA sur marge : la marge brute est TTC, la TVA vaut marge × 20/120).
  // prixAchat est stocké sur le produit, pas sur la vente.
  const totalMargeNetteNR = useMemo(() => {
    if (!isHousePurchaseTrigramme(chineuseTrigramme)) return 0
    const margeBrute = ventesCurrentMonth.reduce((s, v) => {
      const prixVente = (v as any).prixVenteReel || (v as any).prix || 0
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const prixAchat = (v as any).prixAchat ?? (produit as any)?.prixAchat
      if (typeof prixAchat !== 'number' || prixAchat <= 0) return s
      return s + Math.max(prixVente - prixAchat, 0)
    }, 0)
    return Math.round(margeTtcVersHt(margeBrute))
  }, [ventesCurrentMonth, chineuseTrigramme, produitsMap])

  // Acheteuse (ACH) : sa marge nette et sa commission incluent les FRAIS DE PORT
  // dans le coût (contrairement à la marge société/TVA qui les exclut).
  //   coût acheteuse = prixAchat + fraisPort ; marge = (vente − coût) ÷ 1,20
  // Commission : barème par tranche 10 %/15 %, seuil de 4K€ appliqué PAR MOIS
  // (regroupement mensuel puis somme → correct en vue mois comme en vue année).
  const isAcheteuseView = chineuseTrigramme === ACHETEUSE_TRIGRAMME
  const acheteuseStats = useMemo(() => {
    if (!isAcheteuseView) return { marge: 0, commission: 0, achatVendu: 0, portVendu: 0 }
    const margeParMois = new Map<string, number>()
    let margeTotale = 0
    let achatVendu = 0
    let portVendu = 0
    ventesCurrentMonth.forEach(v => {
      const d = getDateVente(v)
      if (!d) return
      const prixVente = (v as any).prixVenteReel || (v as any).prix || 0
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const prixAchat = (v as any).prixAchat ?? (produit as any)?.prixAchat
      if (typeof prixAchat !== 'number' || prixAchat <= 0) return
      const fraisPort = (v as any).fraisPort ?? (produit as any)?.fraisPort ?? 0
      const port = typeof fraisPort === 'number' ? fraisPort : 0
      const marge = margeTtcVersHt(Math.max(prixVente - prixAchat - port, 0))
      achatVendu += prixAchat
      portVendu += port
      margeTotale += marge
      const key = `${d.getFullYear()}-${d.getMonth()}`
      margeParMois.set(key, (margeParMois.get(key) || 0) + marge)
    })
    let commission = 0
    margeParMois.forEach(marge => { commission += calcCommissionAchat(Math.round(marge)) })
    return {
      marge: Math.round(margeTotale),
      commission,
      achatVendu: Math.round(achatVendu),
      portVendu: Math.round(portVendu),
    }
  }, [isAcheteuseView, ventesCurrentMonth, produitsMap])
  // Marge nette acheteuse — UNE seule définition, partagée par le KPI et le P&L :
  // (ventes − achats) ÷ 1,20. Le transport n'y entre pas (exclu de la base de la
  // TVA sur marge), il se déduit après, en frais de vente.
  const margeBruteHtAcheteuse = Math.round(margeTtcVersHt(totalCA - acheteuseStats.achatVendu))

  // Frais de vente, puis marge nette = marge brute HT − ces frais. Le bonus de
  // l'acheteuse se calcule sur cette marge nette (10 %, 15 % au-delà de 4 000 €).
  const transportAcheteuse = acheteuseStats.portVendu
  const bonusVendeuse = Math.round(totalCA * TAUX_BONUS_VENDEUSE)
  const fraisPaiement = Math.round(totalCA * TAUX_FRAIS_PAIEMENT)
  const margeNetteAcheteuse = margeBruteHtAcheteuse - transportAcheteuse - bonusVendeuse - fraisPaiement
  const bonusAcheteuse = calcCommissionAchat(margeNetteAcheteuse)

  // ── P&L acheteuse ─────────────────────────────────────────────────────────
  // Montant investi : (prixAchat + fraisPort) des pièces ACH achetées sur la
  // période affichée, vendues ou pas. Vient d'une route serveur qui lit le cache
  // blob produits (0 lecture Firestore) : les pièces non vendues ne sont pas
  // dans `ventes`.
  const [investiParMois, setInvestiParMois] = useState<Record<string, { montant: number; pieces: number }>>({})
  useEffect(() => {
    if (!isAcheteuseView) return
    let cancelled = false
    ;(async () => {
      try {
        const u = auth.currentUser
        if (!u) return
        // Le bouton ↻ force la reconstruction du cache produits : sans ça une
        // date d'achat corrigée n'apparaît qu'au bout du TTL (6 h).
        const url = refreshKey > 0 ? '/api/acheteuse/investi?refresh=1' : '/api/acheteuse/investi'
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${await u.getIdToken()}` },
        })
        const data = await res.json()
        if (!cancelled && data.success) setInvestiParMois(data.parMois || {})
      } catch (e) { console.error('load investi', e) }
    })()
    return () => { cancelled = true }
  }, [isAcheteuseView, refreshKey])

  const pl = useMemo(() => {
    if (!isAcheteuseView) return null
    // Mois couverts par la période affichée, sans dépasser le mois en cours
    // (en vue année, le fixe vendeuse ne court pas sur les mois à venir).
    const borne = currentMonthEnd.getTime() > Date.now() ? new Date() : currentMonthEnd
    const mois = borne < currentMonthStart
      ? []
      : eachMonthOfInterval({ start: currentMonthStart, end: borne })

    const moisKey = (d: Date) => format(d, 'yyyy-MM')
    const investi = mois.reduce(
      (acc, d) => {
        const v = investiParMois[moisKey(d)]
        return v ? { montant: acc.montant + v.montant, pieces: acc.pieces + v.pieces } : acc
      },
      { montant: 0, pieces: 0 },
    )

    // Marge brute TTC = ventes − achats. Le transport n'y est PAS : il est exclu
    // de la base de la TVA sur marge, il se déduit après.
    const achatMarchandise = acheteuseStats.achatVendu
    const margeBruteTtc = totalCA - achatMarchandise
    // TVA sur marge : la marge brute est TTC, la TVA vaut marge × 20/120.
    const tva = margeBruteTtc - margeBruteHtAcheteuse

    // Fixe vendeuse : un forfait par mois de la période, au SMIC de ce mois-là.
    const fixeVendeuse = mois.reduce(
      (s, d) => s + fixeVendeuseMensuel(format(d, 'yyyy-MM-dd')),
      0,
    )

    return {
      investi: investi.montant,
      investiPieces: investi.pieces,
      ca: totalCA,
      caPieces: ventesCurrentMonth.length,
      achatMarchandise,
      margeBruteTtc,
      tva,
      margeBruteHt: margeBruteHtAcheteuse,
      transport: transportAcheteuse,
      bonusVendeuse,
      fraisPaiement,
      margeNette: margeNetteAcheteuse,
      bonusAcheteuse,
      fixeVendeuse,
      nbMois: mois.length,
      margeNetteNette: margeNetteAcheteuse - bonusAcheteuse - fixeVendeuse,
    }
  }, [isAcheteuseView, investiParMois, currentMonthStart, currentMonthEnd, totalCA, ventesCurrentMonth.length,
      acheteuseStats, margeBruteHtAcheteuse, transportAcheteuse, bonusVendeuse, fraisPaiement, margeNetteAcheteuse, bonusAcheteuse])

  // Marge nette HT d'une vente — même règle que le KPI Marge :
  //   stock maison (NR/ACH) → (prixVente − prixAchat) ÷ 1,20 (TVA sur marge)
  //   déposante            → commission NR = prixVente × taux%
  const margeVente = useCallback((v: any) => {
    const prixVente = v.prixVenteReel || v.prix || 0
    const tri = v.trigramme || ''
    if (isHousePurchaseTrigramme(tri)) {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const prixAchat = v.prixAchat ?? (produit as any)?.prixAchat
      // Pas de prix d'achat connu → on ne sait pas, on ne compte rien.
      if (typeof prixAchat !== 'number' || prixAchat <= 0) return 0
      return margeTtcVersHt(Math.max(prixVente - prixAchat, 0))
    }
    const taux = deposants.find(d => d.trigramme === tri)?.taux ?? 0
    return prixVente * taux / 100
  }, [produitsMap, deposants])

  // CA par jour (mois) ou par mois (année) — admin only
  const dailyData = useMemo(() => {
    if (!isAdmin) return []
    // Granularité mensuelle en vue année, journalière en vue mois.
    const fmt = isYearMode ? 'yyyy-MM' : 'yyyy-MM-dd'
    const units = isYearMode
      ? eachMonthOfInterval({ start: currentMonthStart, end: currentMonthEnd })
      : eachDayOfInterval({ start: currentMonthStart, end: currentMonthEnd })
    const previousUnits = isYearMode
      ? eachMonthOfInterval({ start: previousMonthStart, end: previousMonthEnd })
      : eachDayOfInterval({ start: previousMonthStart, end: previousMonthEnd })

    return units.map((unit, index) => {
      const unitStr = format(unit, fmt)
      const ventesUnit = ventesCurrentMonth.filter(v => {
        const d = getDateVente(v)
        return d && format(d, fmt) === unitStr
      })
      const caJour = ventesUnit.reduce((sum, v) => sum + (v.prixVenteReel || v.prix || 0), 0)
      const margeJour = Math.round(ventesUnit.reduce((sum, v) => sum + margeVente(v), 0))

      const prevUnit = previousUnits[index]
      const prevUnitStr = prevUnit ? format(prevUnit, fmt) : ''
      const ventesUnitPrec = prevUnit ? ventesPreviousMonth.filter(v => {
        const d = getDateVente(v)
        return d && format(d, fmt) === prevUnitStr
      }) : []
      const caPrecedent = ventesUnitPrec.reduce((sum, v) => sum + (v.prixVenteReel || v.prix || 0), 0)
      const margePrecedente = Math.round(ventesUnitPrec.reduce((sum, v) => sum + margeVente(v), 0))

      return {
        jour: isYearMode ? moisCourt[unit.getMonth()] : index + 1,
        date: isYearMode ? moisCourt[unit.getMonth()] : format(unit, 'd/M'),
        ca: caJour,
        caPrecedent,
        marge: margeJour,
        margePrecedente,
        // Détail affiché dans le tooltip (pas de barre dédiée)
        ventes: ventesUnit.length,
        ventesPrecedent: ventesUnitPrec.length,
        panier: ventesUnit.length > 0 ? Math.round(caJour / ventesUnit.length) : 0,
        panierPrecedent: ventesUnitPrec.length > 0 ? Math.round(caPrecedent / ventesUnitPrec.length) : 0,
      }
    })
  }, [ventesCurrentMonth, ventesPreviousMonth, currentMonthStart, currentMonthEnd, previousMonthStart, previousMonthEnd, isAdmin, isYearMode, margeVente])

  // Haut de l'échelle du graphique annuel : sert aussi à placer le repère N-1.
  // +15% pour laisser la place aux chiffres écrits au-dessus des barres.
  const yMaxAnnuel = useMemo(() => {
    const max = dailyData.reduce((m: number, d: any) => Math.max(m, d.ca, d.caPrecedent, d.marge, d.margePrecedente), 0)
    return max > 0 ? Math.ceil((max * 1.15) / 100) * 100 : 100
  }, [dailyData])

  // Résoudre le nom d'une chineuse (grouper par ID déposant, pas par email)
  const resolveChineuse = (email: string) => {
    const dep = deposants.find(d => d.email === email)
    return dep?.id || email
  }

  const getChineuseDisplayName = (chineuseKey: string) => {
    const dep = deposants.find(d => d.id === chineuseKey) || deposants.find(d => d.email === chineuseKey)
    if (dep?.nom) return dep.nom
    if (dep?.email) return dep.email.split('@')[0].charAt(0).toUpperCase() + dep.email.split('@')[0].slice(1)
    if (chineuseKey.includes('@')) return chineuseKey.split('@')[0].charAt(0).toUpperCase() + chineuseKey.split('@')[0].slice(1)
    return chineuseKey
  }

  const getChineuseTrigramme = (chineuseKey: string) => {
    const dep = deposants.find(d => d.id === chineuseKey) || deposants.find(d => d.email === chineuseKey)
    return dep?.trigramme || chineuseKey.substring(0, 3).toUpperCase()
  }

  // Archive une chineuse : elle n'apparaît plus à zéro dans le classement
  // (si elle vend à nouveau, elle réapparaît avec ses ventes).
  const archiverChineuse = async (tri: string, nom: string) => {
    const dep = deposants.find(d => d.trigramme === tri)
    if (!dep || !confirm(`Archiver ${nom.toUpperCase()} ?`)) return
    await setDoc(doc(db, 'chineuse', dep.id), { archivee: true }, { merge: true })
    setDeposants(prev => prev.map(d => d.id === dep.id ? { ...d, archivee: true } : d))
  }

  // Classement chineuses - groupé par trigramme
  const classementChineuses = useMemo(() => {
    // Accumule ca + ventes + marge brute (prix - achat) par trigramme.
    const map = new Map<string, { ca: number; ventes: number; margeBrute: number }>()
    const achParMois = new Map<string, { ca: number; margeBrute: number; port: number }>()

    ventesCurrentMonth.forEach(v => {
      const tri = (v as any).trigramme || 'unknown'
      const current = map.get(tri) || { ca: 0, ventes: 0, margeBrute: 0 }
      const prixVente = (v as any).prixVenteReel || (v as any).prix || 0
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const prixAchat = (v as any).prixAchat ?? (produit as any)?.prixAchat
      // Marge brute ne compte que si prixAchat est explicitement renseigné (> 0).
      // Sinon on n'a pas l'info → contribution 0 (sinon on additionnerait le prix
      // de vente entier comme s'il était pure marge, ce qui est faux).
      const margeBruteVente = typeof prixAchat === 'number' && prixAchat > 0
        ? Math.max(prixVente - prixAchat, 0)
        : 0
      map.set(tri, {
        ca: current.ca + prixVente,
        ventes: current.ventes + 1,
        margeBrute: current.margeBrute + margeBruteVente,
      })
      // Acheteuse : on regroupe par mois pour déduire sa commission (palier 4K€/mois).
      if (tri === ACHETEUSE_TRIGRAMME) {
        const d = getDateVente(v)
        const key = d ? `${d.getFullYear()}-${d.getMonth()}` : '?'
        const m = achParMois.get(key) || { ca: 0, margeBrute: 0, port: 0 }
        const fraisPort = (v as any).fraisPort ?? (produit as any)?.fraisPort ?? 0
        achParMois.set(key, {
          ca: m.ca + prixVente,
          margeBrute: m.margeBrute + margeBruteVente,
          port: m.port + (typeof fraisPort === 'number' && margeBruteVente > 0 ? fraisPort : 0),
        })
      }
    })
    // Commission acheteuse : même base que le P&L (marge HT − port − bonus vendeuse − frais paiement).
    let commissionAch = 0
    achParMois.forEach(m => {
      const base = margeTtcVersHt(m.margeBrute) - m.port - m.ca * TAUX_BONUS_VENDEUSE - m.ca * TAUX_FRAIS_PAIEMENT
      commissionAch += calcCommissionAchat(Math.round(base))
    })
    // Marge finale ACH (= « marge nette nette » du P&L) : on retire aussi port,
    // bonus vendeuse, frais de paiement et fixe vendeuse (un forfait par mois écoulé).
    let fraisAch = 0
    achParMois.forEach(m => { fraisAch += m.port + m.ca * TAUX_BONUS_VENDEUSE + m.ca * TAUX_FRAIS_PAIEMENT })
    const borneAch = currentMonthEnd.getTime() > Date.now() ? new Date() : currentMonthEnd
    const fixeAch = borneAch < currentMonthStart ? 0 : eachMonthOfInterval({ start: currentMonthStart, end: borneAch })
      .reduce((s, d) => s + fixeVendeuseMensuel(format(d, 'yyyy-MM-dd')), 0)
    const deductionAch = commissionAch + Math.round(fraisAch) + fixeAch
    // Chineuses sans vente sur la période : affichées à zéro en fin de classement.
    deposants.forEach(d => {
      if (d.trigramme && !d.archivee && !map.has(d.trigramme)) map.set(d.trigramme, { ca: 0, ventes: 0, margeBrute: 0 })
    })

    return Array.from(map.entries())
      .map(([tri, data]) => {
        const dep = deposants.find(d => d.trigramme === tri)
        // Stock maison acheté (NR + acheteuse ACH) : marge nette calculée sur le
        // prix d'achat. Les autres chineuses : rétrocession = ca × taux%.
        const isNR = isHousePurchaseTrigramme(tri)
        const taux = dep?.taux ?? 0
        // NR/ACH : marge nette HT = (prixVente − prixAchat) ÷ 1,20 (TVA sur marge)
        // Autres : bénéf = ca × taux% (rétrocession)
        // ACH : marge finale (après frais, bonus acheteuse et fixe vendeuse).
        const benef = isNR
          ? Math.round(margeTtcVersHt(data.margeBrute)) - (tri === ACHETEUSE_TRIGRAMME ? deductionAch : 0)
          : Math.round(data.ca * taux / 100)
        return {
          key: tri,
          nom: dep?.nom || tri,
          trigramme: tri,
          benef,
          isNR,
          ca: data.ca,
          ventes: data.ventes,
        }
      })
      .filter(c => c.key !== 'unknown')
      .sort((a, b) => (b.benef - a.benef) || (b.ca - a.ca))
  }, [ventesCurrentMonth, deposants, produitsMap, currentMonthStart, currentMonthEnd])

  // Top catégories
  const topCategories = useMemo(() => {
    const map = new Map<string, { ca: number; count: number }>()

    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const rawCat = produit?.categorie
      const cat = typeof rawCat === 'object' ? rawCat?.label : rawCat || 'Autre'
      const current = map.get(cat) || { ca: 0, count: 0 }
      map.set(cat, { ca: current.ca + (v.prixVenteReel || v.prix || 0), count: current.count + 1 })
    })

    const sorted = Array.from(map.entries()).sort((a, b) => b[1].ca - a[1].ca).slice(0, 15)
    const maxCA = sorted[0]?.[1].ca || 1

    return sorted.map(([cat, data]) => ({
      cat,
      ca: data.ca,
      count: data.count,
      pct: Math.round((data.ca / maxCA) * 100),
    }))
  }, [ventesCurrentMonth])

  // Top Fast Sellers - pièces vendues le plus vite
  const topFastSellers = useMemo(() => {
    return ventesCurrentMonth
      .map(v => {
        const dateVente = getDateVente(v)
        const produit = v.produitId ? produitsMap.get(v.produitId) : null
        const dateEntree = produit ? getDateEntree(produit) : null
        if (!dateVente || !dateEntree) return null
        const jours = differenceInDays(dateVente, dateEntree)
        if (jours < 0 || jours >= 7) return null
        const photos = produit?.photos || {} as any
        const photo = photos.face || photos.main || Object.values(photos).find((p: any) => typeof p === 'string' && p.startsWith('http')) || null
        return {
          id: v.id,
          nom: v.nom || v.sku || 'Sans nom',
          marque: produit?.marque || '',
          prix: v.prixVenteReel || v.prix || 0,
          jours,
          dateVente,
          photo: photo as string | null,
        }
      })
      .filter(Boolean)
      .sort((a, b) => a!.jours - b!.jours) as { id: string; nom: string; marque: string; prix: number; jours: number; dateVente: Date; photo: string | null }[]
  }, [ventesCurrentMonth])

  // Invendus - pièces récupérées par la chineuse ce mois
  const topInvendus = useMemo(() => {
    return produits
      .filter(p => {
        if (p.statut !== 'retour') return false
        // Filtrer par trigramme si chineuse
        if (!isAdmin && chineuseTrigramme) {
          const pTri = (p as any).trigramme || p.sku?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || ''
          if (pTri !== chineuseTrigramme) return false
        }
        const dateRetour = p.dateRetour instanceof Timestamp
          ? p.dateRetour.toDate()
          : p.dateRetour ? new Date(p.dateRetour as any) : null
        if (!dateRetour) return false
        return dateRetour >= currentMonthStart && dateRetour <= currentMonthEnd
      })
      .map(p => {
        const dateEntree = getDateEntree(p)
        const dateRetour = p.dateRetour instanceof Timestamp
          ? p.dateRetour.toDate()
          : new Date(p.dateRetour as any)
        const jours = dateEntree ? differenceInDays(dateRetour, dateEntree) : null
        const photos = (p as any).photos || {}
        const imgUrls = p.imageUrls || []
        const photo = photos.face || imgUrls[0] || (p as any).imageUrl || null
        return {
          id: p.id,
          nom: p.nom || p.sku || 'Sans nom',
          marque: p.marque || '',
          prix: p.prix || 0,
          jours,
          photo: photo as string | null,
          trigramme: (p as any).trigramme || p.sku?.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || '',
        }
      })
      .sort((a, b) => (b.jours ?? 0) - (a.jours ?? 0))
      .slice(0, 20)
  }, [produits, currentMonthStart, currentMonthEnd, isAdmin, chineuseTrigramme])

  // Moyenne CA par jour de la semaine (filtré par mois sélectionné)
  const bestWeekdays = useMemo(() => {
    if (!isAdmin) return []
    const joursSemaine = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
    const days = eachDayOfInterval({ start: currentMonthStart, end: currentMonthEnd })
    const dayCountInMonth = new Map<number, number>()
    days.forEach(d => {
      const dow = d.getDay()
      dayCountInMonth.set(dow, (dayCountInMonth.get(dow) || 0) + 1)
    })

    const map = new Map<number, { ca: number; count: number }>()
    ventesCurrentMonth.forEach(v => {
      const date = getDateVente(v)
      if (!date) return
      const dow = date.getDay()
      const current = map.get(dow) || { ca: 0, count: 0 }
      map.set(dow, {
        ca: current.ca + (v.prixVenteReel || v.prix || 0),
        count: current.count + 1,
      })
    })

    return Array.from(map.entries())
      .map(([dow, data]) => ({
        dow,
        label: joursSemaine[dow],
        ca: data.ca,
        moyenne: Math.round(data.ca / (dayCountInMonth.get(dow) || 1)),
        count: data.count,
      }))
      .sort((a, b) => b.moyenne - a.moyenne)
  }, [ventesCurrentMonth, currentMonthStart, currentMonthEnd, isAdmin])

  // Meilleures heures de vente
  const bestHours = useMemo(() => {
    if (!isAdmin) return []
    const hourMap = new Map<number, { ca: number; count: number }>()

    ventesCurrentMonth.forEach(v => {
      const date = getDateVente(v)
      if (!date) return
      const hour = date.getHours()
      const current = hourMap.get(hour) || { ca: 0, count: 0 }
      hourMap.set(hour, {
        ca: current.ca + (v.prixVenteReel || v.prix || 0),
        count: current.count + 1,
      })
    })

    return Array.from(hourMap.entries())
      .map(([hour, data]) => ({ hour, ...data }))
      .sort((a, b) => b.count - a.count)
  }, [ventesCurrentMonth, isAdmin])

  const monthEvents = useMemo(() => getMonthEvents(selectedMonth, selectedYear), [selectedMonth, selectedYear])

  const prixParTranche = useMemo(() => {
    const tranches = [
      [0,50],[50,100],[100,200],[200,300],[300,400],[400,500],
      [500,600],[600,700],[700,800],[800,900],[900,1000],
      [1000,2000],[2000,3000],[3000,Infinity]
    ]
    const colors = ['#e0e7ff','#c7d2fe','#a5b4fc','#818cf8','#6366f1','#4f46e5','#4338ca','#3730a3','#312e81','#22209C','#1e1b4b','#171533','#100e24','#0a0914']
    const data = tranches.map(([min,max], i) => {
      const ca = ventesCurrentMonth
        .filter(v => { const p = v.prixVenteReel || v.prix || 0; return p >= min && p < max })
        .reduce((s, v) => s + (v.prixVenteReel || v.prix || 0), 0)
      return { name: max === Infinity ? `${min}€+` : `${min}-${max}€`, ca, color: colors[i] }
    }).filter(d => d.ca > 0)
    const total = data.reduce((s, d) => s + d.ca, 0)
    return data.map(d => ({ ...d, pct: total > 0 ? Math.round(d.ca / total * 100) : 0 }))
  }, [ventesCurrentMonth])

  const benefParTranche = useMemo(() => {
    if (!isAdmin) return []
    const tranches = [
      [0,50],[50,100],[100,200],[200,300],[300,400],[400,500],
      [500,600],[600,700],[700,800],[800,900],[900,1000],
      [1000,2000],[2000,3000],[3000,Infinity]
    ]
    const colors = ['#d1fae5','#a7f3d0','#6ee7b7','#34d399','#10b981','#059669','#047857','#065f46','#064e3b','#022c22','#1a1a2e','#111827','#0f0f1a','#0a0a12']
    const data = tranches.map(([min,max], i) => {
      const items = ventesCurrentMonth.filter(v => { const p = v.prixVenteReel || v.prix || 0; return p >= min && p < max })
      const benef = items.reduce((s, v) => {
        const prix = v.prixVenteReel || v.prix || 0
        const tri = (v as any).trigramme || ''
        const isNR = isHousePurchaseTrigramme(tri)
        if (isNR) return s + prix
        const dep = deposants.find(d => d.trigramme === tri)
        const taux = dep?.taux ?? 0
        return s + Math.round(prix * taux / 100)
      }, 0)
      return { name: max === Infinity ? `${min}€+` : `${min}-${max}€`, ca: benef, color: colors[i] }
    }).filter(d => d.ca > 0)
    const total = data.reduce((s, d) => s + d.ca, 0)
    return data.map(d => ({ ...d, pct: total > 0 ? Math.round(d.ca / total * 100) : 0 }))
  }, [ventesCurrentMonth, deposants, isAdmin])

  // Répartition Vintage vs Upcycling (admin only)
  // Upcycling = maisons de création NR : Maison Mascarello (IP… non → voir codes),
  // codes SKU : IP (Ines Pineau), TDO (Tête d'Orange), STRC (Strass Chro),
  // UPZ (Upznshit), AGE (Âge Paris), DISI (Digger Sister). Tout le reste = vintage.
  const vintageVsUpcycling = useMemo(() => {
    if (!isAdmin) return []
    const UPCYCLING_CODES = ['STRC', 'DISI', 'TDO', 'UPZ', 'AGE', 'IP']
    let vintageCA = 0, vintageCount = 0, upCA = 0, upCount = 0
    ventesCurrentMonth.forEach(v => {
      const prix = v.prixVenteReel || v.prix || 0
      const sku = (v.sku || '').toUpperCase()
      const tri = ((v as any).trigramme || '').toUpperCase()
      const isUp = UPCYCLING_CODES.some(c => tri === c || sku.startsWith(c))
      if (isUp) { upCA += prix; upCount++ } else { vintageCA += prix; vintageCount++ }
    })
    const total = vintageCA + upCA
    return [
      { name: 'Vintage', ca: vintageCA, count: vintageCount, color: '#22209C', pct: total > 0 ? Math.round(vintageCA / total * 100) : 0 },
      { name: 'Upcycling', ca: upCA, count: upCount, color: '#10b981', pct: total > 0 ? Math.round(upCA / total * 100) : 0 },
    ].filter(d => d.ca > 0)
  }, [ventesCurrentMonth, isAdmin])

  const topMarques = useMemo(() => {
    const map = new Map<string, { ca: number; count: number; displayName: string }>()
    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const m = produit?.marque || ''
      if (!m || m.length < 2) return
      const ml = m.toLowerCase().trim()
      if (ml.startsWith('made in') || ml.startsWith('vintage') || ml === 'bombardier' || ml === 'morgan' || ml === 'âge paris' || ml === 'age paris') return
      const isChineuse = deposants.some(d => d.nom?.toLowerCase() === ml || d.email?.split('@')[0]?.toLowerCase() === ml)
      if (isChineuse) return
      const display = ml.replace(/\b\p{L}/gu, c => c.toUpperCase())
      const cur = map.get(ml) || { ca: 0, count: 0, displayName: display }
      map.set(ml, { ca: cur.ca + (v.prixVenteReel || (v as any).prix || 0), count: cur.count + 1, displayName: cur.displayName })
    })
    const sorted = Array.from(map.entries()).sort((a, b) => b[1].ca - a[1].ca).slice(0, 12)
    const maxCA = sorted[0]?.[1].ca || 1
    return sorted.map(([, data]) => ({ name: data.displayName, ca: data.ca, count: data.count, pct: Math.round((data.ca / maxCA) * 100) }))
  }, [ventesCurrentMonth, deposants])

  const topCouleurs = useMemo(() => {
    const map = new Map<string, { ca: number; count: number }>()
    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const c = produit?.color || ''
      if (!c) return
      const cur = map.get(c) || { ca: 0, count: 0 }
      map.set(c, { ca: cur.ca + (v.prixVenteReel || v.prix || 0), count: cur.count + 1 })
    })
    const sorted = Array.from(map.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 10)
    const maxCount = sorted[0]?.[1].count || 1
    return sorted.map(([name, data]) => ({ name, ...data, pct: Math.round((data.count / maxCount) * 100) }))
  }, [ventesCurrentMonth])

  const topMatieres = useMemo(() => {
    const map = new Map<string, { ca: number; count: number }>()
    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const m = produit?.material || ''
      if (!m) return
      const cur = map.get(m) || { ca: 0, count: 0 }
      map.set(m, { ca: cur.ca + (v.prixVenteReel || v.prix || 0), count: cur.count + 1 })
    })
    const sorted = Array.from(map.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 10)
    const maxCount = sorted[0]?.[1].count || 1
    return sorted.map(([name, data]) => ({ name, ...data, pct: Math.round((data.count / maxCount) * 100) }))
  }, [ventesCurrentMonth])

  const topMotifs = useMemo(() => {
    const map = new Map<string, { ca: number; count: number }>()
    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const m = produit?.motif || ''
      if (!m) return
      const cur = map.get(m) || { ca: 0, count: 0 }
      map.set(m, { ca: cur.ca + (v.prixVenteReel || v.prix || 0), count: cur.count + 1 })
    })
    const sorted = Array.from(map.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 10)
    const maxCount = sorted[0]?.[1].count || 1
    return sorted.map(([name, data]) => ({ name, ...data, pct: Math.round((data.count / maxCount) * 100) }))
  }, [ventesCurrentMonth])

  const topModeles = useMemo(() => {
    const map = new Map<string, { ca: number; count: number }>()
    ventesCurrentMonth.forEach(v => {
      const produit = v.produitId ? produitsMap.get(v.produitId) : null
      const m = produit?.modele || ''
      if (!m) return
      const cur = map.get(m) || { ca: 0, count: 0 }
      map.set(m, { ca: cur.ca + (v.prixVenteReel || v.prix || 0), count: cur.count + 1 })
    })
    const sorted = Array.from(map.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 10)
    const maxCount = sorted[0]?.[1].count || 1
    return sorted.map(([name, data]) => ({ name, ...data, pct: Math.round((data.count / maxCount) * 100) }))
  }, [ventesCurrentMonth])

  // Classement vendeuses par CA (admin only)
  const classementVendeuses = useMemo(() => {
    if (!isAdmin) return []
    const map = new Map<string, { ca: number; ventes: number }>()

    ventesCurrentMonth.forEach(v => {
      const date = getDateVente(v)
      if (!date) return
      const dateStr = format(date, 'yyyy-MM-dd')
      const hour = date.getHours()

      const slot1220 = planningSlots[`${dateStr}_12-20`]
      const slot1117 = planningSlots[`${dateStr}_11-17`]

      let vendeuseId: string | null = null
      if (slot1220 && slot1117) {
        // Poste matin (11-18) jusqu'à l'arrivée du poste soir à 14h, sinon poste soir (14-20).
        vendeuseId = hour < 14 ? slot1117 : slot1220
      } else {
        vendeuseId = slot1220 || slot1117 || null
      }

      if (!vendeuseId) return
      const current = map.get(vendeuseId) || { ca: 0, ventes: 0 }
      map.set(vendeuseId, {
        ca: current.ca + (v.prixVenteReel || v.prix || 0),
        ventes: current.ventes + 1,
      })
    })

    return Array.from(map.entries())
      .map(([id, data]) => {
        const vend = vendeusesList.find(v => v.id === id)
        return { id, nom: vend?.prenom || id, couleur: vend?.couleur || '#999', ...data }
      })
      .sort((a, b) => b.ca - a.ca)
  }, [ventesCurrentMonth, planningSlots, vendeusesList, isAdmin])

  // Chineuses actives ce mois
  const chineusesActives = new Set(ventesCurrentMonth.map(v => v.chineur).filter(Boolean)).size

  const getMedal = (index: number) => {
    if (index === 0) return '🥇'
    if (index === 1) return '🥈'
    if (index === 2) return '🥉'
    return `${index + 1}.`
  }

  /** Taux de marge en % (marge HT / CA TTC), 0 si pas de CA. */
  const tauxMarge = (marge: number | undefined, ca: number | undefined) =>
    ca && ca > 0 ? Math.round(((marge || 0) / ca) * 100) : 0

  // Barre annuelle : la valeur de l'année en cours en barre pleine, l'an passé
  // en repère (trait + point) posé à sa hauteur sur la même barre, et les
  // chiffres écrits au-dessus (pas besoin de survoler).
  //   `background` (fourni par recharts) donne le haut et la hauteur de la zone
  //   de tracé → on convertit une valeur en Y via le domaine [0, yMaxAnnuel].
  const BarreAnnuelle = ({ x, y, width, height, background, payload, prevKey, fill, markerColor, withStats }: any) => {
    const prev = payload?.[prevKey] || 0
    const valeur = payload?.[withStats ? 'ca' : 'marge'] || 0
    const yPour = (v: number) => {
      if (background && yMaxAnnuel > 0) return background.y + background.height * (1 - v / yMaxAnnuel)
      // Filet : si recharts ne fournit pas la zone de tracé, on déduit l'échelle
      // de la barre elle-même (impossible si elle vaut 0).
      if (valeur > 0 && height > 0) return y + height - (v * height) / valeur
      return null
    }
    const yPrev = yPour(prev)
    const cx = x + width / 2
    const haut = Math.min(y, yPrev ?? y)
    return (
      <g>
        <rect x={x} y={y} width={width} height={Math.max(height, 0)} rx={3} fill={fill} />
        {yPrev !== null && prev > 0 && (
          <g>
            <line x1={x - 3} x2={x + width + 3} y1={yPrev} y2={yPrev} stroke={markerColor} strokeWidth={2} />
            <circle cx={cx} cy={yPrev} r={2.5} fill={markerColor} />
          </g>
        )}
        <text x={cx} y={haut - 16} textAnchor="middle" style={{ fontSize: 10 }} fill={fill} fontWeight={600}>
          {formatPrix(valeur)} €
        </text>
        <text x={cx} y={haut - 5} textAnchor="middle" style={{ fontSize: 9 }} fill="#9ca3af">
          {withStats
            ? `${payload?.ventes || 0} v. · panier ${formatPrix(payload?.panier || 0)} €`
            // Taux de marge du mois : marge HT / CA TTC
            : `${tauxMarge(payload?.marge, payload?.ca)}% du CA`}
        </text>
      </g>
    )
  }

  // Tooltip du graphique annuel : CA + marge des deux années, avec le nombre
  // de ventes et le panier moyen (pas de barre dédiée pour ces deux-là).
  const AnnualTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null
    const d = payload[0].payload
    const ligne = (annee: number, ca: number, marge: number, ventes: number, panier: number, color: string) => (
      <div className="mt-1.5 first:mt-0">
        <div className="flex items-center gap-1.5 font-semibold text-gray-900">
          <span className="w-2 h-2 rounded-sm inline-block" style={{ background: color }} />
          {annee}
        </div>
        <div className="text-gray-600">CA {formatPrix(ca)} € TTC · Marge {formatPrix(marge)} € HT ({tauxMarge(marge, ca)}%)</div>
        <div className="text-gray-400">{ventes} vente{ventes > 1 ? 's' : ''} · panier moyen {formatPrix(panier)} €</div>
      </div>
    )
    return (
      <div className="bg-white rounded-md border border-gray-200 shadow-sm px-2.5 py-2" style={{ fontSize: '11px' }}>
        <div className="font-semibold text-gray-900 mb-1">{label}</div>
        {ligne(selectedYear, d.ca, d.marge, d.ventes, d.panier, '#22209C')}
        {ligne(selectedYear - 1, d.caPrecedent, d.margePrecedente, d.ventesPrecedent, d.panierPrecedent, '#d1d5db')}
      </div>
    )
  }

  const KpiCard = ({ title, value, unit, evolution, icon: Icon, color }: any) => (
    <div className="bg-white rounded-lg p-3 shadow-sm border border-gray-100">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs text-gray-500">{title}</span>
        <div className={`p-1.5 rounded-md ${color}`}>
          <Icon size={14} className="text-white" />
        </div>
      </div>
      <div className="flex items-end gap-1.5">
        <span className="text-xl font-bold text-gray-900">{value}</span>
        <span className="text-gray-400 text-xs mb-0.5">{unit}</span>
      </div>
      {evolution !== null && evolution !== undefined && (
        <div className={`flex items-center gap-1 mt-1 text-xs ${parseFloat(evolution) >= 0 ? 'text-green-600' : 'text-red-500'}`}>
          {parseFloat(evolution) >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
          <span>{parseFloat(evolution) >= 0 ? '+' : ''}{evolution}%</span>
        </div>
      )}
    </div>
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#22209C]" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-gray-900">{isAdmin ? 'Performance' : 'Mes Performances'}</h1>
          <p className="text-gray-400 text-xs">
            {isAdmin ? `${ventesTotalCount} ventes totales • ` : ''}{ventesCurrentMonth.length} vente{ventesCurrentMonth.length > 1 ? 's' : ''} ce mois
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => { setRefreshing(true); setRefreshKey(k => k + 1) }}
            disabled={refreshing}
            title="Rafraîchir"
            className="p-1.5 rounded-md border border-gray-200 text-gray-400 hover:text-[#22209C] hover:border-[#22209C]/30 disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <Calendar size={14} className="text-gray-400" />
          <select
            value={`${selectedYear}_${selectedMonth}`}
            onChange={(e) => {
              const [y, m] = e.target.value.split('_')
              setSelectedYear(parseInt(y))
              setSelectedMonth(parseInt(m))
            }}
            className="border border-gray-200 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#22209C]/20 focus:border-[#22209C]"
          >
            {availableMonths.map(({ year, month, label }) => (
              <option key={`${year}_${month}`} value={`${year}_${month}`}>{label}</option>
            ))}
            {/* Vues année entière (agrégées) en bas de la liste */}
            {Array.from(new Set(availableMonths.map(m => m.year))).sort((a, b) => b - a).map(year => (
              <option key={`year_${year}`} value={`${year}_-1`}>Année {year}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPIs */}
      <div className={`grid ${
        isAcheteuseView ? 'grid-cols-2 lg:grid-cols-5'
        : (isAdmin || chineuseTrigramme === 'NR') ? 'grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-2 lg:grid-cols-3'
      } gap-3`}>
        <KpiCard title="Volume d'affaires" value={formatPrix(totalCA)} unit="€ TTC" evolution={caEvolution} icon={Euro} color="bg-[#22209C]" />
        <KpiCard title="Ventes" value={totalVentes} unit="articles" evolution={ventesEvolution} icon={ShoppingBag} color="bg-emerald-500" />
        <KpiCard title="Panier moyen" value={panierMoyen} unit="€" evolution={panierEvolution} icon={TrendingUp} color="bg-amber-500" />
        {isAdmin && (
          <KpiCard title="Marge" value={formatPrix(classementChineuses.reduce((s, c) => s + c.benef, 0))} unit="€ HT" evolution={totalCA > 0 ? String(Math.round(classementChineuses.reduce((s, c) => s + c.benef, 0) / totalCA * 100)) : null} icon={Award} color="bg-pink-500" />
        )}
        {!isAdmin && isHousePurchaseTrigramme(chineuseTrigramme) && (() => {
          // Acheteuse : marge brute HT (= marge TVA déduite), même chiffre que le P&L.
          const marge = isAcheteuseView ? margeBruteHtAcheteuse : totalMargeNetteNR
          return <KpiCard title={isAcheteuseView ? 'Marge brute HT' : 'Marge nette'} value={formatPrix(marge)} unit="€ HT" evolution={totalCA > 0 ? String(Math.round(marge / totalCA * 100)) : null} icon={Award} color="bg-pink-500" />
        })()}
        {isAcheteuseView && (
          <KpiCard title="Bonus" value={formatPrix(bonusAcheteuse)} unit="€" icon={Star} color="bg-[#09B1BA]" />
        )}
      </div>

      {/* Note de l'équipe */}
      {isAdmin ? (
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-3">
            <MessageCircle className="text-[#22209C]" size={16} />
            <h2 className="text-sm font-semibold text-gray-900">Note pour les chineuses</h2>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <select
              value={selectedNoteTrigramme}
              onChange={(e) => { setSelectedNoteTrigramme(e.target.value); setNoteLoaded(false); setShowHistorique(false); setNoteHistorique([]) }}
              className="border border-gray-200 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#22209C]/20"
            >
              <option value="">Sélectionner une chineuse…</option>
              {deposants.filter(d => d.trigramme).map(d => (
                <option key={d.id} value={d.trigramme}>{d.trigramme} — {d.nom || d.email}</option>
              ))}
            </select>
          </div>
          {selectedNoteTrigramme && noteLoaded && (
            <div className="space-y-2">
              {noteText && (
                <div className="bg-gray-50 rounded-md px-3 py-2 border border-gray-100">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 mb-1">Note actuelle</p>
                  <p className="text-xs text-gray-700 whitespace-pre-wrap">{noteText}</p>
                  {noteUpdatedAt && (
                    <p className="text-[10px] text-gray-400 mt-1">
                      Modifié par {noteUpdatedBy} le {format(noteUpdatedAt, 'd MMM yyyy à HH:mm', { locale: fr })}
                    </p>
                  )}
                </div>
              )}
              <textarea
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder={noteText ? 'Écrire une nouvelle note (remplacera l’actuelle)…' : 'Écrire un mot pour cette chineuse…'}
                className="w-full border border-gray-200 rounded-md px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#22209C]/20 resize-none"
                rows={3}
              />
              <div className="flex items-center justify-end">
                <div className="ml-auto flex gap-2">
                  <button
                    onClick={async () => { setShowHistorique(!showHistorique); if (!showHistorique) await loadHistorique(noteTrigramme) }}
                    className="px-3 py-1.5 border border-gray-200 text-gray-500 text-xs font-medium rounded-md hover:bg-gray-50"
                  >
                    {showHistorique ? 'Masquer' : 'Anciennes notes'}
                  </button>
                  <button
                    onClick={saveNote}
                    disabled={noteSaving || !newNoteText.trim()}
                    className="px-4 py-1.5 bg-[#22209C] text-white text-xs font-medium rounded-md hover:bg-[#22209C]/90 disabled:opacity-50"
                  >
                    {noteSaving ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                </div>
              </div>
              {showHistorique && (
                <div className="mt-3 border-t pt-3 space-y-2">
                  {loadingHistorique ? (
                    <p className="text-xs text-gray-400">Chargement…</p>
                  ) : noteHistorique.length === 0 ? (
                    <p className="text-xs text-gray-400">Aucune note archivée.</p>
                  ) : noteHistorique.map((n, i) => (
                    <div key={i} className="bg-gray-50 rounded p-2 text-xs flex gap-2 items-start">
                      <div className="flex-1">
                        <p className="text-gray-700 whitespace-pre-wrap">{n.message}</p>
                        <p className="text-gray-400 mt-1">{format(n.updatedAt, 'd MMM yyyy à HH:mm', { locale: fr })} · {n.updatedBy}</p>
                      </div>
                      <button onClick={() => deleteHistoriqueNote(i)} className="text-gray-300 hover:text-red-400 shrink-0 mt-0.5">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : noteLoaded && noteText ? (
        <div className="bg-gradient-to-r from-[#22209C]/5 to-purple-50 rounded-lg p-4 border border-[#22209C]/10">
          <div className="flex items-center gap-2 mb-2">
            <MessageCircle className="text-[#22209C]" size={14} />
            <h3 className="text-sm font-semibold text-gray-900">Mot de l&apos;équipe</h3>
          </div>
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{noteText}</p>
          {noteUpdatedAt && (
            <p className="text-xs text-gray-400 mt-2">{format(noteUpdatedAt, 'd MMM yyyy', { locale: fr })}</p>
          )}
        </div>
      ) : null}

      {/* ============================== */}
      {/* SOURCING : Chineuses & Produit */}
      {/* ============================== */}

      {isAdmin ? (
        /* ADMIN: Classement Chineuses + Top Catégories côte à côte */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          {/* Classement Chineuses */}
          <div className="lg:col-span-3">
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-3">
              <Award className="text-amber-500" size={16} />
              <h2 className="text-sm font-semibold text-gray-900">Classement Chineuses</h2>
              <span className="text-xs text-gray-400">{periodLabel}</span>
            </div>
            {classementChineuses.length === 0 ? (
              <p className="text-gray-400 text-center py-4 text-xs">Aucune vente ce mois</p>
            ) : (
              <div><div className="hidden lg:grid grid-cols-2 gap-4">
                {[0, 1].map(col => (
                  <table key={col} className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>#</th>
                        <th className="text-left py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Chineuse</th>
                        <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>CA</th>
                        <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Ventes</th>
                        <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Marge</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classementChineuses
                        .slice(col * Math.ceil(classementChineuses.length / 2), (col + 1) * Math.ceil(classementChineuses.length / 2))
                        .map((c, i) => {
                          const realIndex = col * Math.ceil(classementChineuses.length / 2) + i
                          return (
                            <tr key={c.key} className={`border-b border-gray-50 ${realIndex < 3 ? 'bg-amber-50/30' : ''}`}>
                              <td className="py-1.5 px-1.5 text-sm">{getMedal(realIndex)}</td>
                              <td className="py-1.5 px-1.5">
                                <div className="flex items-center gap-2">
                                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#22209C] to-purple-500 flex items-center justify-center text-white font-bold" style={{ fontSize: '9px' }}>
                                    {c.trigramme}
                                  </div>
                                  <span className="font-medium text-gray-900">{c.nom.toUpperCase()}</span>
                                  {c.ventes === 0 && <button onClick={() => archiverChineuse(c.trigramme, c.nom)} className="ml-auto text-[10px] text-gray-400 hover:text-red-500">Archiver</button>}
                                </div>
                              </td>
                              <td className="py-1.5 px-1.5 text-right font-semibold text-gray-900"><span className="whitespace-nowrap">{formatPrix(c.ca)} €</span></td>
                              <td className="py-1.5 px-1.5 text-right text-gray-600">{c.ventes}</td>
                              <td className="py-1.5 px-1.5 text-right font-semibold text-green-600">{formatPrix(c.benef)} €</td>
                            </tr>
                          )
                        })}
                    </tbody>
                  </table>
                ))}
              </div>
              <div className="lg:hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="text-left py-2 px-1 font-medium text-gray-400 uppercase w-6" style={{ fontSize: '10px' }}>#</th>
                      <th className="text-left py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Chineuse</th>
                      <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>CA</th>
                      <th className="text-right py-2 px-1 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Ventes</th>
                      <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Marge</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(showAllChineuses ? classementChineuses : classementChineuses.slice(0, 10)).map((c, i) => (
                      <tr key={c.key} className={`border-b border-gray-50 ${i < 3 ? 'bg-amber-50/30' : ''}`}>
                        <td className="py-1.5 px-1 text-xs text-gray-500 w-6">{getMedal(i)}</td>
                        <td className="py-1.5 px-1.5">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#22209C] to-purple-500 flex items-center justify-center text-white font-bold" style={{ fontSize: '9px' }}>{c.trigramme}</div>
                            <span className="font-medium text-gray-900">{c.nom.toUpperCase()}</span>
                                  {c.ventes === 0 && <button onClick={() => archiverChineuse(c.trigramme, c.nom)} className="ml-auto text-[10px] text-gray-400 hover:text-red-500">Archiver</button>}
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-semibold text-gray-900 whitespace-nowrap">{formatPrix(c.ca)} €</td>
                        <td className="py-1.5 px-1 text-right text-gray-600">{c.ventes}</td>
                        <td className="py-1.5 px-1.5 text-right font-semibold text-green-600 whitespace-nowrap">{formatPrix(c.benef)} €</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {classementChineuses.length > 10 && (
                  <button onClick={() => setShowAllChineuses(!showAllChineuses)} className="w-full mt-2 py-2 text-xs text-[#22209C] font-medium border border-gray-200 rounded-lg hover:bg-gray-50">
                    {showAllChineuses ? 'Réduire ▲' : `Voir tout (${classementChineuses.length}) ▼`}
                  </button>
                )}
              </div>
              </div>
            )}
          </div>
          </div>
          {/* Top Catégories */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Catégories</h3>
            {topCategories.length === 0 ? (
              <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
            ) : (
              <div className="space-y-2.5">
                {topCategories.map((item, i) => (
                  <div key={item.cat} className="flex items-center gap-2">
                    <span className="text-sm w-5 shrink-0">{getMedal(i)}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="text-gray-700 font-medium truncate">{item.cat}</span>
                        <span className="text-gray-500 shrink-0 ml-2">{formatPrix(item.ca)} €</span>
                      </div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#22209C] rounded-full" style={{ width: `${item.pct}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CHINEUSE: Top Catégories + Répartition côte à côte */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {isAcheteuseView && pl ? (
          <PLAcheteuse pl={pl} />
        ) : (
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Mes Top Catégories</h3>
          {topCategories.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2.5">
              {topCategories.map((item, i) => (
                <div key={item.cat} className="flex items-center gap-2">
                  <span className="text-sm w-5 shrink-0">{getMedal(i)}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-gray-700 font-medium truncate">{item.cat}</span>
                      <span className="text-gray-500 shrink-0 ml-2">{formatPrix(item.ca)} €</span>
                    </div>
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#22209C] rounded-full" style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900 mb-3">Répartition par tranche de prix</h2>
          <p className="text-xs text-gray-500 font-medium text-center mb-1">Chiffre d&apos;affaires</p>
          <div className="flex justify-center">
            <div className="w-[420px] h-[420px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={prixParTranche} dataKey="ca" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100} strokeWidth={1} startAngle={90} endAngle={-270} label={({ name, pct, value, cx, cy, midAngle, outerRadius }) => { const RADIAN = Math.PI / 180; const radius = outerRadius + 28; const x = cx + radius * Math.cos(-midAngle * RADIAN); const y = cy + radius * Math.sin(-midAngle * RADIAN); const anchor = x > cx ? 'start' : 'end'; return (<g><text x={x} y={y - 7} textAnchor={anchor} fontSize={12} fontWeight="700" fill="#111827">{name}</text><text x={x} y={y + 7} textAnchor={anchor} fontSize={10} fill="#6b7280">{pct}% · {formatPrix(value)} €</text></g>); }} labelLine={{ stroke: '#9ca3af', strokeWidth: 0.5 }}>
                    {prixParTranche.map((d, i) => <Cell key={i} fill={d.color} />)}
                    <Label value={`${formatPrix(totalCA)} €`} position="center" fontSize={16} fontWeight="700" fill="#111827" />
                  </Pie>
                  <Tooltip formatter={(v: number) => `${formatPrix(v)} €`} contentStyle={{ fontSize: '11px', borderRadius: '6px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Fast Sellers */}
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-1.5 mb-3">
            <Zap className="text-orange-500" size={14} />
            <h3 className="text-sm font-semibold text-gray-900">{isAdmin ? 'Fast Sellers' : 'Mes Fast Sellers'}</h3>
            <span className="text-xs text-gray-400">&lt; 1 semaine · {topFastSellers.length}</span>
          </div>
          {topFastSellers.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[700px] overflow-y-auto">
              {topFastSellers.map((item, i) => (
                <div key={item.id} className="border border-gray-100 rounded-lg overflow-hidden">
                  {item.photo ? (
                    <img src={item.photo} alt={item.nom} className="w-full h-24 object-cover" />
                  ) : (
                    <div className="w-full h-24 bg-gray-100 flex items-center justify-center text-gray-300 text-xs">No photo</div>
                  )}
                  <div className="p-1.5">
                    <p className="text-xs font-medium text-gray-900 line-clamp-2 leading-tight">{item.nom}</p>
                    {item.marque && <p className="text-gray-400 truncate" style={{ fontSize: '9px' }}>{item.marque}</p>}
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-gray-500" style={{ fontSize: '10px' }}>{formatPrix(item.prix)} €</span>
                      <span className={`text-xs font-semibold px-1 py-0.5 rounded ${item.jours === 0 ? 'bg-green-100 text-green-700' : item.jours <= 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600'}`}>
                        {item.jours === 0 ? '0j' : `${item.jours}j`}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      {/* Invendus */}
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-1.5 mb-3">
            <Package className="text-red-400" size={14} />
            <h3 className="text-sm font-semibold text-gray-900">{isAdmin ? 'Invendus récupérés' : 'Mes invendus récupérés'}</h3>
            <span className="text-xs text-gray-400">{topInvendus.length} pièce{topInvendus.length > 1 ? 's' : ''}</span>
          </div>
          {topInvendus.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucun invendu ce mois</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[700px] overflow-y-auto">
              {topInvendus.map((item) => (
                <div key={item.id} className="border border-gray-100 rounded-lg overflow-hidden">
                  {item.photo ? (
                    <img src={item.photo} alt={item.nom} className="w-full h-24 object-cover opacity-70" />
                  ) : (
                    <div className="w-full h-24 bg-gray-100 flex items-center justify-center text-gray-300 text-xs">No photo</div>
                  )}
                  <div className="p-1.5">
                    <p className="text-xs font-medium text-gray-900 line-clamp-2 leading-tight">{item.nom}</p>
                    {item.marque && <p className="text-gray-400 truncate" style={{ fontSize: '9px' }}>{item.marque}</p>}
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-gray-500" style={{ fontSize: '10px' }}>{formatPrix(item.prix)} €</span>
                      <span className="text-xs font-semibold px-1 py-0.5 rounded bg-red-100 text-red-700">
                        {item.jours !== null ? `${item.jours}j` : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div></div>

      {/* Répartition CA par tranche de prix (admin only, chineuse l'a dans le bloc catégories) */}
      {isAdmin && (<div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Répartition par tranche de prix</h2>
        <div className={`grid ${isAdmin ? 'grid-cols-1 lg:grid-cols-2 gap-6' : 'grid-cols-1'}`}>
          <div>
            <p className="text-xs text-gray-500 font-medium text-center mb-1">Chiffre d&apos;affaires</p>
            <div className="flex justify-center">
              <div className="w-[420px] h-[420px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={prixParTranche} dataKey="ca" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100} strokeWidth={1} startAngle={90} endAngle={-270} label={({ name, pct, value, cx, cy, midAngle, outerRadius }) => { const RADIAN = Math.PI / 180; const radius = outerRadius + 28; const x = cx + radius * Math.cos(-midAngle * RADIAN); const y = cy + radius * Math.sin(-midAngle * RADIAN); const anchor = x > cx ? 'start' : 'end'; return (<g><text x={x} y={y - 7} textAnchor={anchor} fontSize={12} fontWeight="700" fill="#111827">{name}</text><text x={x} y={y + 7} textAnchor={anchor} fontSize={10} fill="#6b7280">{pct}% · {formatPrix(value)} €</text></g>); }} labelLine={{ stroke: '#9ca3af', strokeWidth: 0.5 }}>
                      {prixParTranche.map((d, i) => <Cell key={i} fill={d.color} />)}
                      <Label value={`${formatPrix(totalCA)} €`} position="center" fontSize={16} fontWeight="700" fill="#111827" />
                    </Pie>
                    <Tooltip formatter={(v: number) => `${formatPrix(v)} €`} contentStyle={{ fontSize: '11px', borderRadius: '6px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          {isAdmin && (
          <div>
            <p className="text-xs text-gray-500 font-medium text-center mb-1">Marge</p>
            <div className="flex justify-center">
              <div className="w-[420px] h-[420px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={benefParTranche} dataKey="ca" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100} strokeWidth={1} startAngle={90} endAngle={-270} label={({ name, pct, value, cx, cy, midAngle, outerRadius }) => { const RADIAN = Math.PI / 180; const radius = outerRadius + 28; const x = cx + radius * Math.cos(-midAngle * RADIAN); const y = cy + radius * Math.sin(-midAngle * RADIAN); const anchor = x > cx ? 'start' : 'end'; if (pct < 4) return null; return (<g><text x={x} y={y - 7} textAnchor={anchor} fontSize={12} fontWeight="700" fill="#111827">{name}</text><text x={x} y={y + 7} textAnchor={anchor} fontSize={10} fill="#6b7280">{pct}% · {formatPrix(value)} €</text></g>); }} labelLine={{ stroke: '#9ca3af', strokeWidth: 0.5 }}>
                      {benefParTranche.map((d, i) => <Cell key={i} fill={d.color} />)}
                      <Label value={`${formatPrix(benefParTranche.reduce((s, d) => s + d.ca, 0))} €`} position="center" fontSize={16} fontWeight="700" fill="#111827" />
                    </Pie>
                    <Tooltip formatter={(v: number) => `${formatPrix(v)} €`} contentStyle={{ fontSize: '11px', borderRadius: '6px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>)}

      {/* Répartition Vintage vs Upcycling (admin only) */}
      {isAdmin && (
      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Vintage vs Upcycling</h2>
        {vintageVsUpcycling.length === 0 ? (
          <p className="text-gray-400 text-center py-4 text-xs">Aucune vente ce mois</p>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="flex justify-center">
            <div className="w-[360px] h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={vintageVsUpcycling} dataKey="ca" nameKey="name" cx="50%" cy="50%" innerRadius={70} outerRadius={110} strokeWidth={1} startAngle={90} endAngle={-270} label={({ name, pct, value, cx, cy, midAngle, outerRadius }) => { const RADIAN = Math.PI / 180; const radius = outerRadius + 26; const x = cx + radius * Math.cos(-midAngle * RADIAN); const y = cy + radius * Math.sin(-midAngle * RADIAN); const anchor = x > cx ? 'start' : 'end'; return (<g><text x={x} y={y - 7} textAnchor={anchor} fontSize={12} fontWeight="700" fill="#111827">{name}</text><text x={x} y={y + 7} textAnchor={anchor} fontSize={10} fill="#6b7280">{pct}% · {formatPrix(value)} €</text></g>); }} labelLine={{ stroke: '#9ca3af', strokeWidth: 0.5 }}>
                    {vintageVsUpcycling.map((d, i) => <Cell key={i} fill={d.color} />)}
                    <Label value={`${formatPrix(totalCA)} €`} position="center" fontSize={16} fontWeight="700" fill="#111827" />
                  </Pie>
                  <Tooltip formatter={(v: number) => `${formatPrix(v)} €`} contentStyle={{ fontSize: '11px', borderRadius: '6px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="space-y-3">
            {vintageVsUpcycling.map(d => (
              <div key={d.name} className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline">
                    <span className="text-sm font-semibold text-gray-900">{d.name}</span>
                    <span className="text-sm font-bold" style={{ color: d.color }}>{d.pct}%</span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>{d.count} vente{d.count > 1 ? 's' : ''}</span>
                    <span>{formatPrix(d.ca)} €</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        )}
      </div>
      )}

      {/* ============================== */}
      {/* ANALYTICS PRODUIT              */}
      {/* ============================== */}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Marques</h3>
          {topMarques.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {topMarques.map((item, i) => (
                <div key={item.name} className="flex items-center gap-1.5">
                  <span className="text-xs w-4 shrink-0 text-gray-400">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-gray-700 font-medium truncate">{item.name}</span>
                      <span className="text-gray-400 shrink-0 ml-1" style={{ fontSize: '10px' }}>{item.count}p · {formatPrix(item.ca)} €</span>
                    </div>
                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#22209C] rounded-full" style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Couleurs</h3>
          {topCouleurs.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {topCouleurs.map((item, i) => {
                const colorMap: Record<string,string> = {'Noir':'#000','Blanc':'#fff','Écru':'#F5F5DC','Beige':'#D4B896','Camel':'#C19A6B','Marron':'#5C4033','Gris':'#808080','Anthracite':'#3D3D3D','Bleu marine':'#1E3A5F','Bleu ciel':'#87CEEB','Rouge':'#C41E3A','Bordeaux':'#6B1C23','Rose':'#E8B4B8','Vert':'#228B22','Kaki':'#6B6B47','Orange':'#E86100','Jaune':'#E8C547','Violet':'#6B3FA0','Doré':'#C5A048','Argenté':'#A8A8A8'}
                const bg = item.name === 'Multicolore' ? 'linear-gradient(135deg, #FF6B6B, #4ECDC4, #FFE66D, #A06CD5)' : undefined
                const bgColor = !bg ? (colorMap[item.name] || '#ccc') : undefined
                return (
                  <div key={item.name} className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-full border border-gray-200 shrink-0" style={{ background: bg, backgroundColor: bgColor }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="text-gray-700 font-medium truncate">{item.name}</span>
                        <span className="text-gray-400 shrink-0 ml-1" style={{ fontSize: '10px' }}>{item.count}p · {formatPrix(item.ca)} €</span>
                      </div>
                      <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gray-800 rounded-full" style={{ width: `${item.pct}%` }} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Matières</h3>
          {topMatieres.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {topMatieres.map((item, i) => (
                <div key={item.name} className="flex items-center gap-1.5">
                  <span className="text-xs w-4 shrink-0 text-gray-400">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-gray-700 font-medium truncate">{item.name}</span>
                      <span className="text-gray-400 shrink-0 ml-1" style={{ fontSize: '10px' }}>{item.count}p · {formatPrix(item.ca)} €</span>
                    </div>
                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Modèles</h3>
          {topModeles.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {topModeles.map((item, i) => (
                <div key={item.name} className="flex items-center gap-1.5">
                  <span className="text-xs w-4 shrink-0 text-gray-400">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-gray-700 font-medium truncate">{item.name}</span>
                      <span className="text-gray-400 shrink-0 ml-1" style={{ fontSize: '10px' }}>{item.count}p · {formatPrix(item.ca)} €</span>
                    </div>
                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-purple-500 rounded-full" style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Top Motifs</h3>
          {topMotifs.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {topMotifs.map((item, i) => (
                <div key={item.name} className="flex items-center gap-1.5">
                  <span className="text-xs w-4 shrink-0 text-gray-400">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-gray-700 font-medium truncate">{item.name}</span>
                      <span className="text-gray-400 shrink-0 ml-1" style={{ fontSize: '10px' }}>{item.count}p · {formatPrix(item.ca)} €</span>
                    </div>
                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-pink-500 rounded-full" style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ============================== */}
      {/* ÉQUIPE VENTE (admin only)      */}
      {/* ============================== */}

      {isAdmin && (
      <>
      {/* Classement Vendeuses */}
      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
        <div className="flex items-center gap-2 mb-3">
          <Users className="text-purple-500" size={16} />
          <h2 className="text-sm font-semibold text-gray-900">CA Vendeuses</h2>
          <span className="text-xs text-gray-400">{moisCourt[selectedMonth]} {selectedYear}</span>
        </div>
        {classementVendeuses.length === 0 ? (
          <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée (planning non rempli ?)</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>#</th>
                  <th className="text-left py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Vendeuse</th>
                  <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>CA</th>
                  <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Ventes</th>
                  <th className="text-right py-2 px-1.5 font-medium text-gray-400 uppercase" style={{ fontSize: '10px' }}>Moy.</th>
                </tr>
              </thead>
              <tbody>
                {classementVendeuses.map((v, i) => (
                  <tr key={v.id} className={`border-b border-gray-50 ${i < 3 ? 'bg-purple-50/30' : ''}`}>
                    <td className="py-1.5 px-1.5 text-sm">{getMedal(i)}</td>
                    <td className="py-1.5 px-1.5">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded-full shrink-0" style={{ backgroundColor: v.couleur }} />
                        <span className="font-medium text-gray-900">{v.nom}</span>
                      </div>
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-semibold text-gray-900">{formatPrix(v.ca)} €</td>
                    <td className="py-1.5 px-1.5 text-right text-gray-600">{v.ventes}</td>
                    <td className="py-1.5 px-1.5 text-right text-gray-600">{v.ventes > 0 ? Math.round(v.ca / v.ventes) : 0} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Meilleurs Jours + Heures de vente */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-1.5 mb-3">
            <Star className="text-yellow-500" size={14} />
            <h3 className="text-sm font-semibold text-gray-900">Meilleurs Jours</h3>
          </div>
          {bestWeekdays.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-2">
              {bestWeekdays.map((day, i) => {
                const maxMoy = bestWeekdays[0]?.moyenne || 1
                return (
                  <div key={day.dow} className="flex items-center gap-2">
                    <span className="text-sm w-5 shrink-0">{getMedal(i)}</span>
                    <span className="text-xs font-medium text-gray-700 w-16 shrink-0">{day.label}</span>
                    <div className="flex-1 h-4 bg-gray-50 rounded overflow-hidden">
                      <div className="h-full bg-amber-400 rounded" style={{ width: `${Math.round((day.moyenne / maxMoy) * 100)}%` }} />
                    </div>
                    <span className="text-xs font-bold text-gray-900 w-14 text-right">{formatPrix(day.moyenne)} €</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-1.5 mb-3">
            <Calendar className="text-blue-500" size={14} />
            <h3 className="text-sm font-semibold text-gray-900">Heures de vente</h3>
          </div>
          {bestHours.length === 0 ? (
            <p className="text-gray-400 text-center py-4 text-xs">Aucune donnée</p>
          ) : (
            <div className="space-y-1.5">
              {bestHours.map((item) => {
                const maxCount = bestHours[0]?.count || 1
                return (
                  <div key={item.hour} className="flex items-center gap-2 py-0.5">
                    <span className="text-xs text-gray-500 w-14 shrink-0 whitespace-nowrap">{item.hour}h-{item.hour + 1}h</span>
                    <div className="flex-1 h-4 bg-gray-50 rounded overflow-hidden">
                      <div className="h-full bg-[#22209C]/80 rounded" style={{ width: `${Math.round((item.count / maxCount) * 100)}%` }} />
                    </div>
                    <span className="text-xs font-medium text-gray-700 w-8 text-right">{item.count}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Graphique CA par jour */}
      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">{isYearMode ? 'CA mensuel' : 'CA journalier'}</h2>
        <div className={isYearMode ? 'h-96' : 'h-72'}>
          <ResponsiveContainer width="100%" height="100%">
            {isYearMode ? (
              // Vue année : 12 barres par an (courant vs précédent), plus lisible qu'une courbe
              <BarChart data={dailyData} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                <XAxis dataKey="jour" tick={{ fontSize: 10 }} stroke="#9ca3af" />
                <YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" tickFormatter={(v) => `${v}€`} width={45} domain={[0, yMaxAnnuel]} />
                <Tooltip cursor={{ fill: '#f9fafb' }} content={<AnnualTooltip />} />
                <Legend
                  wrapperStyle={{ fontSize: '11px' }}
                  payload={[
                    { value: `CA ${selectedYear}`, type: 'square', color: '#22209C' },
                    { value: `Marge ${selectedYear}`, type: 'square', color: '#ec4899' },
                    { value: `repère ${selectedYear - 1}`, type: 'line', color: '#6b7280' },
                  ]}
                />
                <Bar dataKey="ca" name={`CA ${selectedYear}`} shape={(props: any) => <BarreAnnuelle {...props} prevKey="caPrecedent" fill="#22209C" markerColor="#6b7280" withStats />} />
                <Bar dataKey="marge" name={`Marge ${selectedYear}`} shape={(props: any) => <BarreAnnuelle {...props} prevKey="margePrecedente" fill="#ec4899" markerColor="#be185d" />} />
              </BarChart>
            ) : (
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="jour" tick={{ fontSize: 10 }} stroke="#9ca3af" />
                <YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" tickFormatter={(v) => `${v}€`} width={45} />
                <Tooltip
                  formatter={(value: number) => [`${value} €`, '']}
                  contentStyle={{ borderRadius: '6px', border: '1px solid #e5e7eb', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="ca" name={moisCourt[selectedMonth]} stroke="#22209C" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="caPrecedent" name={moisCourt[selectedMonth - 1 < 0 ? 11 : selectedMonth - 1]} stroke="#d1d5db" strokeWidth={1.5} strokeDasharray="5 5" dot={false} />
                {monthEvents.map((evt, i) => (
                  <ReferenceArea key={i} x1={evt.dayStart} x2={evt.dayEnd} fill={evt.color} label={{ value: evt.label, position: 'insideTop', fontSize: 10, fontWeight: 600, fill: '#374151' }} />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
      </>
      )}
    </div>
  )
}
// ============================================================
// P&L acheteuse — remplace « Mes Top Catégories » sur sa page perf.
// Du montant investi jusqu'à la marge nette nette (frais vendeuse déduits).
// ============================================================
type PLData = {
  investi: number
  investiPieces: number
  ca: number
  caPieces: number
  achatMarchandise: number
  margeBruteTtc: number
  tva: number
  margeBruteHt: number
  transport: number
  bonusVendeuse: number
  fraisPaiement: number
  margeNette: number
  bonusAcheteuse: number
  fixeVendeuse: number
  nbMois: number
  margeNetteNette: number
}

function PLAcheteuse({ pl }: { pl: PLData }) {
  // `titre` = détail au survol : la ligne reste sur une seule hauteur.
  const Ligne = ({
    label, valeur, suffixe, titre, negatif, fort, total,
  }: {
    label: string; valeur: number; suffixe?: string; titre?: string
    negatif?: boolean; fort?: boolean; total?: boolean
  }) => (
    <div
      title={titre}
      className={`flex items-baseline justify-between gap-3 py-0.5 ${total ? 'border-t border-gray-200 mt-1 pt-1.5' : ''}`}
    >
      <span className={`text-xs truncate ${fort || total ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
        {label}
      </span>
      <span className="shrink-0 whitespace-nowrap">
        <span
          className={`tabular-nums ${total ? 'text-base font-bold' : 'text-xs font-semibold'} ${
            total
              ? valeur >= 0 ? 'text-green-600' : 'text-red-600'
              : negatif ? 'text-red-500' : fort ? 'text-gray-900' : 'text-gray-700'
          }`}
        >
          {negatif ? '\u2212 ' : ''}{formatPrix(Math.abs(valeur))} €
        </span>
        {suffixe && (
          <span className="text-[10px] text-gray-400 ml-2">
            <span className="mr-1.5">·</span>{suffixe}
          </span>
        )}
      </span>
    </div>
  )

  return (
    <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-100">
      <h3 className="text-sm font-semibold text-gray-900 mb-1.5">P&amp;L</h3>

      <Ligne
        label="Montant investi"
        valeur={pl.investi}
        suffixe={`${pl.investiPieces} pièce${pl.investiPieces > 1 ? 's' : ''}`}
        titre="Prix d'achat + transport des pièces achetées sur la période, vendues ou pas"
      />

      <div className="mt-1.5 pt-1.5 border-t border-gray-100">
        <Ligne
          label="Volume d'affaires"
          valeur={pl.ca}
          suffixe={`${pl.caPieces} pièce${pl.caPieces > 1 ? 's' : ''}`}
          fort
        />
        <Ligne label="Achat marchandise" valeur={pl.achatMarchandise} negatif titre="Prix d'achat des pièces vendues, hors transport" />
        <Ligne label="Marge brute TTC" valeur={pl.margeBruteTtc} titre="Ventes − achats, hors transport" />
        <Ligne label="TVA sur marge" valeur={pl.tva} negatif titre="Marge brute TTC × 20/120 (régime de la TVA sur marge)" />
        <Ligne label="Marge brute HT" valeur={pl.margeBruteHt} fort titre="Marge brute TTC − TVA" />
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-gray-100">
        <Ligne label="Transport" valeur={pl.transport} negatif titre="Frais de port des pièces vendues" />
        <Ligne label="Bonus vendeuse" valeur={pl.bonusVendeuse} negatif titre={`${TAUX_BONUS_VENDEUSE * 100} % du CA`} />
        <Ligne label="Frais de paiement" valeur={pl.fraisPaiement} negatif titre={`${TAUX_FRAIS_PAIEMENT * 100} % du CA`} />
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-gray-200">
        <Ligne
          label="Marge nette"
          valeur={pl.margeNette}
          fort
          titre="Marge brute HT − transport − bonus vendeuse − frais de paiement"
        />
        <Ligne label="Bonus acheteuse" valeur={pl.bonusAcheteuse} negatif titre="10 % de la marge nette (15 % au-delà de 4 000 €)" />
        <Ligne
          label="Fixe vendeuse"
          valeur={pl.fixeVendeuse}
          negatif
          titre={`${FIXE_VENDEUSE_JOURS} jours de ${FIXE_VENDEUSE_HEURES_PAR_JOUR} h au SMIC, charges patronales incluses${pl.nbMois > 1 ? ` × ${pl.nbMois} mois` : ''}`}
        />
      </div>

      <Ligne label="Marge nette nette" valeur={pl.margeNetteNette} total />
    </div>
  )
}
