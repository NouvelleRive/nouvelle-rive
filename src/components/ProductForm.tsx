  // components/ProductForm.tsx
  'use client'

  import { useState, useEffect, useRef } from 'react'
  import { X, Image as ImageIcon, Upload, RefreshCw, FileSpreadsheet, Download, Camera } from 'lucide-react'
  import PhotoEditor from '@/components/PhotoEditor'
  import VideoUploader from '@/components/VideoUploader'
  import ExcelJS from 'exceljs'
  import * as XLSX from 'xlsx'
  import { checkSkuUnique, getNextAvailableSkuForTrigramme } from '@/lib/admin/helpers'
  import { getTaillesPourCategorie, detectTypeTaille, ALL_TAILLES } from '@/lib/tailles'
  import { COLOR_PALETTE, getColorsPrioritized } from '@/lib/couleurs'
  import { MOTIF_OPTIONS, detectMotif } from '@/lib/motifs'
  import { detectCategorieFromTitre } from '@/modules/achat/detectCategorie'
  import { getMatieresForCategorie, ALL_MATIERES } from '@/lib/matieres'
  import { detectMarque } from '@/lib/marques'
  import { detectModele, getModelesForCategorie, MODELES_COMMUNS } from '@/lib/modeles'
  import { detectBagSizeName, getBagModelsForBrand } from '@/lib/bagSizes'
  import { isHousePurchaseTrigramme } from '@/lib/roles'
  import { margeTtcVersHt } from '@/lib/marge'
  import { OPERATION_EN_COURS, plafondPiece, prixClient, choixRemisePiece, periodeCourte } from '@/lib/remiseOperation'
  import { formatPrix } from '@/lib/formatPrix'

  // Conversion base64 robuste pour gros fichiers
  function uint8ArrayToBase64(uint8Array: Uint8Array): string {
    const CHUNK_SIZE = 0x8000 // 32KB chunks
    const chunks: string[] = []
    for (let i = 0; i < uint8Array.length; i += CHUNK_SIZE) {
      const chunk = uint8Array.subarray(i, i + CHUNK_SIZE)
      chunks.push(String.fromCharCode.apply(null, chunk as unknown as number[]))
    }
    return btoa(chunks.join(''))
  }

  // Compresser l'image avant envoi (max ~1.5MB)
async function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const img = new Image()
    
    img.onload = () => {
      let { width, height } = img
      const maxDim = 1600
      
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = (height / width) * maxDim
          width = maxDim
        } else {
          width = (width / height) * maxDim
          height = maxDim
        }
      }
      
      canvas.width = width
      canvas.height = height
      ctx?.drawImage(img, 0, 0, width, height)
      
      resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1])
    }
    
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

  // =====================
  // GUIDE PHOTO MODAL
  // =====================
  const GUIDE_KEY = 'photoGuideLastSeen'
  const GUIDE_DELAY = 24 * 60 * 60 * 1000 // 24h

  function PhotoGuideModal() {
    const [show, setShow] = useState(false)

    useEffect(() => {
      const lastSeen = localStorage.getItem(GUIDE_KEY)
      if (!lastSeen || Date.now() - parseInt(lastSeen) > GUIDE_DELAY) {
        setShow(true)
      }
    }, [])

    const handleClose = () => {
      localStorage.setItem(GUIDE_KEY, Date.now().toString())
      setShow(false)
    }

    if (!show) return null

    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
          <h2 className="text-lg font-bold text-[#22209C] mb-4 flex items-center gap-2">
            📸 Guide photo
          </h2>
          
          <p className="text-sm text-gray-600 mb-4">
            Pour un détourage optimal, vos photos doivent respecter ces critères :
          </p>
          
          <ul className="space-y-3 mb-6">
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Fond uni</strong> — mur blanc, drap, sol neutre</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Pas de main visible</strong> — utilisez un cintre ou posez le vêtement</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Étiquette prix retirée</strong> — ou masquée derrière le vêtement</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Produit entier visible</strong> — ne coupez pas les bords</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Veste/manteau fermé</strong> — boutonnez ou zippez le vêtement</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-green-500 mt-0.5">✓</span>
              <span className="text-sm"><strong>Bonne luminosité</strong> — évitez les zones sombres</span>
            </li>
          </ul>
          
          <button
            onClick={handleClose}
            className="w-full bg-[#22209C] text-white py-3 rounded-lg font-semibold hover:opacity-90 transition"
          >
            ✓ C'est compris
          </button>
        </div>
      </div>
    )
  }

  // =====================
  // PHOTO REORDER COMPONENT
  // =====================
  type PhotoItem = {
    id: string
    url: string
    type: 'face' | 'faceOnModel' | 'dos' | 'detail'
    label: string
    isNew?: boolean
    file?: File
  }

  function PhotoReorderSection({
    photos,
    onReorder,
  }: {
    photos: PhotoItem[]
    onReorder: (newOrder: PhotoItem[]) => void
  }) {
    if (photos.length < 2) return null

    const movePhoto = (index: number, direction: 'up' | 'down') => {
      const newPhotos = [...photos]
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      
      if (targetIndex < 0 || targetIndex >= photos.length) return
      
      // Swap
      [newPhotos[index], newPhotos[targetIndex]] = [newPhotos[targetIndex], newPhotos[index]]
      onReorder(newPhotos)
    }

    return (
      <div className="mt-4 pt-4 border-t">
        <label className="block text-xs font-medium text-gray-700 mb-2">
          📐 Ordre d'affichage <span className="font-normal text-gray-500">(la 1ère = photo principale)</span>
        </label>
        <div className="space-y-2">
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              className={`flex items-center gap-3 p-2 rounded-lg border ${
                index === 0 ? 'bg-blue-50 border-blue-300' : 'bg-gray-50 border-gray-200'
              }`}
            >
              {/* Position */}
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                index === 0 ? 'bg-blue-500 text-white' : 'bg-gray-300 text-gray-600'
              }`}>
                {index + 1}
              </span>
              
              {/* Thumbnail */}
              <img
                src={photo.url}
                alt={photo.label}
                className="w-12 h-12 object-cover rounded border"
              />
              
              {/* Label */}
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-gray-700">{photo.label}</span>
                {photo.isNew && (
                  <span className="ml-2 text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded">
                    Nouveau
                  </span>
                )}
                {index === 0 && (
                  <span className="ml-2 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">
                    Photo principale
                  </span>
                )}
              </div>
              
              {/* Arrows */}
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => movePhoto(index, 'up')}
                  disabled={index === 0}
                  className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition"
                  title="Monter"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => movePhoto(index, 'down')}
                  disabled={index === photos.length - 1}
                  className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition"
                  title="Descendre"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // =====================
  // TYPES
  // =====================
  type Cat = { label: string; idsquare?: string }

  type Chineuse = {
    uid: string
    nom: string
    email: string
    trigramme: string
    categories: Cat[]
  }

  // Photos existantes (URLs) - pour édition
  type ExistingPhotos = {
    face?: string
    faceOnModel?: string
    dos?: string
    dosOnModel?: string
    details?: string[]
  }

  // Données du formulaire
  type ProductFormData = {
    nom: string
    description: string
    categorie: string
    prix: string
    /** % de remise Black Week choisi par la déposante (entier, '0' = aucune). Ne modifie jamais `prix`. */
    remiseBlackWeek?: string
    /** Prix d'achat NR (cost) — sert au calcul de la marge nette (admin only) */
    prixAchat?: string
    /** Frais de port (livraison) — exclus de la base TVA, inclus dans le coût
     *  réel de l'acheteuse pour sa marge nette / commission. */
    fraisPort?: string
    /** Date d'achat de la pièce (`yyyy-MM-dd`) — c'est elle qui range la pièce
     *  dans le bon mois du P&L. Renseignée automatiquement par le reçu Vinted,
     *  modifiable à la main pour les saisies manuelles. */
    achatDateCommande?: string
    quantite: string
    marque: string
    taille: string
    material: string
    color: string
    madeIn: string
    modele: string
    motif: string
    sleeveLength: string
    collarType: string
    garmentLength: string
    closureType: string
    shoeType: string
    bagLength?: string   // longueur cm
    bagHeight?: string    // largeur cm
    bagSizeName?: string // nom taille (Mini, PM, etc.)
    sku?: string
    // Nouvelles photos (File)
    photoFace: File | null
    photoDos: File | null
    photosDetails: File[]
    // Photos existantes conservées (pour édition)
    existingPhotos: ExistingPhotos
    // Photos existantes supprimées (pour édition)
    deletedPhotos: {
    face?: boolean
        faceOnModel?: boolean
        dos?: boolean
        dosOnModel?: boolean
        detailsIndexes?: number[]
      }
    // Ordre des photos pour l'affichage
    photoOrder?: PhotoItem[]
    // Vidéo optionnelle (URL déjà uploadée sur Bunny)
    videoUrl?: string
    // Marqueur : la chineuse a supprimé la vidéo existante en édition
    deletedVideo?: boolean
  }

  // Données d'import Excel
  type ExcelImportData = {
    nom: string
    categorie: string
    prix: number
    quantite: number
    marque: string
    taille: string
    material: string
    color: string
    description: string
    madeIn: string
    sku?: string
  }

  type ProductFormProps = {
    // Mode
    mode: 'create' | 'edit'
    isAdmin?: boolean
    productId?: string  // Pour édition, permet de garder le même SKU
    
    // Pour admin : liste des chineuses
    chineuses?: Chineuse[]
    selectedChineuse?: Chineuse | null
    onChineuseChange?: (chineuse: Chineuse | null) => void
    
    // Pour chineuse : ses catégories
    categories?: Cat[]
    
    // SKU (readonly)
    sku?: string
    
    // Nom utilisateur (pour le template)
    userName?: string
    
    // Trigramme (pour l'import)
    trigramme?: string

    /** Taux de commission (%) de la déposante — si fourni, affiche le champ "% Black Week". */
    tauxCom?: number
    
    // Données initiales (pour édition)
    initialData?: {
      nom?: string
      description?: string
      categorie?: string
      prix?: string
      remiseBlackWeek?: string
      prixAchat?: string
      fraisPort?: string
      achatDateCommande?: string
      quantite?: string
      marque?: string
      taille?: string
      material?: string
      color?: string
      madeIn?: string
      modele?: string
      motif?: string
      sleeveLength?: string
      collarType?: string
      garmentLength?: string
      closureType?: string
      shoeType?: string
      bagLength?: string
      bagHeight?: string
      bagSizeName?: string
      sku?: string
      photos?: ExistingPhotos
      imageUrls?: string[]
      videoUrl?: string
      videos?: string[]
    }
    
    // Callbacks
    onSubmit: (data: ProductFormData) => Promise<void>
    onExcelImport?: (produits: ExcelImportData[]) => Promise<void>
    /** Si fourni, affiche un bouton "Import Vinted" à droite de "Import Excel" qui appelle ce callback (ouvre une modal côté parent). */
    onVintedImport?: () => void
    /** Si fourni, affiche un bouton "Import Whatnot" — admin only, à mettre uniquement quand isAdmin=true. */
    onWhatnotImport?: () => void
    /** Si fourni, affiche un bouton "Import Fleek" (facture marketplace lots) — admin only. */
    onFleekImport?: () => void
    onCancel?: () => void
    
    // État
    loading?: boolean
    submitLabel?: string
    
    // Options
    showExcelImport?: boolean
    requireSquareCategory?: boolean
    lockQuantity?: boolean
    requireBrand?: boolean
    requirePhoto?: boolean
    showPhotoSuggestion?: boolean
    limitTryonGeneration?: boolean
    // Si fourni, affiche une fourchette de prix conseillée sous le champ Prix
    // selon la marque + catégorie courantes (ex: déposantes via lib marquesDeposante)
    priceRangeFor?: (marque: string, categorie: string) => { min: number; max: number } | null
  }

  // =====================
  // TAILLES
  // =====================
  const MADE_IN_OPTIONS = ['', 'Made in France', 'Made in Italy', 'Made in USA', 'Made in UK', 'Made in Spain', 'Made in Germany', 'Made in Japan']


  // =====================
  // EXCEL HELPERS
  // =====================
  const normalizeKey = (key: string) =>
    key.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '')

  const aliasMap: Record<string, string[]> = {
    nom: ['nom', 'nomdelarticle', 'nomarticle', 'titre', 'article', 'produit'],
    categorie: ['categorie', 'categories', 'catégorie', 'cat'],
    prix: ['prix', 'prixttc', 'tarif', 'prixeur', 'prixe'],
    description: ['description', 'desc', 'details', 'détails'],
    quantite: ['quantite', 'quantitestock', 'qty', 'quantité', 'qte', 'stock'],
    sku: ['sku', 'ref', 'reference', 'référence', 'code'],
    marque: ['marque', 'brand', 'marques', 'griffe'],
    taille: ['taille', 'size', 'pointure', 't'],
    material: ['matiere', 'matière', 'material', 'composition', 'tissu'],
    color: ['couleur', 'color', 'coloris', 'teinte'],
    madeIn: ['madein', 'fabrication', 'origine', 'fabriqueen', 'pays'],
  }

  const getAliasKey = (key: string): string | null => {
    const normalized = normalizeKey(key)
    for (const target in aliasMap) {
      if (aliasMap[target].some(a => normalizeKey(a) === normalized)) {
        return target
      }
    }
    return null
  }

  // =====================
  // COMPONENT
  // =====================
  export default function ProductForm({
    mode,
    isAdmin = false,
    productId,
    chineuses = [],
    selectedChineuse,
    onChineuseChange,
    categories = [],
    sku = '',
    userName = '',
    trigramme = '',
    tauxCom,
    initialData,
    onSubmit,
    onExcelImport,
    onVintedImport,
    onWhatnotImport,
    onFleekImport,
    onCancel,
    loading = false,
    submitLabel,
    showExcelImport = true,
    requireSquareCategory = true,
    lockQuantity = false,
    requireBrand = false,
    requirePhoto = false,
    showPhotoSuggestion = false,
    limitTryonGeneration = true,
    priceRangeFor,
  }: ProductFormProps) {
    
    // Refs pour les inputs caméra
    const cameraFaceRef = useRef<HTMLInputElement>(null)
    const cameraDosRef = useRef<HTMLInputElement>(null)
    const cameraDetailsRef = useRef<HTMLInputElement>(null)
    
    // État du formulaire
    const [formData, setFormData] = useState<ProductFormData>({
      nom: initialData?.nom || '',
      description: initialData?.description || '',
      categorie: initialData?.categorie || '',
      prix: initialData?.prix || '',
      remiseBlackWeek: initialData?.remiseBlackWeek || '0',
      prixAchat: (initialData as any)?.prixAchat?.toString?.() || '',
      fraisPort: (initialData as any)?.fraisPort?.toString?.() || '',
      achatDateCommande: (initialData as any)?.achatDateCommande || '',
      quantite: initialData?.quantite || '1',
      marque: initialData?.marque || '',
      taille: initialData?.taille || '',
      material: initialData?.material || '',
      color: initialData?.color || '',
      madeIn: initialData?.madeIn || '',
      modele: initialData?.modele || '',
      motif: initialData?.motif || '',
      sleeveLength: initialData?.sleeveLength || '',
      collarType: initialData?.collarType || '',
      garmentLength: initialData?.garmentLength || '',
      closureType: initialData?.closureType || '',
      shoeType: initialData?.shoeType || '',
      bagLength: initialData?.bagLength || '',
      bagHeight: initialData?.bagHeight || '',
      bagSizeName: initialData?.bagSizeName || '',
      sku: initialData?.sku || '',
      photoFace: null,
      photoDos: null,
      photosDetails: [],
      existingPhotos: initialData?.photos || {},
      deletedPhotos: { detailsIndexes: [] },
      videoUrl: (initialData?.videos && initialData.videos[0]) || initialData?.videoUrl || '',
      deletedVideo: false,
    })

    // État Excel import
    const [showExcelSection, setShowExcelSection] = useState(false)
    const [excelFile, setExcelFile] = useState<File | null>(null)
    const [importLoading, setImportLoading] = useState(false)

    // État dropdown matière
    const [showMatiereDropdown, setShowMatiereDropdown] = useState(false)
    const [showModeleDropdown, setShowModeleDropdown] = useState(false)
    const [showMotifDropdown, setShowMotifDropdown] = useState(false)
    
    // État validation SKU
    const [skuValidating, setSkuValidating] = useState(false)
    const [nextAvailableSku, setNextAvailableSku] = useState<string>('')

    // État éditeur photo
    const [photoToEdit, setPhotoToEdit] = useState<{ file: File; type: 'face' | 'dos' | 'details'; alreadyProcessed?: boolean; detailIndex?: number; initialMode?: 'view' | 'crop' } | null>(null)
    const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null)

    // Upload vidéo (optionnel)
    // Compteur d'uploads en cours (pour le loader)
    const [uploadingCount, setUploadingCount] = useState(0)
    const [generatingDesc, setGeneratingDesc] = useState(false)
    const [generatingTryon, setGeneratingTryon] = useState(false)
    const [deletePhotoConfirm, setDeletePhotoConfirm] = useState<{type: 'face' | 'faceOnModel' | 'dos' | 'dosOnModel' | 'detail', index?: number} | null>(null)
    const [suggestedDesc, setSuggestedDesc] = useState<{fr: string, en: string} | null>(null)
    // État pour l'ordre des photos
  const [photoOrder, setPhotoOrder] = useState<PhotoItem[]>([])

    // Réinitialiser le formulaire quand initialData change
    useEffect(() => {
      if (initialData) {
        setFormData({
          nom: initialData.nom || '',
          description: initialData.description || '',
          categorie: initialData.categorie || '',
          prix: initialData.prix || '',
          remiseBlackWeek: initialData.remiseBlackWeek || '0',
          prixAchat: (initialData as any).prixAchat?.toString?.() || '',
          fraisPort: (initialData as any).fraisPort?.toString?.() || '',
          achatDateCommande: (initialData as any).achatDateCommande || '',
          quantite: initialData.quantite || '1',
          marque: initialData.marque || '',
          taille: initialData.taille || '',
          material: initialData.material || '',
          color: initialData.color || '',
          madeIn: initialData.madeIn || '',
          modele: initialData.modele || '',
          motif: initialData.motif || '',
          sleeveLength: initialData.sleeveLength || '',
          collarType: initialData.collarType || '',
          garmentLength: initialData.garmentLength || '',
          closureType: initialData.closureType || '',
          shoeType: initialData.shoeType || '',
          bagLength: initialData.bagLength || '',
          bagHeight: initialData.bagHeight || '',
          bagSizeName: initialData.bagSizeName || '',
          sku: initialData.sku || '',
          photoFace: null,
          photoDos: null,
          photosDetails: [],
          existingPhotos: initialData.photos || {},
          deletedPhotos: { detailsIndexes: [] },
          videoUrl: (initialData.videos && initialData.videos[0]) || initialData.videoUrl || '',
          deletedVideo: false,
        })
      }
    }, [initialData?.sku])

    // Reset taille et modele quand catégorie change
    const [initialized, setInitialized] = useState(false)
    useEffect(() => {
      if (!initialized) {
        setInitialized(true)
        return
      }
      if (formData.categorie && initialData?.categorie !== formData.categorie) {
        setFormData(prev => ({ ...prev, taille: '', modele: '' }))
      }
    }, [formData.categorie])

    // Charger le prochain SKU disponible
    useEffect(() => {
      const loadNextSku = async () => {
        const tri = isAdmin && selectedChineuse ? selectedChineuse.trigramme : trigramme
        if (tri) {
          const next = await getNextAvailableSkuForTrigramme(tri)
          setNextAvailableSku(next)
        }
      }
      loadNextSku()
    }, [trigramme, selectedChineuse, isAdmin])

    // Construire la liste des photos pour le réordonnancement
    useEffect(() => {
      const items: PhotoItem[] = []
      const blobUrls: string[] = []

      // Photos face/dos/faceOnModel/dosOnModel (id stable basé sur le type)
      if (formData.existingPhotos.face && !formData.deletedPhotos.face) {
        items.push({ id: 'photo-face', url: formData.existingPhotos.face, type: 'face', label: 'Face' })
      } else if (formData.photoFace) {
        const blobUrl = URL.createObjectURL(formData.photoFace)
        blobUrls.push(blobUrl)
        items.push({ id: 'photo-face', url: blobUrl, type: 'face', label: 'Face', isNew: true, file: formData.photoFace })
      }

      if (formData.existingPhotos.faceOnModel && !formData.deletedPhotos.faceOnModel) {
        items.push({ id: 'photo-faceOnModel', url: formData.existingPhotos.faceOnModel, type: 'faceOnModel', label: 'Portée' })
      }

      if (formData.existingPhotos.dos && !formData.deletedPhotos.dos) {
        items.push({ id: 'photo-dos', url: formData.existingPhotos.dos, type: 'dos', label: 'Dos' })
      } else if (formData.photoDos) {
        const blobUrl = URL.createObjectURL(formData.photoDos)
        blobUrls.push(blobUrl)
        items.push({ id: 'photo-dos', url: blobUrl, type: 'dos', label: 'Dos', isNew: true, file: formData.photoDos })
      }

      if (formData.existingPhotos.dosOnModel) {
        items.push({ id: 'photo-dosOnModel', url: formData.existingPhotos.dosOnModel, type: 'faceOnModel', label: 'Portée dos' })
      }

      // Détails (id stable basé sur l'index)
      (formData.existingPhotos.details || []).forEach((url, i) => {
        if (!isDetailDeleted(i)) {
          items.push({ id: `photo-detail-${i}`, url, type: 'detail', label: `Détail ${i + 1}` })
        }
      })

      // Conserver l'ordre existant si possible
      if (photoOrder.length > 0) {
        const orderedItems: PhotoItem[] = []
        const remainingItems = [...items]

        photoOrder.forEach(orderedPhoto => {
          const index = remainingItems.findIndex(item => item.id === orderedPhoto.id)
          if (index !== -1) {
            orderedItems.push(remainingItems[index])
            remainingItems.splice(index, 1)
          }
        })

        // Ajouter les nouvelles photos à la fin
        orderedItems.push(...remainingItems)
        setPhotoOrder(orderedItems)
      } else if (initialData?.imageUrls && initialData.imageUrls.length > 0) {
    const sorted = [...items].sort((a, b) => {
      const idxA = initialData.imageUrls!.indexOf(a.url)
      const idxB = initialData.imageUrls!.indexOf(b.url)
      if (idxA === -1 && idxB === -1) return 0
      if (idxA === -1) return 1
      if (idxB === -1) return -1
      return idxA - idxB
    })
    setPhotoOrder(sorted)
  } else {
    setPhotoOrder(items)
  }

      // Cleanup des URLs blob
      return () => {
        blobUrls.forEach(url => URL.revokeObjectURL(url))
      }
    }, [
      formData.existingPhotos,
      formData.deletedPhotos,
      formData.photoFace,
      formData.photoDos,
    ])

    const typeTaille = detectTypeTaille(formData.categorie)
    const taillesDisponibles = getTaillesPourCategorie(formData.categorie)
    const matieresDisponibles = getMatieresForCategorie(formData.categorie)
    const modelesDisponibles = getModelesForCategorie(formData.categorie)
    const { priority: priorityColors, others: otherColors } = getColorsPrioritized(formData.categorie)
    const [showAllColors, setShowAllColors] = useState(false)
    const displayedColors = showAllColors ? [...priorityColors, ...otherColors] : priorityColors

    // Catégories à afficher
    const displayCategories = isAdmin && selectedChineuse 
      ? selectedChineuse.categories 
      : categories

    // =====================
    // CAMERA HANDLERS
    // =====================
    const handleCameraCapture = async (type: 'face' | 'dos' | 'details', file: File) => {
      if (type === 'face' || type === 'dos') {
        try {
          // Upload vers Bunny
          setUploadingCount(c => c + 1)
          const base64 = await compressImage(file)
          const timestamp = Date.now()
          const random = Math.random().toString(36).substring(2, 8)
          const path = `produits/temp_${timestamp}_${random}.jpg`

          const response = await fetch('/api/detourage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64, uploadOnly: true })
          })
          const data = await response.json()

          if (!data.success) {
            throw new Error(data.error || 'Erreur upload')
          }

          setUploadedPhotoUrl(data.maskUrl)
          setPhotoToEdit({ file, type })
      } catch (err) {
          console.error('Erreur upload:', err)
          alert('Erreur : FA500')
        } finally {
          setUploadingCount(c => c - 1)
        }
      } else if (type === 'details') {
        // Photo de détail : recadrage carré automatique côté serveur (cover 1200),
        // sans passer par l'éditeur. Recadrage manuel toujours possible après coup.
        try {
          setUploadingCount(c => c + 1)
          const base64 = await compressImage(file)

          const response = await fetch('/api/detourage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64, uploadOnly: true, skipDetourage: true })
          })
          const data = await response.json()

          if (!data.success) {
            throw new Error(data.error || 'Erreur upload')
          }

          setFormData(prev => ({
            ...prev,
            existingPhotos: { ...prev.existingPhotos, details: [...(prev.existingPhotos.details || []), data.maskUrl] }
          }))
        } catch (err) {
          console.error('Erreur upload détail:', err)
          alert('Erreur : FA500')
        } finally {
          setUploadingCount(c => c - 1)
        }
      }
    }

    const handlePhotoEditorConfirm = async (processedUrl: string) => {
      if (photoToEdit) {
        if (photoToEdit.type === 'face') {
          setFormData(prev => ({
            ...prev,
            existingPhotos: { ...prev.existingPhotos, face: processedUrl },
            photoFace: null,
            deletedPhotos: { ...prev.deletedPhotos, face: false }
          }))
        } else if (photoToEdit.type === 'dos') {
          setFormData(prev => ({
            ...prev,
            existingPhotos: { ...prev.existingPhotos, dos: processedUrl },
            photoDos: null,
            deletedPhotos: { ...prev.deletedPhotos, dos: false }
          }))
        } else if ((photoToEdit.type as any) === 'faceOnModel') {
          setFormData(prev => ({
            ...prev,
            existingPhotos: { ...prev.existingPhotos, faceOnModel: processedUrl },
            deletedPhotos: { ...prev.deletedPhotos, faceOnModel: false }
          }))
        } else if (photoToEdit.type === 'details') {
          const idx = photoToEdit.detailIndex
          setFormData(prev => {
            const current = prev.existingPhotos.details || []
            const next = typeof idx === 'number'
              ? current.map((u, i) => (i === idx ? processedUrl : u))
              : [...current, processedUrl]
            return { ...prev, existingPhotos: { ...prev.existingPhotos, details: next } }
          })
        }
      }
      setPhotoToEdit(null)
      setUploadedPhotoUrl(null)
    }

    const handlePhotoEditorCancel = () => {
      setPhotoToEdit(null)
      setUploadedPhotoUrl(null)
    }

    // Analyser produit avec IA (couleur, motif, modèle, description)
    const analyzeProduct = async (imageUrl: string): Promise<{
      couleur?: string, motif?: string, modele?: string,
      sleeveLength?: string, collarType?: string, garmentLength?: string,
      closureType?: string, shoeType?: string,
      descriptions?: {fr: string, en: string}
    } | null> => {
      setGeneratingDesc(true)
      try {
        const response = await fetch('/api/analyze-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl,
            nom: formData.nom,
            marque: formData.marque,
            categorie: formData.categorie,
            matiere: formData.material,
            taille: formData.taille,
            madeIn: formData.madeIn,
          }),
        })
        const data = await response.json()
        if (data.success) {
          return data
        }
        return null
      } catch (err) {
        console.error(err)
        return null
      } finally {
        setGeneratingDesc(false)
      }
    }

    const handleGenerateTryon = async () => {
    const faceUrl = formData.existingPhotos.face
    const dosUrl = formData.existingPhotos.dos
    if (!faceUrl) {
      alert('Photo face requise pour générer les portés')
      return
    }
    setGeneratingTryon(true)
    try {
      const requests: Promise<void>[] = []
      // Seed partagé pour avoir le même mannequin face + dos
      const sharedSeed = Math.floor(Math.random() * 1_000_000)

      // Porté face
      requests.push(
        fetch('/api/generate-tryon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageUrl: faceUrl, productName: formData.nom, categorie: formData.categorie, matiere: formData.material, view: 'front', seed: sharedSeed }),
        })
          .then(r => r.json())
          .then(data => {
            if (data.success && data.onModelUrl) {
              setFormData(prev => ({
                ...prev,
                existingPhotos: { ...prev.existingPhotos, faceOnModel: data.onModelUrl },
                deletedPhotos: { ...prev.deletedPhotos, faceOnModel: false },
              }))
            }
          })
      )

      // Porté dos (si photo dos existe)
      if (dosUrl) {
        requests.push(
          fetch('/api/generate-tryon', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageUrl: dosUrl, productName: formData.nom, categorie: formData.categorie, matiere: formData.material, view: 'back', seed: sharedSeed }),
          })
            .then(r => r.json())
            .then(data => {
              if (data.success && data.onModelUrl) {
                setFormData(prev => ({
                  ...prev,
                  existingPhotos: { ...prev.existingPhotos, dosOnModel: data.onModelUrl },
                  deletedPhotos: { ...prev.deletedPhotos, dosOnModel: false },
                }))
              }
            })
        )
      }

      await Promise.all(requests)
    } catch (err) {
      console.error('Erreur génération portés:', err)
      alert('Erreur lors de la génération des portés')
    } finally {
      setGeneratingTryon(false)
    }
  }

    // Accepter suggestion popup
    const handleAcceptSuggestion = async () => {
      if (suggestedDesc) {
        const combined = `${suggestedDesc.fr}\n\n🇬🇧 ${suggestedDesc.en}`
        const newFormData = { ...formData, description: combined }
        setSuggestedDesc(null)
        await onSubmit({
          ...newFormData,
          photoOrder
        })
      }
    }

    // Refuser suggestion popup
    const handleRejectSuggestion = () => {
      if (suggestedDesc) {
        const combined = `${suggestedDesc.fr}\n\n🇬🇧 ${suggestedDesc.en}`
        setFormData(prev => ({ ...prev, description: combined }))
      }
      setSuggestedDesc(null)
    }

    // =====================
    // EXCEL TEMPLATE GENERATION
    // =====================
    const generateExcelTemplate = async () => {
      const categoriesAutorisees = displayCategories.map(c => c.label)
      
      const workbook = new ExcelJS.Workbook()
      workbook.creator = 'Nouvelle Rive'
      workbook.created = new Date()
      
      // Couleurs
      const NR_BLUE = '22209C'
      const NR_LIGHT_BLUE = 'E8E8F5'
      const WHITE = 'FFFFFF'
      const GRAY_LIGHT = 'F5F5F5'
      const GRAY_TEXT = '666666'
      const RED = 'DC2626'
      const ORANGE = 'F59E0B'

      // === FEUILLE PRODUITS ===
      const wsProduits = workbook.addWorksheet('Produits', {
        views: [{ showGridLines: false }],
        properties: { defaultColWidth: 15 }
      })
      
      // Définir les colonnes - AJOUT SKU EN PREMIÈRE POSITION
      wsProduits.columns = [
        { key: 'sku', width: 15 },
        { key: 'nom', width: 35 },
        { key: 'categorie', width: 25 },
        { key: 'prix', width: 12 },
        { key: 'quantite', width: 12 },
        { key: 'marque', width: 20 },
        { key: 'taille', width: 12 },
        { key: 'matiere', width: 18 },
        { key: 'couleur', width: 15 },
        { key: 'madein', width: 18 },
        { key: 'description', width: 45 },
      ]
      
      // === HEADER ===
      wsProduits.addRow([])
      wsProduits.addRow(['', '', 'NOUVELLE RIVE'])
      wsProduits.mergeCells('C2:F2')
      const titleCell = wsProduits.getCell('C2')
      titleCell.font = { name: 'Helvetica', size: 24, bold: true, color: { argb: NR_BLUE } }
      titleCell.alignment = { horizontal: 'left', vertical: 'middle' }
      wsProduits.getRow(2).height = 35
      
      const displayName = userName || (isAdmin && selectedChineuse ? selectedChineuse.nom : 'Chineuse')
      wsProduits.addRow(['', '', `Template d'import · ${displayName}`])
      wsProduits.mergeCells('C3:F3')
      const subtitleCell = wsProduits.getCell('C3')
      subtitleCell.font = { name: 'Helvetica', size: 11, italic: true, color: { argb: GRAY_TEXT } }
      subtitleCell.alignment = { horizontal: 'left', vertical: 'middle' }
      
      wsProduits.addRow([])
      wsProduits.addRow(['', '', '⚠️ Les champs avec * sont obligatoires. SKU est optionnel (généré auto si vide).'])
      wsProduits.mergeCells('C5:K5')
      const instructionCell = wsProduits.getCell('C5')
      instructionCell.font = { name: 'Helvetica', size: 10, color: { argb: RED } }
      instructionCell.alignment = { horizontal: 'left', vertical: 'middle' }
      
      wsProduits.addRow([])
      
      const headers = ['SKU', 'Nom *', 'Catégorie *', 'Prix € *', 'Quantité', 'Marque', 'Taille', 'Matière', 'Couleur', 'Made in', 'Description']
      const headerRow = wsProduits.addRow(headers)
      headerRow.height = 28
      
      headerRow.eachCell((cell, colNumber) => {
        const isSkuCol = colNumber === 1
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isSkuCol ? ORANGE : NR_BLUE } }
        cell.font = { name: 'Helvetica', size: 11, bold: true, color: { argb: WHITE } }
        cell.alignment = { horizontal: 'center', vertical: 'middle' }
        cell.border = {
          top: { style: 'thin', color: { argb: isSkuCol ? ORANGE : NR_BLUE } },
          bottom: { style: 'thin', color: { argb: isSkuCol ? ORANGE : NR_BLUE } },
          left: { style: 'thin', color: { argb: isSkuCol ? ORANGE : NR_BLUE } },
          right: { style: 'thin', color: { argb: isSkuCol ? ORANGE : NR_BLUE } },
        }
      })
      
      const DATA_START_ROW = 8
      const DATA_END_ROW = 57
      
      for (let i = 0; i < 50; i++) {
        const dataRow = wsProduits.addRow(['', '', '', '', 1, '', '', '', '', '', ''])
        dataRow.height = 24
        
        dataRow.eachCell((cell, colNumber) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: i % 2 === 0 ? WHITE : GRAY_LIGHT }
          }
          cell.font = { name: 'Helvetica', size: 10, color: { argb: '333333' } }
          cell.alignment = { horizontal: 'left', vertical: 'middle' }
          cell.border = {
            bottom: { style: 'hair', color: { argb: 'DDDDDD' } },
          }
          
          if (colNumber === 1) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: i % 2 === 0 ? 'FEF3C7' : 'FDE68A' }
            }
          }
          else if (colNumber >= 2 && colNumber <= 4) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: i % 2 === 0 ? NR_LIGHT_BLUE : 'F0F0FA' }
            }
          }
        })
      }
      
      if (categoriesAutorisees.length > 0) {
        for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
          wsProduits.getCell(`C${row}`).dataValidation = {
            type: 'list',
            allowBlank: false,
            formulae: [`Listes!$A$2:$A$${categoriesAutorisees.length + 1}`],
            showErrorMessage: true,
            errorTitle: 'Catégorie invalide',
            error: 'Veuillez choisir une catégorie dans la liste.',
            showInputMessage: true,
            promptTitle: 'Catégorie',
            prompt: 'Sélectionnez une catégorie dans la liste'
          }
        }
      }
      
      for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
        wsProduits.getCell(`G${row}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`Listes!$B$2:$B$${ALL_TAILLES.length + 1}`],
          showErrorMessage: true,
          errorTitle: 'Taille invalide',
          error: 'Veuillez choisir une taille dans la liste ou laisser vide.',
        }
      }
      
      for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
        wsProduits.getCell(`J${row}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`Listes!$C$2:$C$${MADE_IN_OPTIONS.length + 1}`],
        }
      }

      // Validation matières (colonne H)
      for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
        wsProduits.getCell(`H${row}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`Listes!$D$2:$D$${ALL_MATIERES.length + 1}`],
        }
      }
      
      for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
        wsProduits.getCell(`D${row}`).dataValidation = {
          type: 'decimal',
          operator: 'greaterThan',
          formulae: [0],
          allowBlank: false,
          showErrorMessage: true,
          errorTitle: 'Prix invalide',
          error: 'Le prix doit être un nombre positif.',
        }
        wsProduits.getCell(`D${row}`).numFmt = '#,##0.00 €'
      }
      
      for (let row = DATA_START_ROW; row <= DATA_END_ROW; row++) {
        wsProduits.getCell(`E${row}`).dataValidation = {
          type: 'whole',
          operator: 'greaterThanOrEqual',
          formulae: [1],
          allowBlank: true,
          showErrorMessage: true,
          errorTitle: 'Quantité invalide',
          error: 'La quantité doit être un nombre entier >= 1.',
        }
      }
      
      const wsListes = workbook.addWorksheet('Listes', { state: 'veryHidden' })
      
      wsListes.getCell('A1').value = 'Catégories'
      categoriesAutorisees.forEach((cat, i) => {
        wsListes.getCell(`A${i + 2}`).value = cat
      })
      
      wsListes.getCell('B1').value = 'Tailles'
      ALL_TAILLES.forEach((taille, i) => {
        wsListes.getCell(`B${i + 2}`).value = taille
      })
      
      wsListes.getCell('C1').value = 'Made in'
      MADE_IN_OPTIONS.forEach((opt, i) => {
        wsListes.getCell(`C${i + 2}`).value = opt
      })

      // Matières
      wsListes.getCell('D1').value = 'Matières'
      ALL_MATIERES.forEach((mat, i) => {
        wsListes.getCell(`D${i + 2}`).value = mat
      })
      
      const wsAide = workbook.addWorksheet('Aide', { 
        views: [{ showGridLines: false }],
        properties: { tabColor: { argb: NR_BLUE } }
      })
      
      wsAide.columns = [{ width: 5 }, { width: 20 }, { width: 60 }]
      
      wsAide.addRow([])
      wsAide.addRow(['', 'GUIDE D\'IMPORT'])
      wsAide.mergeCells('B2:C2')
      wsAide.getCell('B2').font = { name: 'Helvetica', size: 18, bold: true, color: { argb: NR_BLUE } }
      
      wsAide.addRow([])
      
      const aideData = [
        ['Champ', 'Description'],
        ['SKU', 'Référence unique (optionnel). Si vide, sera généré automatiquement. Ex: PV31, ABC123'],
        ['Nom *', 'Nom de l\'article (obligatoire).'],
        ['Catégorie *', 'Choisir dans la liste déroulante (obligatoire).'],
        ['Prix € *', 'Prix de vente en euros (obligatoire). Ex: 45 ou 129.90'],
        ['Quantité', 'Nombre d\'exemplaires. Par défaut: 1'],
        ['Marque', 'Marque ou griffe du vêtement. Ex: Chanel, Sézane...'],
        ['Taille', 'Choisir dans la liste. Dépend de la catégorie (vêtements, chaussures, bagues).'],
        ['Matière', 'Composition principale. Ex: Cuir, Soie, Coton, Laine...'],
        ['Couleur', 'Couleur principale. Ex: Noir, Bleu marine, Écru...'],
        ['Made in', 'Pays de fabrication si connu.'],
        ['Description', 'État, époque, détails particuliers, défauts éventuels...'],
      ]
      
      aideData.forEach((row, i) => {
        const r = wsAide.addRow(['', ...row])
        if (i === 0) {
          r.eachCell((cell, col) => {
            if (col > 1) {
              cell.font = { name: 'Helvetica', size: 11, bold: true, color: { argb: WHITE } }
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NR_BLUE } }
            }
          })
        } else if (i === 1) {
          r.getCell(2).font = { name: 'Helvetica', size: 10, bold: true, color: { argb: ORANGE } }
          r.getCell(3).font = { name: 'Helvetica', size: 10 }
        } else {
          r.getCell(2).font = { name: 'Helvetica', size: 10, bold: true }
          r.getCell(3).font = { name: 'Helvetica', size: 10 }
        }
      })
      
      wsAide.addRow([])
      wsAide.addRow(['', '📌 Vos catégories autorisées:'])
      wsAide.getCell(`B${wsAide.rowCount}`).font = { name: 'Helvetica', size: 11, bold: true, color: { argb: NR_BLUE } }
      
      categoriesAutorisees.forEach(cat => {
        const r = wsAide.addRow(['', `  • ${cat}`])
        r.getCell(2).font = { name: 'Helvetica', size: 10 }
      })
      
      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      
      const safeName = (userName || 'Chineuse').replace(/[^a-zA-Z0-9]/g, '_')
      const link = document.createElement('a')
      link.href = url
      link.download = `Import_NouvelleRive_${safeName}.xlsx`
      link.click()
      
      URL.revokeObjectURL(url)
    }

    // =====================
    // EXCEL IMPORT
    // =====================
    const handleExcelImport = async () => {
      if (!excelFile || !onExcelImport) return
      
      setImportLoading(true)
      
      try {
        const reader = new FileReader()
        
        reader.onload = async (event) => {
          try {
            const data = new Uint8Array(event.target?.result as ArrayBuffer)
            const workbook = XLSX.read(data, { type: 'array' })
            const sheet = workbook.Sheets[workbook.SheetNames[0]]
            const raw = XLSX.utils.sheet_to_json(sheet, { header: 1 })
            
            let headersIndex = -1
            let mapping: Record<string, number> = {}
            
            for (let i = 0; i < Math.min(raw.length, 15); i++) {
              const line = raw[i] as string[]
              if (!line) continue
              
              const map: Record<string, number> = {}
              line.forEach((cell, index) => {
                if (!cell) return
                const key = getAliasKey(String(cell).replace(/\s*\*\s*/g, ''))
                if (key) map[key] = index
              })
              
              if (map.nom !== undefined && map.categorie !== undefined && map.prix !== undefined) {
                headersIndex = i
                mapping = map
                break
              }
            }
            
            if (headersIndex === -1) {
              alert("❌ Colonnes obligatoires non trouvées : 'Nom', 'Catégorie', 'Prix'\n\nUtilisez le template fourni.")
              setImportLoading(false)
              return
            }
            
            const rows = (raw as any[]).slice(headersIndex + 1)
            const categoriesAutorisees = displayCategories.map(c => c.label.toLowerCase().trim())
            
            const produits: ExcelImportData[] = []
            const erreurs: string[] = []
            
            for (let idx = 0; idx < rows.length; idx++) {
              const row = rows[idx] as any[]
              if (!row) continue
              
              const rec: Record<string, any> = {}
              for (const key in mapping) {
                rec[key] = row[mapping[key]]
              }
              
              if (!rec.nom && !rec.categorie && !rec.prix) continue
              
              const rowNum = idx + headersIndex + 2
              
              if (!rec.nom || !String(rec.nom).trim()) {
                erreurs.push(`Ligne ${rowNum}: Nom manquant`)
                continue
              }
              if (!rec.categorie || !String(rec.categorie).trim()) {
                erreurs.push(`Ligne ${rowNum}: Catégorie manquante`)
                continue
              }
              if (!rec.prix) {
                erreurs.push(`Ligne ${rowNum}: Prix manquant`)
                continue
              }
              
              const nom = String(rec.nom).trim()
              const categorie = String(rec.categorie).trim()
              const prix = parseFloat(String(rec.prix).toString().replace(',', '.').replace(/[^\d.]/g, ''))
              
              if (!categoriesAutorisees.includes(categorie.toLowerCase().trim())) {
                erreurs.push(`Ligne ${rowNum}: Catégorie "${categorie}" non autorisée`)
                continue
              }
              
              const catMatch = displayCategories.find(c => c.label.toLowerCase().trim() === categorie.toLowerCase().trim())
              if (!catMatch?.idsquare) {
                erreurs.push(`Ligne ${rowNum}: Catégorie "${categorie}" non configurée`)
                continue
              }
              
              if (isNaN(prix) || prix <= 0) {
                erreurs.push(`Ligne ${rowNum}: Prix invalide`)
                continue
              }
              
              let skuValue: string | undefined = undefined
              if (rec.sku !== undefined && rec.sku !== null && rec.sku !== '') {
                const skuRaw = rec.sku
                if (typeof skuRaw === 'number') {
                  skuValue = String(skuRaw)
                } else {
                  skuValue = String(skuRaw).trim()
                }
                if (!skuValue) skuValue = undefined
              }
              
              produits.push({
                nom,
                categorie,
                prix,
                quantite: parseInt(String(rec.quantite)) || 1,
                marque: rec.marque ? String(rec.marque).trim() : '',
                taille: rec.taille ? String(rec.taille).trim() : '',
                material: rec.material ? String(rec.material).trim() : '',
                color: rec.color ? String(rec.color).trim() : '',
                description: rec.description ? String(rec.description).trim() : '',
                madeIn: rec.madeIn ? String(rec.madeIn).trim() : '',
                sku: skuValue,
              })
            }
            
            if (erreurs.length > 0) {
              const showMax = 5
              alert(`⚠️ ${erreurs.length} erreur(s) :\n\n${erreurs.slice(0, showMax).join('\n')}${erreurs.length > showMax ? `\n... et ${erreurs.length - showMax} autre(s)` : ''}`)
              if (produits.length === 0) {
                setImportLoading(false)
                return
              }
            }
            
            if (produits.length === 0) {
              alert('❌ Aucun produit valide à importer.')
              setImportLoading(false)
              return
            }
            
            // ✅ VÉRIFICATION UNICITÉ DES SKU FOURNIS
            const skusToCheck = produits.filter(p => p.sku).map(p => p.sku!)
            const skuDoublons: string[] = []

            for (const skuToCheck of skusToCheck) {
              const isUnique = await checkSkuUnique(skuToCheck)
              if (!isUnique) {
                skuDoublons.push(skuToCheck)
              }
            }

            // Filtrer les produits avec SKU doublon
            const produitsValides = produits.filter(p => !p.sku || !skuDoublons.includes(p.sku))

            if (skuDoublons.length > 0) {
              const msg = `⚠️ ${skuDoublons.length} SKU déjà existant(s) :\n${skuDoublons.join(', ')}\n\nCes lignes seront ignorées.`
              alert(msg)
            }

            if (produitsValides.length === 0) {
              alert('❌ Aucun produit valide à importer (tous les SKU existent déjà).')
              setImportLoading(false)
              return
            }
            
            const withSku = produitsValides.filter(p => p.sku).length
            const withoutSku = produitsValides.length - withSku
            let confirmMsg = `📦 ${produitsValides.length} produit(s) à importer.`
            if (withSku > 0) confirmMsg += `\n\n• ${withSku} avec SKU personnalisé`
            if (withoutSku > 0) confirmMsg += `\n• ${withoutSku} avec SKU auto-généré`
            confirmMsg += '\n\nContinuer ?'
            
            if (!confirm(confirmMsg)) {
              setImportLoading(false)
              return
            }
            
            await onExcelImport(produitsValides)
            
            setExcelFile(null)
            setShowExcelSection(false)
            
          } catch (err: any) {
            alert('❌ Erreur de lecture : ERR')
          } finally {
            setImportLoading(false)
          }
        }

        reader.readAsArrayBuffer(excelFile)

      } catch (err: any) {
        alert('❌ Erreur : ERR')
        setImportLoading(false)
      }
    }

    // =====================
    // GESTION PHOTOS
    // =====================
    const handleDeleteExistingPhoto = (type: 'face' | 'faceOnModel' | 'dos' | 'dosOnModel' | 'detail', index?: number) => {
      setFormData(prev => {
        const newDeletedPhotos = { ...prev.deletedPhotos }
        const newExistingPhotos = { ...prev.existingPhotos }
        
        if (type === 'detail' && typeof index === 'number') {
          const detailsIndexes = [...(newDeletedPhotos.detailsIndexes || [])]
          if (!detailsIndexes.includes(index)) detailsIndexes.push(index)
          newDeletedPhotos.detailsIndexes = detailsIndexes
        } else if (type === 'face') {
          newDeletedPhotos.face = true
          delete newExistingPhotos.face
        } else if (type === 'faceOnModel') {
          newDeletedPhotos.faceOnModel = true
          delete newExistingPhotos.faceOnModel
        } else if (type === 'dos') {
          newDeletedPhotos.dos = true
          delete newExistingPhotos.dos
        } else if (type === 'dosOnModel') {
          newDeletedPhotos.dosOnModel = true
          delete newExistingPhotos.dosOnModel
        }
        
        return { ...prev, deletedPhotos: newDeletedPhotos, existingPhotos: newExistingPhotos }
      })
    }

    const isDetailDeleted = (index: number) => formData.deletedPhotos.detailsIndexes?.includes(index) || false
    const existingDetails = (formData.existingPhotos.details || []).filter((_, i) => !isDetailDeleted(i))

    const handleFormSubmit = async (e: React.FormEvent) => {
      e.preventDefault()

      // En mode création, vérifier que la catégorie a un idsquare (sauf pour les flux qui n'en exigent pas, ex: déposantes)
      if (mode === 'create' && requireSquareCategory) {
        const match = displayCategories.find((c) => c?.label === formData.categorie)
        if (!match?.idsquare) {
          alert('❌ Catégorie non configurée.\n\nContactez NOUVELLE RIVE pour configurer cette catégorie.')
          return
        }
      }

      // Marque obligatoire en création (si demandé par le flux)
      if (mode === 'create' && requireBrand && !formData.marque.trim()) {
        alert('❌ La marque est obligatoire.')
        return
      }

      // Au moins une photo en création (si demandé par le flux)
      if (mode === 'create' && requirePhoto) {
        const hasExistingPhoto = !!(
          (formData.existingPhotos.face && !formData.deletedPhotos.face) ||
          (formData.existingPhotos.dos && !formData.deletedPhotos.dos) ||
          (formData.existingPhotos.details && formData.existingPhotos.details.some((_, i) => !formData.deletedPhotos.detailsIndexes?.includes(i)))
        )
        const hasNewPhoto = !!(formData.photoFace || formData.photoDos || (formData.photosDetails && formData.photosDetails.length > 0))
        if (!hasExistingPhoto && !hasNewPhoto) {
          alert('❌ Au moins une photo est obligatoire.')
          return
        }
      }
      
      // ✅ VÉRIFICATION UNICITÉ SKU
      const finalSku = formData.sku || sku
      if (finalSku) {
        setSkuValidating(true)
        const isUnique = await checkSkuUnique(finalSku, productId)
        setSkuValidating(false)
        if (!isUnique) {
          alert(`❌ Le SKU "${finalSku}" est déjà utilisé par un autre produit.`)
          return
        }
      }

      await onSubmit({
        ...formData,
        photoOrder
      })
    }

    const defaultSubmitLabel = mode === 'create' ? '✓ Ajouter le produit' : '✓ Enregistrer'

    // =====================
    // RENDER
    // =====================
    return (
      <div className="space-y-4">
        
        {/* === GUIDE PHOTO === */}
        <PhotoGuideModal />
        
        {/* === ENCART IMPORTER (Excel + Vinted) === */}
        {mode === 'create' && showExcelImport && onExcelImport && (() => {
          // Excel (toujours) + Vinted optionnel → on calcule le nb de colonnes.
          const nbCols = 1 + (onVintedImport ? 1 : 0) + (onWhatnotImport ? 1 : 0) + (onFleekImport ? 1 : 0)
          const gridClass =
            nbCols === 4 ? 'grid-cols-4'
            : nbCols === 3 ? 'grid-cols-3'
            : nbCols === 2 ? 'grid-cols-2'
            : 'grid-cols-1'
          return (
          <div className="bg-white border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">Importer</h3>
            <div className={`grid gap-x-2 gap-y-1 ${gridClass}`}>
              {/* Ligne 1 : les boutons */}
              <button
                type="button"
                onClick={() => setShowExcelSection(!showExcelSection)}
                className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[#22209C] text-white rounded-lg text-sm hover:bg-[#1a1880] transition-colors"
              >
                <span>Excel</span>
                <span className="text-white/70">{showExcelSection ? '✕' : '+'}</span>
              </button>
              {onVintedImport && (
                <button
                  type="button"
                  onClick={onVintedImport}
                  className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[#09B1BA] text-white rounded-lg text-sm hover:bg-[#078a91] transition-colors"
                >
                  Vinted
                </button>
              )}
              {onWhatnotImport && (
                <button
                  type="button"
                  onClick={onWhatnotImport}
                  className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[#FFCD2D] text-black rounded-lg text-sm hover:bg-[#f0c020] transition-colors"
                >
                  Whatnot
                </button>
              )}
              {onFleekImport && (
                <button
                  type="button"
                  onClick={onFleekImport}
                  className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[#F5C842] text-black rounded-lg text-sm hover:bg-[#e5b832] transition-colors"
                >
                  Fleek
                </button>
              )}
            </div>
          </div>
          )
        })()}
        {mode === 'create' && showExcelImport && onExcelImport && showExcelSection && (
          <div className="bg-white border rounded-lg overflow-hidden">
            <div className="px-4 pb-4 bg-gray-50">
                <p className="text-xs text-gray-500 py-3">
                  Importez plusieurs produits d'un coup via un fichier Excel.
                </p>
                
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={generateExcelTemplate}
                    className="flex items-center justify-center gap-2 px-4 py-2 border border-[#22209C] text-[#22209C] rounded text-sm hover:bg-[#22209C] hover:text-white transition w-fit"
                  >
                    <Download size={16} />
                    Télécharger le template
                  </button>
                  
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.add('border-[#22209C]', 'bg-blue-50')
                    }}
                    onDragLeave={(e) => {
                      e.currentTarget.classList.remove('border-[#22209C]', 'bg-blue-50')
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.remove('border-[#22209C]', 'bg-blue-50')
                      const file = e.dataTransfer.files[0]
                      if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
                        setExcelFile(file)
                      } else {
                        alert('Veuillez déposer un fichier Excel (.xlsx ou .xls)')
                      }
                    }}
                    className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center transition-colors"
                  >
                    {excelFile ? (
                      <div className="flex items-center justify-center gap-3">
                        <FileSpreadsheet size={24} className="text-green-600" />
                        <span className="text-green-600 font-medium">{excelFile.name}</span>
                        <button
                          type="button"
                          onClick={() => setExcelFile(null)}
                          className="text-red-500 hover:text-red-700"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Upload size={32} className="mx-auto text-gray-400" />
                        <p className="text-gray-600">Glissez-déposez votre fichier Excel ici</p>
                        <p className="text-gray-400 text-sm">ou</p>
                        <label className="inline-block px-4 py-2 bg-[#22209C] text-white rounded cursor-pointer hover:opacity-90 transition">
                          Parcourir...
                          <input
                            type="file"
                            accept=".xlsx,.xls"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) setExcelFile(file)
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                  
                  <button
                    type="button"
                    onClick={handleExcelImport}
                    disabled={!excelFile || importLoading}
                    className="w-full py-3 bg-[#22209C] text-white rounded font-medium disabled:opacity-40 hover:opacity-90 transition"
                  >
                    {importLoading ? '⏳ Import en cours...' : `📥 Importer ${excelFile ? excelFile.name : ''}`}
                  </button>
                </div>
              </div>
          </div>
        )}

        {/* === FORMULAIRE === */}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          
          {/* SÉLECTION CHINEUSE (Admin only) */}
          {isAdmin && chineuses.length > 0 && (
            <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
              <label className="block text-sm font-medium text-purple-700 mb-2">
                Créer en tant que
              </label>
              <select
                value={selectedChineuse?.uid || ''}
                onChange={(e) => {
                  const chineuse = chineuses.find(c => c.uid === e.target.value) || null
                  onChineuseChange?.(chineuse)
                  setFormData(prev => ({ ...prev, categorie: '', taille: '' }))
                }}
                required
                className="w-full border rounded px-3 py-2 bg-white"
              >
                <option value="">Sélectionner une chineuse</option>
                {chineuses.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.nom} ({c.trigramme})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* CHAMPS OBLIGATOIRES */}
          <div className="bg-white border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">Obligatoire</h3>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              
              {/* Nom de la pièce */}
              <div className="col-span-3">
                <label className="block text-xs font-medium mb-1">Nom de la pièce *</label>
                <div className="flex">
                  {mode === 'create' && sku && (
                    <span className="px-3 py-1.5 bg-gray-100 border border-r-0 rounded-l text-sm text-gray-600 whitespace-nowrap">
                      {sku} —
                    </span>
                  )}
                  <input
                    type="text"
                    value={formData.nom}
                    onChange={(e) => {
                    const nom = e.target.value
                    const updates: any = { nom }
                    if (!formData.marque) {
                      const detected = detectMarque(nom)
                      if (detected) updates.marque = detected
                    }
                    if (!formData.modele) {
                      const detected = detectModele(nom)
                      if (detected) updates.modele = detected
                    }
                    if (!formData.motif) {
                      const detectedMotif = detectMotif(nom)
                      if (detectedMotif) updates.motif = detectedMotif
                    }
                    // Catégorie auto (ex: "blouson" → Veste / Manteau) si pas encore choisie
                    if (!formData.categorie) {
                      const detectedCat = detectCategorieFromTitre(nom, displayCategories)
                      if (detectedCat?.label) {
                        updates.categorie = detectedCat.label
                        const tailles = getTaillesPourCategorie(detectedCat.label)
                        if (tailles.length === 1) updates.taille = tailles[0]
                      }
                    }
                    setFormData(prev => ({ ...prev, ...updates }))
                  }}
                    required
                    className={`w-full border rounded px-2 py-1.5 text-sm ${mode === 'create' && sku ? 'rounded-l-none' : ''}`}
                    placeholder="Nom du produit"
                  />
                </div>
              </div>

              {/* SKU */}
              <div className="col-span-2 md:col-span-1">
                <label className="block text-xs font-medium mb-1">
                  SKU {isAdmin && <span className="text-orange-500 text-xs">(modifiable)</span>}
                </label>
                {isAdmin ? (
                  <input
                    type="text"
                    value={formData.sku || sku || ''}
                    onChange={(e) => setFormData({ ...formData, sku: e.target.value.toUpperCase() })}
                    className="w-full border border-orange-300 rounded px-2 py-1.5 text-sm bg-orange-50"
                    placeholder={sku || 'SKU'}
                  />
                ) : (
                  <input
                    type="text"
                    value={sku || '—'}
                    readOnly
                    tabIndex={-1}
                    className="w-full border rounded px-2 py-1.5 text-sm bg-gray-50 text-gray-600 cursor-not-allowed select-none"
                  />
                )}
                {nextAvailableSku && (
                  <p className="text-xs text-green-600 mt-1">Prochain SKU suggéré : <strong>{nextAvailableSku}</strong></p>
                )}
                </div>

              {/* Catégorie */}
              <div className="col-span-2 md:col-span-2">
                <label className="block text-xs font-medium mb-1">Catégorie</label>
                <select
                  value={formData.categorie}
                  onChange={(e) => {
                    const newCat = e.target.value
                    const tailles = getTaillesPourCategorie(newCat)
                    const defaultTaille = tailles.length === 1 ? tailles[0] : ''
                    setFormData({ ...formData, categorie: newCat, taille: defaultTaille, modele: '' })
                  }}
                  required
                  disabled={isAdmin && chineuses.length > 0 && !selectedChineuse}
                  className="w-full border rounded px-2 py-1.5 text-sm disabled:bg-gray-100"
                >
                  <option value="">Choisir...</option>
                  {displayCategories.map((cat, i) => (
                    <option key={i} value={cat.label}>{cat.label}</option>
                  ))}
                </select>
              </div>

              {/* Quantité — sur la même ligne que Catégorie en desktop */}
              <div className="col-span-2 md:col-span-2">
                <label className="block text-xs font-medium mb-1">Quantité</label>
                <input
                  type="number"
                  value={lockQuantity ? '1' : formData.quantite}
                  onChange={lockQuantity ? undefined : (e) => setFormData({ ...formData, quantite: e.target.value })}
                  readOnly={lockQuantity}
                  tabIndex={lockQuantity ? -1 : undefined}
                  className={`w-full border rounded px-2 py-1.5 text-sm ${lockQuantity ? 'bg-gray-50 text-gray-600 cursor-not-allowed' : ''}`}
                />
              </div>

            </div>

            {/* Taille / Prix / Quantité — toujours 3 colonnes égales */}
            <div className="grid grid-cols-3 gap-3 mt-3">
              {/* Taille */}
              <div>
                <label className="block text-xs font-medium mb-1">
                  {typeTaille === 'chaussures' ? 'Pointure' : 'Taille'}
                </label>
                {taillesDisponibles.length > 0 ? (
                  <select
                    value={formData.taille}
                    onChange={(e) => setFormData({ ...formData, taille: e.target.value })}
                    required
                    className="w-full border rounded px-2 py-1.5 text-sm"
                  >
                    <option value="">Choisir...</option>
                    {taillesDisponibles.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value="N/A"
                    disabled
                    className="w-full border rounded px-2 py-1.5 text-sm bg-gray-100 text-gray-500"
                  />
                )}
              </div>

              {/* Prix */}
              <div>
                <label className="block text-xs font-medium mb-1">Prix (€)</label>
                <input
                  type="number"
                  value={formData.prix}
                  onChange={(e) => setFormData({ ...formData, prix: e.target.value })}
                  step="0.01"
                  min="0"
                  required
                  className="w-full border rounded px-2 py-1.5 text-sm"
                  placeholder={formData.prixAchat ? `${Math.round(parseFloat(formData.prixAchat) * 2.5)} (suggéré achat × 2.5)` : '45'}
                />
                {priceRangeFor && (() => {
                  const range = priceRangeFor(formData.marque || '', formData.categorie || '')
                  if (!range) return null
                  const prixNum = parseFloat(formData.prix || '')
                  const isOutOfRange = !!formData.prix && (prixNum < range.min || prixNum > range.max)
                  return (
                    <p className={`text-[11px] mt-1 ${isOutOfRange ? 'text-orange-600' : 'text-gray-500'}`}>
                      💡 Fourchette conseillée : <strong>{range.min}€ – {range.max}€</strong>
                      {isOutOfRange && ' — hors fourchette'}
                    </p>
                  )
                })()}
              </div>

              {/* Black Week */}
              {(typeof tauxCom === 'number' || isHousePurchaseTrigramme(trigramme)) && (
                <div>
                  <label className="block text-xs font-medium mb-1">{OPERATION_EN_COURS.label} (max {plafondPiece(OPERATION_EN_COURS, { maison: isHousePurchaseTrigramme(trigramme), tauxCom })} %)</label>
                  <select
                    value={formData.remiseBlackWeek ?? '0'}
                    onChange={(e) => setFormData({ ...formData, remiseBlackWeek: e.target.value })}
                    className="w-full border border-black bg-black text-white rounded px-2 py-1.5 text-sm"
                  >
                    <option value="0">Aucune</option>
                    {choixRemisePiece(OPERATION_EN_COURS, { maison: isHousePurchaseTrigramme(trigramme), tauxCom }).map(v => (
                      <option key={v} value={String(v)}>-{v} %</option>
                    ))}
                  </select>
                {Number(formData.remiseBlackWeek || '0') > 0 && parseFloat(formData.prix || '') > 0 && (
                  <p className="text-[11px] mt-1 text-gray-500">
                    Prix client {periodeCourte(OPERATION_EN_COURS)} : <strong>{(() => { const pc = prixClient(parseFloat(formData.prix), Number(formData.remiseBlackWeek)); return formatPrix(pc, { decimals: Number.isInteger(pc) ? 0 : 2 }) })()} €</strong>
                  </p>
                )}
                </div>
              )}

              {/* Prix d'achat + marge nette — stock maison acheté (NR + acheteuse ACH).
                  Les autres chineuses ne payent pas d'achat, leur marge dépend de la
                  rétrocession, donc ce champ ne s'affiche pas pour elles. */}
              {isHousePurchaseTrigramme(trigramme) && (
                <div>
                  <label className="block text-xs font-medium mb-1">Prix d'achat (€) <span className="text-gray-400 font-normal">article + protection</span></label>
                  <input
                    type="number"
                    value={formData.prixAchat || ''}
                    onChange={(e) => setFormData({ ...formData, prixAchat: e.target.value })}
                    step="0.01"
                    min="0"
                    className="w-full border rounded px-2 py-1.5 text-sm"
                    placeholder="ex: 71.29"
                  />
                </div>
              )}

              {/* Frais de port — exclus de la TVA, inclus dans le coût acheteuse */}
              {isHousePurchaseTrigramme(trigramme) && (
                <div>
                  <label className="block text-xs font-medium mb-1">Frais de port (€)</label>
                  <input
                    type="number"
                    value={formData.fraisPort || ''}
                    onChange={(e) => setFormData({ ...formData, fraisPort: e.target.value })}
                    step="0.01"
                    min="0"
                    className="w-full border rounded px-2 py-1.5 text-sm"
                    placeholder="ex: 5.90"
                  />
                  {(() => {
                    const pa = parseFloat(formData.prixAchat || '')
                    const pv = parseFloat(formData.prix || '')
                    const port = parseFloat(formData.fraisPort || '') || 0
                    if (!Number.isFinite(pa) || !Number.isFinite(pv)) return null
                    const margeTva = Math.round(margeTtcVersHt(pv - pa))
                    const margeAch = Math.round(margeTtcVersHt(pv - pa - port))
                    return (
                      <div className="text-[11px] mt-1 space-y-0.5">
                        <p className="text-gray-500">
                          Marge TVA (hors port) : <strong className={margeTva < 0 ? 'text-red-600' : 'text-green-700'}>{margeTva} €</strong>
                        </p>
                        <p className="text-gray-500">
                          Marge acheteuse (avec port) : <strong className={margeAch < 0 ? 'text-red-600' : 'text-[#09B1BA]'}>{margeAch} €</strong>
                        </p>
                      </div>
                    )
                  })()}
                </div>
              )}

              {/* Date d'achat — range la pièce dans le bon mois du P&L. Posée
                  par le reçu Vinted ; à corriger à la main pour les saisies
                  manuelles, où elle vaut par défaut la date de création. */}
              {isHousePurchaseTrigramme(trigramme) && (
                <div>
                  <label className="block text-xs font-medium mb-1">Date d&apos;achat</label>
                  <input
                    type="date"
                    value={formData.achatDateCommande || ''}
                    onChange={(e) => setFormData({ ...formData, achatDateCommande: e.target.value })}
                    className="w-full border rounded px-2 py-1.5 text-sm"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Mois d&apos;imputation dans le P&amp;L.</p>
                </div>
              )}

            </div>

            {/* Marque (obligatoire si requireBrand) */}
            {requireBrand && (
              <div className="mt-3">
                <label className="block text-xs font-medium mb-1">Marque *</label>
                <input
                  type="text"
                  value={formData.marque}
                  onChange={(e) => setFormData({ ...formData, marque: e.target.value })}
                  required
                  className="w-full border rounded px-2 py-1.5 text-sm"
                  placeholder="Chanel..."
                />
              </div>
            )}

            {/* Dimensions sac (obligatoire) */}
            {formData.categorie.toLowerCase().includes('sac') && (
              <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t">
                <div>
                  <label className="block text-xs font-medium mb-1">Longueur (cm) *</label>
                  <input
                    type="number"
                    value={formData.bagLength || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      const updated = { ...formData, bagLength: val }
                      const detected = detectBagSizeName(formData.marque, formData.modele, parseFloat(val) || 0, parseFloat(formData.bagHeight || '0') || 0)
                      if (detected) {
                        updated.bagSizeName = `${detected.model} ${detected.sizeName}`
                        if (!formData.modele) updated.modele = detected.model
                      } else {
                        updated.bagSizeName = ''
                      }
                      setFormData(updated)
                    }}
                    className="w-full border rounded px-2 py-1.5 text-sm"
                    placeholder="30"
                    min="1"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Hauteur (cm) *</label>
                  <input
                    type="number"
                    value={formData.bagHeight || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      const updated = { ...formData, bagHeight: val }
                      const detected = detectBagSizeName(formData.marque, formData.modele, parseFloat(formData.bagLength || '0') || 0, parseFloat(val) || 0)
                      if (detected) {
                        updated.bagSizeName = `${detected.model} ${detected.sizeName}`
                        if (!formData.modele) updated.modele = detected.model
                      } else {
                        updated.bagSizeName = ''
                      }
                      setFormData(updated)
                    }}
                    className="w-full border rounded px-2 py-1.5 text-sm"
                    placeholder="20"
                    min="1"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Taille détectée</label>
                  <div className={`w-full border rounded px-2 py-1.5 text-sm ${formData.bagSizeName ? 'bg-green-50 border-green-300 text-green-700 font-medium' : 'bg-gray-100 text-gray-400'}`}>
                    {formData.bagSizeName || '—'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* PHOTOS */}
          <div className="bg-white border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">📸 Photos{requirePhoto ? ' *' : ''}</h3>
            {showPhotoSuggestion && (
              <div className="bg-blue-50 border border-blue-200 text-blue-900 text-xs px-3 py-2 rounded mb-4">
                💡 Nous vous suggérons de mettre <strong>minimum 4 photos</strong> (face, dos, détails) pour une meilleure mise en valeur de votre pièce.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">

              {/* Photo Face */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-blue-700">Face</label>
                
                {formData.existingPhotos.face && !formData.deletedPhotos.face && (
                  <div className="relative group">
                    <img src={formData.existingPhotos.face} alt="Face" className="w-full h-32 object-cover rounded border" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center gap-2">
                      <button 
                        type="button" 
                        onClick={() => {
                          setUploadedPhotoUrl(formData.existingPhotos.face!)
                          setPhotoToEdit({ file: new File([], 'existing'), type: 'face', alreadyProcessed: true })
                        }}
                        className="p-2 bg-purple-500 text-white rounded-full hover:bg-purple-600"
                        title="Modifier"
                      >
                        <ImageIcon size={16} />
                      </button>
                      <button type="button" onClick={() => setDeletePhotoConfirm({ type: 'face' })} className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600">
                        <X size={16} />
                      </button>
                    </div>
                    <span className="absolute bottom-1 left-1 text-xs bg-green-500 text-white px-1.5 py-0.5 rounded">✓</span>
                  </div>
                )}
                
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    ref={cameraFaceRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) handleCameraCapture('face', file)
                      e.target.value = ''
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => cameraFaceRef.current?.click()}
                    className="w-16 h-16 bg-blue-50 border-2 border-dashed border-blue-300 rounded flex items-center justify-center text-blue-600 hover:bg-blue-100 transition"
                    title="Prendre une photo"
                  >
                    <Camera size={20} />
                  </button>
                  
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.add('border-blue-500', 'bg-blue-100')
                    }}
                    onDragLeave={(e) => {
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                      const file = e.dataTransfer.files[0]
                      if (file && file.type.startsWith('image/')) {
                        handleCameraCapture('face', file)
                      } else {
                        alert('Veuillez déposer une image')
                      }
                    }}
                    className={`flex-1 border-2 border-dashed rounded p-2 text-center transition-colors ${formData.existingPhotos.face && !formData.deletedPhotos.face ? 'border-gray-200' : 'border-blue-300 bg-blue-50'}`}
                  >
                    {formData.photoFace ? (
                      <div className="flex items-center justify-center gap-2 text-green-600 h-12">
                        <RefreshCw size={16} />
                        <span className="text-xs truncate max-w-[80px]">{formData.photoFace.name}</span>
                        <button type="button" onClick={() => setFormData({ ...formData, photoFace: null })} className="text-red-500 hover:text-red-700">
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <label className="cursor-pointer block h-12 flex items-center justify-center">
                        <div className="flex items-center gap-2 text-gray-500">
                          <Upload size={16} />
                          <span className="text-xs">{formData.existingPhotos.face ? 'Remplacer' : 'Fichier'}</span>
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) handleCameraCapture('face', file)
                            e.target.value = ''
                          }}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Photo Dos */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-600">Dos</label>
                
                {formData.existingPhotos.dos && !formData.deletedPhotos.dos && (
                  <div className="relative group">
                    <img src={formData.existingPhotos.dos} alt="Dos" className="w-full h-32 object-cover rounded border" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center gap-2">
                      <button 
                        type="button" 
                        onClick={() => {
                          setUploadedPhotoUrl(formData.existingPhotos.dos!)
                          setPhotoToEdit({ file: new File([], 'existing'), type: 'dos', alreadyProcessed: true })
                        }}
                        className="p-2 bg-purple-500 text-white rounded-full hover:bg-purple-600"
                        title="Modifier"
                      >
                        <ImageIcon size={16} />
                      </button>
                      <button type="button" onClick={() => setDeletePhotoConfirm({ type: 'dos' })} className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600">
                        <X size={16} />
                      </button>
                    </div>
                    <span className="absolute bottom-1 left-1 text-xs bg-green-500 text-white px-1.5 py-0.5 rounded">✓</span>
                  </div>
                )}
                
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    ref={cameraDosRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) handleCameraCapture('dos', file)
                      e.target.value = ''
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => cameraDosRef.current?.click()}
                    className="w-16 h-16 bg-gray-50 border-2 border-dashed border-gray-300 rounded flex items-center justify-center text-gray-500 hover:bg-gray-100 transition"
                    title="Prendre une photo"
                  >
                    <Camera size={20} />
                  </button>
                  
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.add('border-blue-500', 'bg-blue-100')
                    }}
                    onDragLeave={(e) => {
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                      const file = e.dataTransfer.files[0]
                      if (file && file.type.startsWith('image/')) {
                        handleCameraCapture('dos', file)
                      } else {
                        alert('Veuillez déposer une image')
                      }
                    }}
                    className="flex-1 border-2 border-dashed border-gray-200 rounded p-2 text-center transition-colors"
                  >
                    {formData.photoDos ? (
                      <div className="flex items-center justify-center gap-2 text-green-600 h-12">
                        <RefreshCw size={16} />
                        <span className="text-xs truncate max-w-[80px]">{formData.photoDos.name}</span>
                        <button type="button" onClick={() => setFormData({ ...formData, photoDos: null })} className="text-red-500 hover:text-red-700">
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <label className="cursor-pointer block h-12 flex items-center justify-center">
                        <div className="flex items-center gap-2 text-gray-500">
                          <Upload size={16} />
                          <span className="text-xs">{formData.existingPhotos.dos ? 'Remplacer' : 'Fichier'}</span>
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) handleCameraCapture('dos', file)
                            e.target.value = ''
                          }}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Photos Détails */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-600">Détails</label>
                
                {existingDetails.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(formData.existingPhotos.details || []).map((url, i) => (
                      !isDetailDeleted(i) && (
                        <div key={i} className="relative group w-14 h-14">
                          <img src={url} alt={`Détail ${i + 1}`} className="w-full h-full object-cover rounded border" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadedPhotoUrl(url)
                                setPhotoToEdit({ file: new File([], 'existing'), type: 'details', alreadyProcessed: true, detailIndex: i, initialMode: 'crop' })
                              }}
                              className="p-1 bg-purple-500 text-white rounded-full hover:bg-purple-600"
                              title="Recadrer"
                            >
                              <ImageIcon size={12} />
                            </button>
                            <button type="button" onClick={() => setDeletePhotoConfirm({ type: 'detail', index: i })} className="p-1 bg-red-500 text-white rounded-full hover:bg-red-600">
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      )
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    ref={cameraDetailsRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) handleCameraCapture('details', file)
                      e.target.value = ''
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => cameraDetailsRef.current?.click()}
                    className="w-16 h-16 bg-gray-50 border-2 border-dashed border-gray-300 rounded flex items-center justify-center text-gray-500 hover:bg-gray-100 transition"
                    title="Prendre une photo"
                  >
                    <Camera size={20} />
                  </button>
                  
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.currentTarget.classList.add('border-blue-500', 'bg-blue-100')
                    }}
                    onDragLeave={(e) => {
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                    }}
                    onDrop={async (e) => {
                      e.preventDefault()
                      e.currentTarget.classList.remove('border-blue-500', 'bg-blue-100')
                      const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'))
                      if (files.length > 0) {
                        for (const file of files) {
                          await handleCameraCapture('details', file)
                        }
                      } else {
                        alert('Veuillez déposer des images')
                      }
                    }}
                    className="flex-1 border-2 border-dashed border-gray-200 rounded p-2 text-center transition-colors"
                  >
                    <label className="cursor-pointer block h-12 flex items-center justify-center">
                      <div className="flex items-center gap-2 text-gray-500">
                        <Upload size={16} />
                        <span className="text-xs">Fichiers</span>
                      </div>
                    <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={async (e) => {
                            const files = Array.from(e.target.files || [])
                            for (const file of files) {
                              await handleCameraCapture('details', file)
                            }
                            e.target.value = ''
                          }}
                          className="hidden"
                        />
                    </label>
                  </div>
                </div>
              </div>

              {/* Vidéo (optionnel) */}
              <VideoUploader
                value={formData.deletedVideo ? '' : (formData.videoUrl || '')}
                skuHint={formData.sku}
                onChange={(url) => setFormData(prev => ({ ...prev, videoUrl: url, deletedVideo: !url }))}
              />
            </div>

            {formData.existingPhotos.faceOnModel && !formData.deletedPhotos.faceOnModel && (
              <div className="mt-4 pt-4 border-t">
                <label className="block text-xs font-medium text-purple-600 mb-2">📷 Photo portée (générée automatiquement)</label>
                <div className="relative group w-32 h-32">
                  <img src={formData.existingPhotos.faceOnModel} alt="Photo portée" className="w-full h-full object-cover rounded border" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center gap-2">
                    <button 
                      type="button" 
                      onClick={() => {
                        setUploadedPhotoUrl(formData.existingPhotos.faceOnModel!)
                        setPhotoToEdit({ file: new File([], 'existing'), type: 'faceOnModel' as any, alreadyProcessed: true } as any)
                      }}
                      className="p-2 bg-purple-500 text-white rounded-full hover:bg-purple-600"
                      title="Modifier"
                    >
                      <ImageIcon size={14} />
                    </button>
                    <button type="button" onClick={() => setDeletePhotoConfirm({ type: 'faceOnModel' })} className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600">
                      <X size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )}
            {formData.existingPhotos.dosOnModel && !formData.deletedPhotos.dosOnModel && (
              <div className="relative group w-32 h-32 mt-2">
                <img src={formData.existingPhotos.dosOnModel} alt="Photo portée dos" className="w-full h-full object-cover rounded border" />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center gap-2">
                  <button 
                    type="button" 
                    onClick={() => {
                      setUploadedPhotoUrl(formData.existingPhotos.dosOnModel!)
                      setPhotoToEdit({ file: new File([], 'existing'), type: 'dos', alreadyProcessed: true } as any)
                    }}
                    className="p-2 bg-purple-500 text-white rounded-full hover:bg-purple-600"
                    title="Modifier"
                  >
                    <ImageIcon size={14} />
                  </button>
                  <button type="button" onClick={() => setDeletePhotoConfirm({ type: 'dosOnModel' })} className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600"><X size={14} /></button>
                </div>
                                <span className="absolute bottom-1 left-1 text-[10px] bg-purple-500 text-white px-1.5 py-0.5 rounded">Portée dos</span>
              </div>
            )}
            {/* Bouton générer portés */}
            <div className="mt-4 pt-4 border-t">
              {(() => {
                const alreadyGenerated = !!(formData.existingPhotos.faceOnModel || formData.existingPhotos.dosOnModel)
                const lockOneShot = limitTryonGeneration && alreadyGenerated
                return (
                  <>
                    <button
                      type="button"
                      onClick={handleGenerateTryon}
                      disabled={generatingTryon || !formData.existingPhotos.face || lockOneShot}
                      className="px-4 py-2 bg-[#22209C] text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition flex items-center gap-2"
                    >
                      {generatingTryon ? (
                        <>
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                          Génération en cours...
                        </>
                      ) : lockOneShot ? (
                        <>✓ Portés générés</>
                      ) : (
                        <>✨ Générer les portés</>
                      )}
                    </button>
                    {lockOneShot && (
                      <p className="text-xs text-gray-500 mt-2">Les portés ne peuvent être générés qu'une seule fois.</p>
                    )}
                  </>
                )
              })()}
            </div>
            {/* Section réordonnancement */}
            <PhotoReorderSection
              photos={photoOrder}
              onReorder={setPhotoOrder}
            />
          </div>

       {/* CHAMPS OPTIONNELS */}
          <div className="bg-gray-50 border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">Optionnel</h3>

            {/* Bouton préremplissage IA */}
            <div className="mb-3">
              <button
                type="button"
                onClick={async () => {
                  const imageUrl = formData.existingPhotos.face
                  if (!imageUrl) {
                    alert('Ajoutez une photo face d\'abord')
                    return
                  }
                  if (!formData.categorie) {
                    alert('Sélectionnez une catégorie d\'abord')
                    return
                  }
                  const result = await analyzeProduct(imageUrl)
                  if (result) {
                    setFormData(prev => ({
                      ...prev,
                      ...(result.couleur && !prev.color ? { color: result.couleur } : {}),
                      ...(result.motif ? { motif: result.motif } : {}),
                      ...(result.modele ? { modele: result.modele } : {}),
                      ...(result.sleeveLength ? { sleeveLength: result.sleeveLength } : {}),
                      ...(result.collarType ? { collarType: result.collarType } : {}),
                      ...(result.garmentLength ? { garmentLength: result.garmentLength } : {}),
                      ...(result.closureType ? { closureType: result.closureType } : {}),
                      ...(result.shoeType ? { shoeType: result.shoeType } : {}),
                      ...(result.descriptions ? { description: `${result.descriptions.fr}\n\n🇬🇧 ${result.descriptions.en}` } : {}),
                    }))
                  } else {
                    alert('Erreur : AI500')
                  }
                }}
                disabled={generatingDesc || !formData.existingPhotos.face || !formData.categorie}
                className="px-4 py-2 bg-[#22209C] text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition flex items-center gap-2"
              >
                {generatingDesc ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-[#22209C]"></div>
                    Analyse en cours...
                  </>
                ) : (
                  <>✨ Préremplir les champs secondaires</>
                )}
              </button>
              {!formData.existingPhotos.face && (
                <p className="text-xs text-gray-400 mt-1">Photo face requise</p>
              )}
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {!requireBrand && (
                <div className="col-span-2 md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">Marque</label>
                  <input
                    type="text"
                    value={formData.marque}
                    onChange={(e) => setFormData({ ...formData, marque: e.target.value })}
                    className="w-full border rounded px-2 py-1.5 text-sm"
                    placeholder="Chanel..."
                  />
                </div>
              )}

              <div className={`col-span-2 ${requireBrand ? 'md:col-span-4' : 'md:col-span-2'}`}>
                <label className="block text-xs text-gray-600 mb-1">Matière</label>
                <div className="relative">
                  <div
                    className="w-full border rounded px-2 py-1.5 text-sm cursor-pointer flex items-center justify-between bg-white min-h-[34px]"
                    onClick={() => setShowMatiereDropdown(!showMatiereDropdown)}
                  >
                    <span className={formData.material ? 'text-gray-900' : 'text-gray-400'}>
                      {formData.material || '— Sélectionner —'}
                    </span>
                    <span className="text-gray-400">{showMatiereDropdown ? '▲' : '▼'}</span>
                  </div>
                  {showMatiereDropdown && (
                    <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {matieresDisponibles.map((m) => {
                        const isSelected = formData.material?.split(', ').includes(m)
                        return (
                          <label
                            key={m}
                            className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                const current = formData.material ? formData.material.split(', ').filter(Boolean) : []
                                const updated = isSelected ? current.filter(x => x !== m) : [...current, m]
                                setFormData({ ...formData, material: updated.join(', ') })
                              }}
                              className="w-4 h-4 rounded border-gray-300 text-[#22209C] focus:ring-[#22209C]"
                            />
                            <span>{m}</span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Modèle (optionnel) — multi-sélection (cases). Modèles de la
                  catégorie + transversaux, ou transversaux seuls si aucun. */}
              <div className="col-span-2">
                <label className="block text-xs text-gray-600 mb-1">Modèle</label>
                <div className="relative">
                  <div
                    className="w-full border rounded px-2 py-1.5 text-sm cursor-pointer flex items-center justify-between bg-white min-h-[34px]"
                    onClick={() => setShowModeleDropdown(!showModeleDropdown)}
                  >
                    <span className={formData.modele ? 'text-gray-900' : 'text-gray-400'}>
                      {formData.modele || '— Sélectionner —'}
                    </span>
                    <span className="text-gray-400">{showModeleDropdown ? '▲' : '▼'}</span>
                  </div>
                  {showModeleDropdown && (
                    <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {(modelesDisponibles.length > 0 ? modelesDisponibles : MODELES_COMMUNS).map((m) => {
                        const isSelected = formData.modele?.split(', ').includes(m)
                        return (
                          <label key={m} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                const current = formData.modele ? formData.modele.split(', ').filter(Boolean) : []
                                const updated = isSelected ? current.filter(x => x !== m) : [...current, m]
                                setFormData({ ...formData, modele: updated.join(', ') })
                              }}
                              className="w-4 h-4 rounded border-gray-300 text-[#22209C] focus:ring-[#22209C]"
                            />
                            <span>{m}</span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Motif (optionnel) — multi-sélection (cases). */}
              <div className="col-span-2">
                <label className="block text-xs text-gray-600 mb-1">Motif</label>
                <div className="relative">
                  <div
                    className="w-full border rounded px-2 py-1.5 text-sm cursor-pointer flex items-center justify-between bg-white min-h-[34px]"
                    onClick={() => setShowMotifDropdown(!showMotifDropdown)}
                  >
                    <span className={formData.motif ? 'text-gray-900' : 'text-gray-400'}>
                      {formData.motif || '— Sélectionner —'}
                    </span>
                    <span className="text-gray-400">{showMotifDropdown ? '▲' : '▼'}</span>
                  </div>
                  {showMotifDropdown && (
                    <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {MOTIF_OPTIONS.map((m) => {
                        const isSelected = formData.motif?.split(', ').includes(m)
                        return (
                          <label key={m} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                const current = formData.motif ? formData.motif.split(', ').filter(Boolean) : []
                                const updated = isSelected ? current.filter(x => x !== m) : [...current, m]
                                setFormData({ ...formData, motif: updated.join(', ') })
                              }}
                              className="w-4 h-4 rounded border-gray-300 text-[#22209C] focus:ring-[#22209C]"
                            />
                            <span>{m}</span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="col-span-2 md:col-span-4">
                <label className="block text-xs text-gray-600 mb-1">Couleur</label>
                <div className="flex flex-wrap gap-1.5 py-2">
                  {displayedColors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        const current = formData.color ? formData.color.split(', ').filter(Boolean) : []
                        const updated = current.includes(c.name) ? current.filter(x => x !== c.name) : [...current, c.name]
                        setFormData({ ...formData, color: updated.join(', ') })
                      }}
                      className={`group relative w-7 h-7 rounded-full border-2 transition-all ${
                        formData.color.split(', ').includes(c.name) 
                          ? 'border-[#22209C] scale-110 ring-2 ring-[#22209C]/30' 
                          : 'border-gray-200 hover:border-gray-400 hover:scale-105'
                      }`}
                      style={{ 
                        background: c.hex.startsWith('linear') ? c.hex : c.hex,
                        boxShadow: c.name === 'Blanc' || c.name === 'Ivoire' || c.name === 'Crème' ? 'inset 0 0 0 1px #ddd' : undefined
                      }}
                    >
                      {formData.color.split(', ').includes(c.name) && (
                        <span className={`absolute inset-0 flex items-center justify-center text-xs font-bold ${
                          ['Noir', 'Bleu marine', 'Marron', 'Anthracite', 'Bordeaux', 'Vert', 'Kaki', 'Violet', 'Prune', 'Aubergine'].includes(c.name) 
                            ? 'text-white' 
                            : 'text-gray-800'
                        }`}>
                          ✓
                        </span>
                      )}
                      <span className="absolute -top-7 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                        {c.name}
                      </span>
                    </button>
                  ))}
                  {!showAllColors && otherColors.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllColors(true)}
                      className="w-7 h-7 rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 hover:border-gray-500 hover:text-gray-600 transition text-xs font-bold"
                    >
                      +
                    </button>
                  )}
                  {showAllColors && (
                    <button
                      type="button"
                      onClick={() => setShowAllColors(false)}
                      className="w-7 h-7 rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 hover:border-gray-500 hover:text-gray-600 transition text-xs font-bold"
                    >
                      −
                    </button>
                  )}
                </div>
                {formData.color && (
                  <p className="text-xs text-[#22209C] mt-1.5 font-medium">{formData.color}</p>
                )}
              </div>

              {/* Champs secondaires détectés par IA */}
              {formData.sleeveLength && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1">Manches</label>
                  <input type="text" value={formData.sleeveLength} onChange={(e) => setFormData({ ...formData, sleeveLength: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm bg-purple-50 border-purple-200" />
                </div>
              )}
              {formData.collarType && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1">Col</label>
                  <input type="text" value={formData.collarType} onChange={(e) => setFormData({ ...formData, collarType: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm bg-purple-50 border-purple-200" />
                </div>
              )}
              {formData.garmentLength && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1">Longueur</label>
                  <input type="text" value={formData.garmentLength} onChange={(e) => setFormData({ ...formData, garmentLength: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm bg-purple-50 border-purple-200" />
                </div>
              )}
              {formData.closureType && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1">Fermeture</label>
                  <input type="text" value={formData.closureType} onChange={(e) => setFormData({ ...formData, closureType: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm bg-purple-50 border-purple-200" />
                </div>
              )}
              {formData.shoeType && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1">Type chaussure</label>
                  <input type="text" value={formData.shoeType} onChange={(e) => setFormData({ ...formData, shoeType: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm bg-purple-50 border-purple-200" />
                </div>
              )}

              {/* Description */}
              <div className="col-span-2 md:col-span-4">
                <label className="block text-xs text-gray-600 mb-1">Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full border rounded px-2 py-1.5 text-sm resize-none"
                  rows={4}
                  placeholder="Rempli automatiquement par l'IA ou saisissez manuellement"
                />
              </div>
            </div>

            <div className="mt-3 pt-3 border-t">
              <label className="block text-xs text-gray-600 mb-2">Made in</label>
              <div className="flex flex-wrap gap-4">
                {[
                  { value: '', label: 'Non spécifié' },
                  { value: 'Made in France', label: '🇫🇷 France' },
                  { value: 'Made in Italy', label: '🇮🇹 Italy' },
                  { value: 'Made in USA', label: '🇺🇸 USA' },
                ].map((opt) => (
                  <label key={opt.value} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="madeIn"
                      value={opt.value}
                      checked={formData.madeIn === opt.value}
                      onChange={(e) => setFormData({ ...formData, madeIn: e.target.value })}
                      className="accent-[#22209C]"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

        {/* BOUTONS */}
          <div className="flex gap-3">
            {onCancel && (
              <button type="button" onClick={onCancel} className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 transition">
                Annuler
              </button>
            )}
            <button
              type="submit"
              disabled={loading || skuValidating || (isAdmin && chineuses.length > 0 && !selectedChineuse)}
              className={`${onCancel ? 'flex-1' : 'w-full'} bg-[#22209C] text-white py-2.5 rounded-lg text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition`}
            >
              {loading || skuValidating ? '⏳ En cours...' : (submitLabel || defaultSubmitLabel)}
            </button>
          </div>
        </form>

        {/* Loader pendant upload photo */}
        {uploadingCount > 0 && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl p-6 flex flex-col items-center gap-3">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#22209C]"></div>
              <p className="text-gray-700 font-medium">Chargement de l'image...</p>
            </div>
          </div>
        )}

        {/* Popup suggestion description */}
        {suggestedDesc && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl">
              <h2 className="text-lg font-bold text-[#22209C] mb-4">✍️ Description suggérée</h2>
              
              <div className="bg-gray-50 rounded-lg p-4 mb-4 space-y-3">
                <div>
                  <p className="text-xs text-gray-500 mb-1">🇫🇷 Français</p>
                  <p className="text-sm text-gray-800">{suggestedDesc.fr}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-1">🇬🇧 English</p>
                  <p className="text-sm text-gray-600 italic">{suggestedDesc.en}</p>
                </div>
              </div>
              
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={handleRejectSuggestion}
                  className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg font-medium hover:bg-gray-50 transition"
                >
                  ✏️ Modifier
                </button>
                <button
                  type="button"
                  onClick={handleAcceptSuggestion}
                  disabled={loading}
                  className="flex-1 bg-[#22209C] text-white py-2.5 rounded-lg font-semibold hover:opacity-90 transition"
                >
                  {loading ? '⏳...' : '✓ Valider et créer'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal confirmation suppression photo */}
        {deletePhotoConfirm && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl">
              <h2 className="text-lg font-bold text-gray-900 mb-2">Supprimer cette photo ?</h2>
              <p className="text-sm text-gray-500 mb-6">Cette action est irréversible.</p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setDeletePhotoConfirm(null)}
                  className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg font-medium hover:bg-gray-50 transition"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteExistingPhoto(deletePhotoConfirm.type, deletePhotoConfirm.index)
                    setDeletePhotoConfirm(null)
                  }}
                  className="flex-1 bg-red-500 text-white py-2.5 rounded-lg font-semibold hover:bg-red-600 transition"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Photo Editor Modal */}
        {photoToEdit && uploadedPhotoUrl && (
          <PhotoEditor
            imageUrl={uploadedPhotoUrl}
            onConfirm={handlePhotoEditorConfirm}
            onCancel={handlePhotoEditorCancel}
            alreadyProcessed={(photoToEdit as any).alreadyProcessed}
            initialMode={(photoToEdit as any).initialMode}
            categorie={formData.categorie}
          />
        )}
      </div>
    )
  }
  export type { ProductFormData, Cat, Chineuse, ExistingPhotos, ExcelImportData, PhotoItem }