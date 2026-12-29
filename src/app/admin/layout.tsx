  // app/admin/layout.tsx
  'use client'

  import { useEffect, useState } from 'react'
  import { useRouter, usePathname } from 'next/navigation'
  import { User, onAuthStateChanged } from 'firebase/auth'
  import { auth } from '@/lib/firebaseConfig'
  import { AdminProvider, useAdmin } from '@/lib/admin/context'
  import Link from 'next/link'
  import NotifsAutoSubscribe from '@/components/NotifsAutoSubscribe'
  import LogoutButton from '@/components/LogoutButton'
  import ResetNotifsButton from '@/components/ResetNotifsButton'
  import EnableNotifsButton from '@/components/EnableNotifsButton'
  import { EMAILS_PRINTEMPS } from '@/lib/ventesPrintemps'
  import { formatPrix } from '@/lib/formatPrix'

  const ADMIN_EMAIL = 'nouvelleriveparis@gmail.com'

  // =====================
  // NAVBAR COMPONENT
  // =====================
  function AdminNavbar() {
    const pathname = usePathname()
    const router = useRouter()
    const { selectedChineuse, setSelectedChineuse, chineusesList, produitsFiltres } = useAdmin()
    const [menuOpen, setMenuOpen] = useState(false)

    // Fermer le menu quand on change de page
    useEffect(() => {
      setMenuOpen(false)
    }, [pathname])

    // Stats rapides
    const actifs = produitsFiltres.filter(p => p.statut !== 'supprime' && p.statut !== 'retour' && !p.vendu && (p.quantite ?? 1) > 0)
    const stats = {
      pieces: actifs.reduce((sum, p) => sum + (p.quantite ?? 1), 0),
      // Valeur du stock au prix de vente, calculée sur les pièces déjà chargées (0 lecture)
      valeur: actifs.reduce((sum, p) => sum + (Number(p.prix) || 0) * (p.quantite ?? 1), 0),
    }

    const tabs = [
      { key: 'ajouter', label: 'Ajouter', href: '/admin/ajouter-produits' },  
      { key: 'produits', label: 'Produits', href: '/admin/nos-produits' },
      { key: 'ventes', label: 'Ventes', href: '/admin/nos-ventes' },
      { key: 'calendrier', label: 'Calendrier', href: '/chineuse/calendrier', chineuseOnly: true },
      {
        key: 'commandes',
        label: 'Commandes',
        href: '/admin/nos-commandes',
        adminOnly: true,
        matches: ['/admin/nos-commandes', '/admin/clientes', '/admin/demandes-clients'],
        dropdown: [
          { label: 'Commandes', href: '/admin/nos-commandes' },
          { label: 'Clientes', href: '/admin/clientes' },
          { label: 'Demandes clientes', href: '/admin/demandes-clients' },
        ],
      },
      { key: 'ebay', label: 'eBay', href: '/admin/ebay', adminOnly: true },
      { key: 'perf', label: 'Perf', href: '/admin/performance' },
      {
        key: 'financials',
        label: 'Financials',
        href: '/admin/marges',
        adminOnly: true,
        matches: ['/admin/marges', '/admin/pnl'],
        dropdown: [
          { label: 'Marges', href: '/admin/marges' },
          { label: 'P&L', href: '/admin/pnl' },
        ],
      },
      { key: 'achats', label: 'Achats', href: '/acheteuse/performance', adminOnly: true },
      {
        key: 'site',
        label: 'Site',
        href: '/admin/site',
        adminOnly: true,
        dropdown: [
          { label: 'Structure', href: '/admin/site' },
          { label: 'Journal', href: '/admin/site/journal' },
          { label: 'Performance', href: '/admin/site/performance' },
        ],
      },
      { key: 'inventaire', label: 'Inventaire', href: '/admin/inventaires', adminOnly: true },
      { key: 'paiements', label: 'Paiements', href: '/admin/paiements', adminOnly: true },
      { key: 'operations', label: 'Opérations', href: '/admin/operations', adminOnly: true },
      { key: 'reseaux', label: 'Réseaux', href: '/admin/reseaux', adminOnly: true },
      { key: 'printemps', label: 'Printemps', href: '/admin/printemps', printemps: true },
      ]

    // Filtrer selon le rôle sélectionné :
    // - adminOnly : masqué dès qu'une chineuse est sélectionnée (vue NOUVELLE RIVE only)
    // - chineuseOnly : visible uniquement quand une chineuse est sélectionnée (ex: Calendrier restock)
    const visibleTabs = tabs.filter(tab => {
      if ((tab as any).adminOnly && selectedChineuse) return false
      if ((tab as any).chineuseOnly && !selectedChineuse) return false
      // Printemps : vue NOUVELLE RIVE, ou « Je suis » une chineuse du corner
      if ((tab as any).printemps && selectedChineuse && !EMAILS_PRINTEMPS.includes(selectedChineuse.email)) return false
      return true
    })

    const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/')
    const isTabActive = (tab: any) =>
      (tab.matches as string[] | undefined)?.some(isActive) ?? isActive(tab.href)

    const getTabClassName = (active: boolean) =>
      active ? 'text-[#22209C] font-semibold' : 'text-gray-600 hover:text-[#22209C] no-underline'

    return (
      <>
        <nav className="bg-white border-b sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4">
            {/* Ligne 1 : Logo + Je suis + Hamburger */}
            <div className="flex items-center justify-between h-12">
              <Link href="/admin" className="text-lg font-bold text-[#22209C] uppercase tracking-wider">
                Nouvelle Rive
              </Link>
              <div className="hidden lg:flex items-center gap-3">
                <span className="text-sm text-gray-500">Je suis</span>
                <select
                  value={selectedChineuse?.uid || ''}
                  onChange={(e) => {
                    if (e.target.value === '') {
                      setSelectedChineuse(null)
                    } else {
                      const chineuse = chineusesList.find(c => c.uid === e.target.value)
                      if (chineuse) {
                        setSelectedChineuse(chineuse)
                        if (pathname.includes('/admin/ebay')) router.push('/admin/nos-produits')
                      }
                    }
                  }}
                  className="border border-gray-300 rounded px-3 py-1.5 text-sm font-medium bg-white min-w-[200px]"
                >
                  <option value="">NOUVELLE RIVE</option>
                  {chineusesList.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {(c.nom || c.email?.split('@')[0] || '').toUpperCase()}
                    </option>
                  ))}
                </select>
                <ResetNotifsButton ownerId="boutique" />
                <LogoutButton />
              </div>
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="lg:hidden flex flex-col justify-center items-center w-8 h-8"
                aria-label="Menu"
              >
                <span className="block w-6 h-0.5 bg-[#22209C] transition-all duration-300" style={{ transform: menuOpen ? 'rotate(45deg) translateY(6px)' : 'none' }} />
                <span className="block w-6 h-0.5 bg-[#22209C] my-1.5 transition-all duration-300" style={{ opacity: menuOpen ? 0 : 1 }} />
                <span className="block w-6 h-0.5 bg-[#22209C] transition-all duration-300" style={{ transform: menuOpen ? 'rotate(-45deg) translateY(-6px)' : 'none' }} />
              </button>
            </div>
            {/* Ligne 2 : Tabs Desktop */}
            <div className="hidden lg:flex items-center gap-x-6 border-t pt-2 pb-2">
              {visibleTabs.map((tab) => {
                const active = isTabActive(tab)
                if (tab.dropdown) {
                  return (
                    <div key={tab.key} className="relative group">
                      <button className={`text-sm font-medium transition-all flex items-center gap-1 ${getTabClassName(active)}`}>
                        {tab.label}
                        <span className="text-[10px] leading-none">▾</span>
                      </button>
                      <div className="absolute left-0 top-full pt-2 hidden group-hover:block z-50">
                        <div className="bg-white border rounded-md shadow-lg py-1 min-w-[150px]">
                          {tab.dropdown.map((sub) => (
                            <Link
                              key={sub.href}
                              href={sub.href}
                              className={`block px-4 py-2 text-sm no-underline hover:bg-gray-50 ${
                                pathname === sub.href ? 'text-[#22209C] font-semibold' : 'text-gray-600'
                              }`}
                            >
                              {sub.label}
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  )
                }
                return (
                  <Link key={tab.key} href={tab.href} className={`text-sm font-medium transition-all ${getTabClassName(active)}`}>
                    {tab.label}
                  </Link>
                )
              })}
              {!selectedChineuse && (
                <>
                  <Link href="/admin/selectionneuses" className={`text-sm font-medium transition-all ${getTabClassName(isActive('/admin/selectionneuses'))}`}>Selectionneuses</Link>
                  <Link href="/admin/vendeuses" className={`text-sm font-medium transition-all ${getTabClassName(isActive('/admin/vendeuses'))}`}>Vendeuses</Link>
                </>
              )}
            </div>
          </div>

          {/* Menu Mobile Dropdown */}
          <div
            className="lg:hidden transition-all duration-300 ease-in-out border-t"
            style={{
              maxHeight: menuOpen ? 'calc(100vh - 3rem)' : '0',
              overflowY: menuOpen ? 'auto' : 'hidden',
              opacity: menuOpen ? 1 : 0,
              borderTopColor: menuOpen ? '#e5e7eb' : 'transparent'
            }}
          >
            <div className="px-4 py-3 flex flex-col space-y-2 bg-white">
              {/* Filtre "Je suis" - Mobile */}
              <div className="flex items-center gap-3 pb-3 border-b border-gray-200">
                <span className="text-sm text-gray-500">Je suis</span>
                <select
                  value={selectedChineuse?.uid || ''}
                  onChange={(e) => {
                    if (e.target.value === '') {
                      setSelectedChineuse(null)
                    } else {
                      const chineuse = chineusesList.find(c => c.uid === e.target.value)
                      if (chineuse) {
                        setSelectedChineuse(chineuse)
                        if (pathname.includes('/admin/ebay')) {
                          router.push('/admin/nos-produits')
                        }
                      }
                    }
                  }}
                  className="border border-gray-300 rounded px-3 py-1.5 text-sm font-medium bg-white flex-1"
                >
                  <option value="">NOUVELLE RIVE</option>
                  {chineusesList.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {(c.nom || c.email?.split('@')[0] || '').toUpperCase()}
                    </option>
                  ))}
                </select>
                <ResetNotifsButton ownerId="boutique" />
                <LogoutButton />
              </div>

              {/* Tabs Mobile */}
              {visibleTabs.map((tab) => {
                const active = isTabActive(tab)
                if (tab.dropdown) {
                  return (
                    <div key={tab.key} className="py-1">
                      <div className={`text-sm font-medium py-1 ${active ? 'text-[#22209C]' : 'text-gray-500'}`}>
                        {tab.label}
                      </div>
                      <div className="pl-4 flex flex-col">
                        {tab.dropdown.map((sub) => (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            className={`text-sm py-1.5 no-underline ${
                              pathname === sub.href ? 'text-[#22209C] font-semibold' : 'text-gray-600'
                            }`}
                          >
                            {sub.label}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )
                }
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    className={`text-sm font-medium py-2 transition-all ${getTabClassName(active)}`}
                  >
                    {tab.label}
                  </Link>
                )
              })}

              {/* Chineuses & Vente - Mobile */}
              {!selectedChineuse && (
                <>
                  <Link href="/admin/selectionneuses" className={`text-sm font-medium py-2 transition-all ${getTabClassName(isActive('/admin/selectionneuses'))}`}>
                    Chineuses
                  </Link>
                  <Link href="/admin/vendeuses" className={`text-sm font-medium py-2 transition-all ${getTabClassName(isActive('/admin/vendeuses'))}`}>
                    Vendeuses
                  </Link>
                </>
              )}

            </div>
          </div>
        </nav>
        
        {/* Stats bar — stocks de la chineuse, sans objet sur le P&L */}
        <div className={`bg-white border-b ${pathname.startsWith('/admin/pnl') ? 'hidden' : ''}`}>
          <div className="max-w-7xl mx-auto px-4 py-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {selectedChineuse?.trigramme && (
                  <span className="text-xs text-gray-500 border px-2 py-1 rounded bg-gray-50">
                    {selectedChineuse.trigramme}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">Pièces:</span>
                  <span className="font-bold">{stats.pieces}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">Valeur:</span>
                  <span className="font-bold">{formatPrix(stats.valeur)} €</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </>
    )
  }

  // =====================
  // LAYOUT WRAPPER
  // =====================
  function AdminLayoutInner({ children }: { children: React.ReactNode }) {
    const router = useRouter()
    const [user, setUser] = useState<User | null>(null)
    const [authLoading, setAuthLoading] = useState(true)

    useEffect(() => {
      const unsubscribe = onAuthStateChanged(auth, (u) => {
        if (!u) {
          router.push('/login')
          return
        }
        // Vérifier si admin
        if (u.email !== ADMIN_EMAIL) {
          router.push('/app')
          return
        }
        // Backstage : on ne compte pas nos propres visites sur le site public
        try { localStorage.setItem('nr-no-track', '1') } catch {}
        setUser(u)
        setAuthLoading(false)
      })
      return () => unsubscribe()
    }, [router])

    if (authLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#22209C]"></div>
        </div>
      )
    }

    if (!user) return null

    return (
      <div className="min-h-screen bg-gray-50">
        <NotifsAutoSubscribe ownerId="boutique" />
        <AdminNavbar />
        <div className="max-w-7xl mx-auto px-4 lg:px-6 pt-3">
          <EnableNotifsButton ownerId="boutique" label="Activer les notifications" />
        </div>
        <main className="max-w-7xl mx-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    )
  }

  // =====================
  // EXPORT
  // =====================
  export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return (
      <AdminProvider>
        <AdminLayoutInner>{children}</AdminLayoutInner>
      </AdminProvider>
    )
  }