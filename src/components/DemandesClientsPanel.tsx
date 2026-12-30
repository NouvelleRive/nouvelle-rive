// components/DemandesClientsPanel.tsx
// Page « Demandes clientes » (vendeuse + admin). Onglets calqués sur RE/DEstock.
'use client'

import { useEffect, useState } from 'react'
import { auth } from '@/lib/firebaseConfig'
import { PlusCircle, ListChecks, Pencil, Trash2, X, RotateCcw } from 'lucide-react'
import { TYPES_DEMANDE, GROUPES_DEMANDE, taillesPourType, estVetement, INDICATIFS, lienWhatsApp, MANCHES_OPTIONS } from '@/lib/demandesClients'
import { formatPrix } from '@/lib/formatPrix'
import { getColorsPrioritized } from '@/lib/couleurs'
import { getMatieresForCategorie, ALL_MATIERES } from '@/lib/matieres'
import { getModelesForCategorie } from '@/lib/modeles'
import { MOTIF_OPTIONS } from '@/lib/motifs'

type Tab = 'creer' | 'liste'
type Match = { id: string; sku: string; nom: string; marque: string; taille: string; prix: number; image: string }

async function api(method: string, body?: any) {
  const token = await auth.currentUser?.getIdToken()
  const res = await fetch('/api/demandes-clients', {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  return res.json()
}

const VIDE = { email: '', indicatif: '+33', telephone: '', prenom: '', type: '', tailles: [] as string[], marques: [] as string[], couleurs: [] as string[], matieres: [] as string[], modeles: [] as string[], motifs: [] as string[], manches: [] as string[], budgetMax: '', motsCles: '', notes: '', lang: 'fr' as 'fr' | 'en' }

export default function DemandesClientsPanel() {
  const [activeTab, setActiveTab] = useState<Tab>('creer')
  const [form, setForm] = useState(VIDE)
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [demandes, setDemandes] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [ouverte, setOuverte] = useState('')
  const [editId, setEditId] = useState('')
  const [toutesCouleurs, setToutesCouleurs] = useState(false)
  const [marquesDispo, setMarquesDispo] = useState<string[]>([])
  const [rechercheMarque, setRechercheMarque] = useState('')

  const vetement = estVetement(form.type)
  const choixTailles = taillesPourType(form.type)
  // Mêmes listes que la création produit, selon la catégorie choisie
  const categorie = TYPES_DEMANDE.find(t => t.slug === form.type)?.categorie || ''
  const groupe = TYPES_DEMANDE.find(t => t.slug === form.type)?.groupe
  const { priority: couleursPrio, others: couleursAutres } = getColorsPrioritized(categorie)
  const couleursBase = toutesCouleurs ? [...couleursPrio, ...couleursAutres] : couleursPrio
  const couleursAffichees = [...couleursBase, ...form.couleurs.filter(c => !couleursBase.some(x => x.name === c)).map(c => ({ name: c, hex: [...couleursPrio, ...couleursAutres].find(x => x.name === c)?.hex || '#fff' }))]
  const matieresDispo = categorie ? getMatieresForCategorie(categorie) : [...ALL_MATIERES].sort((a, b) => a.localeCompare(b, 'fr'))
  const modelesDispo = categorie ? getModelesForCategorie(categorie) : []
  const actives = demandes.filter(d => d.statut === 'active').length
  const archivees = demandes.filter(d => d.statut === 'stop')
  const [voirArchives, setVoirArchives] = useState(false)

  async function charger() {
    setLoading(true)
    try {
      const data = await api('GET')
      if (data.success) { setDemandes(data.demandes); setMarquesDispo(data.marques || []) }
    } finally { setLoading(false) }
  }
  useEffect(() => { charger() }, [])

  async function creer(e: React.FormEvent) {
    e.preventDefault()
    setErreur('')
    if (vetement && !form.tailles.length) { setErreur('Taille obligatoire pour un vêtement'); return }
    setBusy(true)
    try {
      const payload = { ...form, budgetMax: Number(form.budgetMax) || null }
      const data = editId ? await api('PATCH', { ...payload, id: editId, edit: true }) : await api('POST', payload)
      if (!data.success) { setErreur(data.error || 'Erreur'); return }
      setMatches(data.matches || [])
      setForm(VIDE)
      setEditId('')
      charger()
    } finally { setBusy(false) }
  }

  async function supprimer(d: any) {
    if (!confirm(`Supprimer la demande de ${d.prenom || 'cette cliente'} ?`)) return
    const data = await api('DELETE', { id: d.id })
    if (data.success) setDemandes(ds => ds.filter(x => x.id !== d.id))
    else alert('Erreur : ' + (data.error || 'inconnue'))
  }

  async function reactiver(d: any) {
    const data = await api('PATCH', { id: d.id, statut: 'active' })
    if (data.success) charger()
    else alert('Erreur : ' + (data.error || 'inconnue'))
  }

  const toggleTaille = (t: string) =>
    setForm(f => ({ ...f, tailles: f.tailles.includes(t) ? f.tailles.filter(x => x !== t) : [...f.tailles, t] }))

  type Liste = 'marques' | 'couleurs' | 'matieres' | 'modeles' | 'motifs' | 'manches'
  const toggle = (champ: Liste, v: string) =>
    setForm(f => ({ ...f, [champ]: f[champ].includes(v) ? f[champ].filter(x => x !== v) : [...f[champ], v] }))

  // Recharge une demande existante dans le formulaire pour la corriger
  function modifier(d: any) {
    setForm({
      ...VIDE,
      email: d.email || '', telephone: d.telephone || '', prenom: d.prenom || '', type: d.type || '',
      tailles: d.tailles || [], marques: d.marques?.length ? d.marques : (d.marque ? [d.marque] : []),
      couleurs: d.couleurs?.length ? d.couleurs : (d.couleur ? [d.couleur] : []),
      matieres: d.matieres || [], modeles: d.modeles || [], motifs: d.motifs || [], manches: d.manches || [],
      budgetMax: d.budgetMax ? String(d.budgetMax) : '', motsCles: (d.motsCles || []).join(', '),
      notes: d.notes || '', lang: d.lang === 'en' ? 'en' : 'fr',
    })
    setEditId(d.id)
    setMatches(null)
    setActiveTab('creer')
  }

  const puce = (actif: boolean) =>
    `px-2.5 py-1 rounded-full text-xs border ${actif ? 'bg-[#22209C] text-white border-[#22209C]' : 'border-gray-200 text-gray-700'}`
  const choixMultiple = (titre: string, champ: Liste, options: string[]) => options.length > 0 && (
    <div>
      <label className="text-xs text-gray-500">{titre} <span className="text-gray-400">(plusieurs possibles)</span></label>
      <div className="flex flex-wrap gap-1.5 mt-1">
        {options.map(o => (
          <button type="button" key={o} onClick={() => toggle(champ, o)} className={puce(form[champ].includes(o))}>{o}</button>
        ))}
      </div>
    </div>
  )

  const input = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#22209C]'

  return (
    <div>
      <div className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div>
          <div className="flex">
            <button
              onClick={() => setActiveTab('creer')}
              className={`flex-1 py-4 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                activeTab === 'creer' ? 'border-[#22209C] text-[#22209C]' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <PlusCircle size={18} />
              <span>Créer demande</span>
            </button>
            <button
              onClick={() => setActiveTab('liste')}
              className={`flex-1 py-4 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                activeTab === 'liste' ? 'border-amber-600 text-amber-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <ListChecks size={18} />
              <span>Demandes en cours</span>
              {actives > 0 && <span className="ml-1 px-2 py-0.5 bg-amber-600 text-white text-xs rounded-full">{actives}</span>}
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'creer' && (
        <div className="pt-3">
          <form onSubmit={creer} className="space-y-4">
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500">Prénom *</label>
                <input required value={form.prenom} onChange={e => setForm({ ...form, prenom: e.target.value })} className={input} />
              </div>
              <div>
                <label className="text-xs text-gray-500">Email <span className="text-gray-400">(email ou téléphone obligatoire)</span></label>
                <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={input} />
              </div>
              <div>
                <label className="text-xs text-gray-500">Téléphone</label>
                <div className="flex gap-1">
                  <select value={form.indicatif} onChange={e => setForm({ ...form, indicatif: e.target.value })}
                    className="border border-gray-200 rounded-lg px-1 py-2 text-sm focus:outline-none focus:border-[#22209C]">
                    {INDICATIFS.map(i => <option key={i} value={i}>{i}</option>)}
                  </select>
                  <input type="tel" value={form.telephone} onChange={e => setForm({ ...form, telephone: e.target.value })} placeholder="6 12 34 56 78" className={input} />
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-500">Langue de la cliente (langue du mail)</label>
              <div className="flex gap-2 mt-1">
                {(['fr', 'en'] as const).map(l => (
                  <button type="button" key={l} onClick={() => setForm({ ...form, lang: l })}
                    className={`px-4 py-1.5 rounded-lg text-sm border ${form.lang === l ? 'bg-[#22209C] text-white border-[#22209C]' : 'border-gray-200 text-gray-700'}`}>
                    {l === 'fr' ? 'Français' : 'English'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-500">Type de pièce *</label>
              <div className="grid grid-cols-3 gap-2 mt-1">
                {GROUPES_DEMANDE.map(g => (
                  <div key={g} className="flex flex-col gap-1.5">
                    <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">{g}</p>
                    {TYPES_DEMANDE.filter(t => t.groupe === g)
                      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
                      .map(t => (
                        <button type="button" key={t.slug} onClick={() => setForm({ ...form, type: t.slug, tailles: [], matieres: [], modeles: [], manches: [] })}
                          className={`px-2 py-1.5 rounded-lg text-sm border text-left ${form.type === t.slug ? 'bg-[#22209C] text-white border-[#22209C]' : 'border-gray-200 text-gray-700'}`}>
                          {t.label}
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            </div>

            {choixTailles.length > 0 && (
              <div>
                <label className="text-xs text-gray-500">
                  {form.type === 'chaussures' ? 'Pointure' : 'Taille'}{vetement ? ' *' : ''} <span className="text-gray-400">(plusieurs possibles)</span>
                </label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {choixTailles.map(t => (
                    <button type="button" key={t} onClick={() => toggleTaille(t)}
                      className={`min-w-12 px-2 py-1.5 rounded-lg text-sm border ${form.tailles.includes(t) ? 'bg-[#22209C] text-white border-[#22209C]' : 'border-gray-200 text-gray-700'}`}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(
              <div>
                <label className="text-xs text-gray-500">Couleur <span className="text-gray-400">(plusieurs possibles)</span></label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {couleursAffichees.map(c => (
                    <button type="button" key={c.name} onClick={() => toggle('couleurs', c.name)} className={`${puce(form.couleurs.includes(c.name))} flex items-center gap-1.5`}>
                      <span className="w-3 h-3 rounded-full border border-gray-300" style={{ background: c.hex }} />
                      {c.name}
                    </button>
                  ))}
                  {couleursAutres.length > 0 && (
                    <button type="button" onClick={() => setToutesCouleurs(v => !v)} className="px-2.5 py-1 rounded-full text-xs border border-dashed border-gray-300 text-gray-500">
                      {toutesCouleurs ? '−' : '+ autres'}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs text-gray-500">Marque <span className="text-gray-400">(marques de nos produits, plusieurs possibles)</span></label>
              {form.marques.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {form.marques.map(m => (
                    <button type="button" key={m} onClick={() => toggle('marques', m)} className={puce(true)}>{m} ✕</button>
                  ))}
                </div>
              )}
              <input value={rechercheMarque} onChange={e => setRechercheMarque(e.target.value)} placeholder="Rechercher : cavalli…" className={`${input} mt-1`} />
              {rechercheMarque.trim().length >= 2 && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {marquesDispo
                    .filter(m => m.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(rechercheMarque.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()))
                    .slice(0, 30)
                    .map(m => (
                      <button type="button" key={m} onClick={() => { toggle('marques', m); setRechercheMarque('') }} className={puce(form.marques.includes(m))}>{m}</button>
                    ))}
                </div>
              )}
            </div>
            {choixMultiple('Matière', 'matieres', matieresDispo)}
            {choixMultiple('Modèle', 'modeles', modelesDispo)}
            {groupe === 'PAP' && choixMultiple('Manches', 'manches', MANCHES_OPTIONS)}
            {choixMultiple('Motif', 'motifs', MOTIF_OPTIONS)}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500">Budget max (€)</label>
                <input type="number" min="0" value={form.budgetMax} onChange={e => setForm({ ...form, budgetMax: e.target.value })} className={input} />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-gray-500">Mots-clés <span className="text-gray-400">(ce qui n’est pas dans les listes, séparés par des virgules)</span></label>
                <input value={form.motsCles} onChange={e => setForm({ ...form, motsCles: e.target.value })} placeholder="ex. sans manches" className={input} />
              </div>
              <div>
                <label className="text-xs text-gray-500">Note</label>
                <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="commentaire libre (pas utilisé pour la recherche)" className={input} />
              </div>
            </div>

            {erreur && <p className="text-sm text-red-600">{erreur}</p>}
            {editId && (
              <button type="button" onClick={() => { setEditId(''); setForm(VIDE) }} className="w-full py-2 text-sm text-gray-500 underline">
                Annuler la modification
              </button>
            )}
            <button type="submit" disabled={busy || (!form.email.trim() && !form.telephone.trim()) || !form.prenom.trim() || !form.type}
              className="w-full py-3 bg-[#22209C] text-white rounded-xl text-sm font-medium disabled:opacity-40">
              {busy ? 'Enregistrement…' : editId ? 'Enregistrer les modifications' : 'Enregistrer la demande'}
            </button>
          </form>

          {matches && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setMatches(null)}>
              <div className="bg-white rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-gray-100">
                  <p className="text-sm font-medium text-gray-900">
                    {matches.length ? `Déjà en stock (${matches.length}) — à montrer à la cliente` : 'Demande enregistrée. Rien en stock pour l’instant.'}
                  </p>
                  <button type="button" onClick={() => setMatches(null)} className="p-1 text-gray-400"><X size={20} /></button>
                </div>
                {matches.length > 0 && (
                  <div className="grid grid-cols-3 gap-3 p-4 overflow-y-auto">
                    {matches.map(m => (
                      <div key={m.id} className="text-xs">
                        {m.image && <img src={m.image} alt="" className="w-full aspect-square object-cover rounded" />}
                        <p className="mt-1 font-medium truncate">{m.sku}</p>
                        <p className="font-medium">{formatPrix(m.prix)} €</p>
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => setMatches(null)} className="m-4 mt-0 py-2.5 bg-[#22209C] text-white rounded-xl text-sm font-medium">OK</button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'liste' && (
        <div className="pt-3 space-y-3">
          {loading && <p className="text-sm text-gray-500">Chargement…</p>}
          {!loading && !demandes.length && <p className="text-sm text-gray-500">Aucune demande.</p>}
          {demandes.filter(d => d.statut !== 'stop').map(d => carte(d))}
          {archivees.length > 0 && (
            <div className="pt-4">
              <button onClick={() => setVoirArchives(v => !v)} className="text-xs text-gray-500 underline">
                {voirArchives ? 'Masquer' : 'Voir'} les demandes archivées ({archivees.length})
              </button>
              {voirArchives && <div className="space-y-3 mt-3">{archivees.map(d => carte(d))}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  )

  function carte(d: any) {
    return (
            <div key={d.id} className={`bg-white rounded-xl border border-gray-200 p-3 relative ${d.statut === 'stop' ? 'opacity-60' : ''}`}>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {[TYPES_DEMANDE.find(t => t.slug === d.type)?.label, d.marques?.length ? d.marques.join(' / ') : d.marque, ...(d.modeles || []), ...(d.manches || []), ...(d.matieres || []), ...(d.motifs || []), d.couleurs?.length ? d.couleurs.join('/') : d.couleur].filter(Boolean).join(' ')}
                  {d.tailles?.length ? <span className="text-gray-500"> · {d.tailles.join('/')}</span> : null}
                  {d.budgetMax ? <span className="text-gray-500"> · ≤ {formatPrix(d.budgetMax)} €</span> : null}
                </p>
                <p className="text-xs text-gray-500 truncate">
                  {d.prenom && <b className="text-gray-800">{d.prenom}</b>}{d.prenom && (d.email || d.telephone) ? ' · ' : ''}{d.lang === 'en' ? 'EN · ' : ''}{[d.email, d.telephone].filter(Boolean).join(' · ')}{d.createdAt ? ` · ${new Date(d.createdAt).toLocaleDateString('fr-FR')}` : ''}
                </p>
                {(d.envoyes?.length > 0 || d.stopParCliente) && (
                  <p className="text-xs text-gray-500">
                    {d.envoyes?.length ? `${d.envoyes.length} pièce(s) envoyée(s)` : ''}{d.stopParCliente ? `${d.envoyes?.length ? ' · ' : ''}arrêtée par la cliente` : ''}
                  </p>
                )}
                {d.motsCles?.length > 0 && <p className="text-xs text-gray-600 truncate">Mots-clés : {d.motsCles.join(', ')}</p>}
                {d.notes && <p className="text-xs text-gray-400 italic truncate">{d.notes}</p>}
              </div>
              <div className="flex gap-1.5 shrink-0">
                {d.statut === 'stop' && (
                  <button onClick={() => reactiver(d)} title="Réactiver" className="p-2 bg-green-100 text-green-700 rounded-lg"><RotateCcw size={16} /></button>
                )}
                <button onClick={() => modifier(d)} title="Modifier" className="p-2 bg-blue-100 text-blue-600 rounded-lg"><Pencil size={16} /></button>
                <button onClick={() => supprimer(d)} title="Supprimer" className="p-2 bg-red-100 text-red-600 rounded-lg"><Trash2 size={16} /></button>
              </div>
            </div>
            {d.nbMatches > 0 && (
              <button onClick={() => setOuverte(o => (o === d.id ? '' : d.id))} title={`${d.nbMatches} en stock`}
                className="absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1.5 bg-[#22209C] text-white text-[11px] font-semibold rounded-full flex items-center justify-center shadow">
                {d.nbMatches}
              </button>
            )}
            {d.nbNouveaux > 0 && (
              <p className="text-xs font-semibold text-[#22209C] mt-1">🔔 {d.nbNouveaux} nouvelle{d.nbNouveaux > 1 ? 's' : ''} pièce{d.nbNouveaux > 1 ? 's' : ''} qui matche{d.nbNouveaux > 1 ? 'nt' : ''}</p>
            )}
            {(d.nbMatches > 0 && d.telephone && d.matches?.length > 0) && (
              <div className="flex gap-2 mt-2">
                {(
                  <a href={lienWhatsApp(d, d.matches.slice(0, 5).map((p: any) => p.url))} target="_blank" rel="noopener noreferrer"
                    className="text-xs bg-[#25D366] text-white rounded-full px-3 py-1 whitespace-nowrap">
                    WhatsApp
                  </a>
                )}
              </div>
            )}
            {ouverte === d.id && d.matches?.length > 0 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-3">
                {d.matches.map((m: any) => (
                  <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" className="text-xs">
                    {m.image && <img src={m.image} alt="" className="w-full aspect-square object-cover rounded" />}
                    <p className="mt-1 truncate font-medium">{m.marque}</p>
                    <p className="truncate text-gray-500">{m.sku} · {m.taille}</p>
                    <p className="font-medium">{formatPrix(m.prix)} €</p>
                  </a>
                ))}
              </div>
            )}
            </div>
    )
  }
}
