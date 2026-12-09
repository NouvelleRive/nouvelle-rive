  // components/PhotoEditor.tsx
  'use client'

  import { useState, useRef, useCallback } from 'react'
  import { X, RotateCcw, RotateCw, Check, Eraser } from 'lucide-react'

  interface PhotoEditorProps {
    imageUrl: string
    onConfirm: (processedUrl: string) => void
    onCancel: () => void
    alreadyProcessed?: boolean
    initialMode?: 'view' | 'crop'
    categorie?: string
  }

  export default function PhotoEditor({ imageUrl, onConfirm, onCancel, alreadyProcessed = false, initialMode, categorie }: PhotoEditorProps) {
    const [processing, setProcessing] = useState(false)
    const [processedUrl, setProcessedUrl] = useState<string | null>(alreadyProcessed ? imageUrl : null)
    const [rawUrl, setRawUrl] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [rotation, setRotation] = useState(0)
    const [fineRotation, setFineRotation] = useState(0)
    const [mode, setMode] = useState<'view' | 'erase' | 'restore' | 'crop'>(initialMode || 'view')
    const [brushSize, setBrushSize] = useState(30)
    const [offset, setOffset] = useState({ x: 0, y: 0 })
    const [zoom, setZoom] = useState(1)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const [isDrawing, setIsDrawing] = useState(false)
    const [canvasReady, setCanvasReady] = useState(false)
    const [canvasHistory, setCanvasHistory] = useState<ImageData[]>([])
    const originalImageRef = useRef<HTMLImageElement | null>(null)
    const sourceImageRef = useRef<HTMLImageElement | null>(null)
    // Crop mode (non-détouré) : pan/zoom dans un viewport carré
    const cropContainerRef = useRef<HTMLDivElement>(null)
    const cropImgRef = useRef<HTMLImageElement>(null)
    const cropDragStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 })
    const [cropDragging, setCropDragging] = useState(false)
    // Choix recadrage / miroir quand on conserve une photo non carrée
    const [choix, setChoix] = useState<{ crop: HTMLCanvasElement; miroir: HTMLCanvasElement; cropUrl: string; miroirUrl: string } | null>(null)
    // Ref sur le container d'aperçu (vue post-détourage) pour reproduire
    // exactement le transform CSS lors de la validation.
    const previewContainerRef = useRef<HTMLDivElement>(null)

    if (!imageUrl) {
      return (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 text-center">
            <p className="text-red-500 mb-4">Erreur : Aucune image fournie</p>
            <button onClick={onCancel} className="bg-gray-200 px-4 py-2 rounded">Fermer</button>
          </div>
        </div>
      )
    }

    const getRotatedUrl = (url: string, deg: number) => {
    if (!url) return url || ''
    if (deg === 0) return url
    const urlParts = url.split('/upload/')
    if (urlParts.length !== 2) return url
    return `${urlParts[0]}/upload/a_${deg}/${urlParts[1]}`
  }

    const totalRotation = rotation + fineRotation
    const currentDisplayUrl = processedUrl || imageUrl
    
    // Rotation appliquée seulement après détourage (sur PNG fond blanc)
    const displayRotation = processedUrl ? totalRotation : 0
    const initCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const urlToLoad = processedUrl || imageUrl
    
    if (!canvas || !urlToLoad) {
        console.error('Canvas ou URL manquant', { canvas: !!canvas, urlToLoad })
        return
      }

      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0)
          setCanvasReady(true)
          // Sauvegarder l'état initial
        const initialState = ctx.getImageData(0, 0, canvas.width, canvas.height)
        setCanvasHistory(() => [initialState])
        // Garder l'image originale pour la restauration
        originalImageRef.current = img
        }
      }
      img.onerror = (err) => {
        console.error('Erreur chargement image canvas:', err)
        setError('Impossible de charger l\'image pour la gomme')
      }
      img.src = urlToLoad
    }, [processedUrl, imageUrl])

    const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
      if (mode !== 'erase' && mode !== 'restore') return
      setIsDrawing(true)
      draw(e)
    }

    const stopDrawing = () => {
    if (isDrawing) {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (canvas && ctx) {
        const newState = ctx.getImageData(0, 0, canvas.width, canvas.height)
        setCanvasHistory(prev => {
          if (prev.length > 20) return [...prev.slice(-19), newState]
          return [...prev, newState]
        })
      }
    }
    setIsDrawing(false)
  }

  const handleUndo = () => {
    if (canvasHistory.length <= 1) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    
    const newHistory = canvasHistory.slice(0, -1)
    const previousState = newHistory[newHistory.length - 1]
    ctx.putImageData(previousState, 0, 0)
    setCanvasHistory(newHistory)
  }

    const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
      if (!isDrawing || (mode !== 'erase' && mode !== 'restore')) return
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const rect = canvas.getBoundingClientRect()
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height

      let clientX, clientY
      if ('touches' in e && e.touches.length > 0) {
        clientX = e.touches[0].clientX
        clientY = e.touches[0].clientY
      } else if ('clientX' in e) {
        clientX = e.clientX
        clientY = e.clientY
      } else {
        return
      }

      const x = (clientX - rect.left) * scaleX
      const y = (clientY - rect.top) * scaleY
      const scaledBrushSize = brushSize * Math.max(scaleX, scaleY)

      if (mode === 'erase') {
        ctx.fillStyle = 'white'
        ctx.beginPath()
        ctx.arc(x, y, scaledBrushSize, 0, Math.PI * 2)
        ctx.fill()
      } else if (mode === 'restore' && sourceImageRef.current) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(x, y, scaledBrushSize, 0, Math.PI * 2)
        ctx.clip()
        ctx.drawImage(sourceImageRef.current, 0, 0, canvas.width, canvas.height)
        ctx.restore()
      }
    }

    // Vercel renvoie un 413 "Request Entity Too Large" en TEXTE brut (pas de
    // JSON) quand le corps dépasse ~4,5 Mo : res.json() plantait alors avec
    // "Unexpected token 'R'". On lit d'abord le texte et on donne un message clair.
    const parseDetourage = async (res: Response) => {
      const text = await res.text()
      try {
        return JSON.parse(text)
      } catch {
        if (res.status === 413 || /request entity too large/i.test(text)) {
          throw new Error('Image trop lourde pour l’envoi — réessaie, elle sera compressée.')
        }
        throw new Error(`Erreur serveur (${res.status})`)
      }
    }

    const handleAutoRemove = async () => {
      setProcessing(true)
      setError(null)

      try {
        const res = await fetch('/api/detourage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageUrl, rotation: rotation + fineRotation, categorie }),
        })

        const data = await res.json()

        if (data.success && data.maskUrl) {
          setProcessedUrl(data.maskUrl)
          setRawUrl(data.rawUrl || data.maskUrl)
          if (data.sourceUrl) {
            const srcImg = new Image()
            srcImg.crossOrigin = 'anonymous'
            srcImg.src = data.sourceUrl
            await new Promise(resolve => { srcImg.onload = resolve })
            sourceImageRef.current = srcImg
          }
        } else {
          setError(data.error || 'Erreur lors du détourage')
        }
      } catch (err: any) {
        setError(err?.message || 'Erreur réseau lors du détourage')
      } finally {
        setProcessing(false)
      }
    }

    const handleRotate = (direction: 'left' | 'right') => {
      setRotation(prev => {
        const newRot = direction === 'right' ? prev + 90 : prev - 90
        return ((newRot % 360) + 360) % 360
      })
    }

    // Upload d'une image déjà carrée (canvas 1200) en « non détourée »
    const uploadCarre = async (canvas: HTMLCanvasElement) => {
      const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.95))
      const uint8 = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i = 0; i < uint8.length; i += 8192) binary += String.fromCharCode(...uint8.slice(i, i + 8192))
      const res = await fetch('/api/detourage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64: btoa(binary), uploadOnly: true, skipDetourage: true }),
      })
      const data = await parseDetourage(res)
      if (!data.success || !data.maskUrl) throw new Error(data.error || 'erreur upload')
      onConfirm(data.maskUrl)
    }

    // « Conserver » (sans détourage) : photo carrée → gardée telle quelle.
    // Photo pas carrée → la chineuse choisit entre recadrage carré et fond miroir.
    const handleConserver = async () => {
      setOffset({ x: 0, y: 0 })
      setZoom(1)
      setError(null)
      setProcessing(true)
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.src = imageUrl
        await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('image load')) })
        const W = img.naturalWidth, H = img.naturalHeight, N = 1200
        const mk = () => { const c = document.createElement('canvas'); c.width = N; c.height = N; const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N); return [c, ctx] as const }

        if (W === H) {
          const [c, ctx] = mk()
          ctx.drawImage(img, 0, 0, N, N)
          await uploadCarre(c)
          return
        }
        // Recadrage carré centré (cover)
        const [crop, cctx] = mk()
        const s = Math.max(N / W, N / H)
        cctx.drawImage(img, (N - W * s) / 2, (N - H * s) / 2, W * s, H * s)
        // Fond miroir : photo entière au centre, bords prolongés en miroir
        const [miroir, mctx] = mk()
        const k = Math.min(N / W, N / H), w = W * k, h = H * k, x0 = (N - w) / 2, y0 = (N - h) / 2
        mctx.drawImage(img, x0, y0, w, h)
        if (w < N) {
          mctx.save(); mctx.translate(x0, 0); mctx.scale(-1, 1); mctx.drawImage(img, 0, y0, w, h); mctx.restore()
          mctx.save(); mctx.translate(x0 + 2 * w, 0); mctx.scale(-1, 1); mctx.drawImage(img, 0, y0, w, h); mctx.restore()
        } else {
          mctx.save(); mctx.translate(0, y0); mctx.scale(1, -1); mctx.drawImage(img, x0, 0, w, h); mctx.restore()
          mctx.save(); mctx.translate(0, y0 + 2 * h); mctx.scale(1, -1); mctx.drawImage(img, x0, 0, w, h); mctx.restore()
        }
        setChoix({ crop, miroir, cropUrl: crop.toDataURL('image/jpeg', 0.8), miroirUrl: miroir.toDataURL('image/jpeg', 0.8) })
      } catch (err: any) {
        setError(err?.message || 'Erreur')
      } finally {
        setProcessing(false)
      }
    }
    const handleChoix = async (which: 'crop' | 'miroir') => {
      if (!choix) return
      setProcessing(true)
      try { await uploadCarre(choix[which]) } catch (err: any) { setError(err?.message || 'Erreur upload') } finally { setProcessing(false) }
    }

    const cropPointerDown = (e: React.MouseEvent | React.TouchEvent) => {
      const p = 'touches' in e ? e.touches[0] : (e as React.MouseEvent)
      cropDragStart.current = { x: p.clientX, y: p.clientY, offsetX: offset.x, offsetY: offset.y }
      setCropDragging(true)
    }
    const cropPointerMove = (e: React.MouseEvent | React.TouchEvent) => {
      if (!cropDragging) return
      const p = 'touches' in e ? e.touches[0] : (e as React.MouseEvent)
      setOffset({
        x: cropDragStart.current.offsetX + (p.clientX - cropDragStart.current.x),
        y: cropDragStart.current.offsetY + (p.clientY - cropDragStart.current.y),
      })
    }
    const cropPointerUp = () => setCropDragging(false)

    const handleConfirmCrop = async () => {
      const img = cropImgRef.current
      const container = cropContainerRef.current
      if (!img || !container) return

      setProcessing(true)
      try {
        // Attendre que l'image soit décodée
        if (!img.complete || !img.naturalWidth) {
          await new Promise<void>((resolve, reject) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => reject(new Error('image load')), { once: true })
          })
        }

        const containerSize = container.offsetWidth
        const iW = img.naturalWidth
        const iH = img.naturalHeight
        // object-cover : on scale pour couvrir le carré, puis on applique zoom utilisateur
        const cover = Math.max(containerSize / iW, containerSize / iH)
        const totalScale = cover * zoom
        const drawW_display = iW * totalScale
        const drawH_display = iH * totalScale
        // Position centrée + offset (en px container)
        const drawX_display = (containerSize - drawW_display) / 2 + offset.x
        const drawY_display = (containerSize - drawH_display) / 2 + offset.y

        // Mapping container 1:1 → canvas 1200:1200
        const k = 1200 / containerSize
        const canvas = document.createElement('canvas')
        canvas.width = 1200
        canvas.height = 1200
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, 1200, 1200)
        ctx.drawImage(
          img,
          drawX_display * k,
          drawY_display * k,
          drawW_display * k,
          drawH_display * k,
        )

        // JPEG (fond blanc opaque garanti) au lieu de PNG : ~5× plus léger, ça
        // reste sous la limite 4,5 Mo de Vercel (fin du 413 "Request Entity Too
        // Large"). Le serveur re-encode en PNG via sharp de toute façon.
        const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.95))
        const arrayBuffer = await blob.arrayBuffer()
        const uint8 = new Uint8Array(arrayBuffer)
        let binary = ''
        const chunk = 8192
        for (let i = 0; i < uint8.length; i += chunk) {
          binary += String.fromCharCode(...uint8.slice(i, i + chunk))
        }
        const base64 = btoa(binary)

        const res = await fetch('/api/detourage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64, uploadOnly: true, skipDetourage: true }),
        })
        const data = await parseDetourage(res)
        if (data.success && data.maskUrl) {
          onConfirm(data.maskUrl)
        } else {
          throw new Error(data.error || 'erreur upload')
        }
      } catch (err) {
        console.error('Erreur crop confirm:', err)
        setError((err as any)?.message || 'Erreur lors du recadrage')
      } finally {
        setProcessing(false)
      }
    }

    const handleEnterEraseMode = () => {
      setMode('erase')
      setCanvasReady(false)
      setTimeout(initCanvas, 200)
    }

    const handleSaveErased = async () => {
      const canvas = canvasRef.current
      if (!canvas) return

      setProcessing(true)
      try {
        const blob = await new Promise<Blob>((resolve) => {
          canvas.toBlob((b) => resolve(b!), 'image/png')
        })

        // Convertir en base64
        const arrayBuffer = await blob.arrayBuffer()
        const uint8Array = new Uint8Array(arrayBuffer)
        let binary = ''
        const chunkSize = 8192
        for (let i = 0; i < uint8Array.length; i += chunkSize) {
          binary += String.fromCharCode(...uint8Array.slice(i, i + chunkSize))
        }
        const base64 = btoa(binary)

        // Upload vers Bunny
        const timestamp = Date.now()
        const random = Math.random().toString(36).substring(2, 8)
        const path = `produits/edited_${timestamp}_${random}.png`

        const res = await fetch('/api/detourage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64, mode: 'erased' })
        })

        const data = await res.json()
        
        if (!data.success) {
          throw new Error(data.error || 'Erreur upload')
        }

        setProcessedUrl(data.maskUrl)
        setRawUrl(data.maskUrl)
        setMode('view')
        setCanvasReady(false)
      } catch (err: any) {
        setError(err?.message || 'Erreur lors de la sauvegarde de la gomme')
      } finally {
        setProcessing(false)
      }
    }

    const handleConfirm = async () => {
      if (!processedUrl) return

      const totalRot = rotation + fineRotation
      const hasOffset = offset.x !== 0 || offset.y !== 0
      const hasZoom = zoom !== 1

      // Si aucune transformation ET image déjà carrée, on garde l'URL telle quelle.
      // (Une photo brute non carrée passe par le canvas ci-dessous → carré blanc.)
      if (totalRot === 0 && !hasOffset && !hasZoom) {
        const carree = await new Promise<boolean>((resolve) => {
          const probe = new Image()
          probe.crossOrigin = 'anonymous'
          probe.onload = () => resolve(probe.naturalWidth === probe.naturalHeight)
          probe.onerror = () => resolve(true)
          probe.src = processedUrl
        })
        if (carree) {
          onConfirm(processedUrl)
          return
        }
      }

      const container = previewContainerRef.current
      if (!container) {
        setError('Aperçu introuvable, rouvre l’éditeur')
        return
      }

      setProcessing(true)
      try {
        // Rendu côté client sur canvas 1200x1200 qui reproduit EXACTEMENT le
        // transform CSS de l'aperçu : scale(zoom) rotate(deg) translate(px,px)
        // avec origin center. Évite le pipeline serveur boguée (offset px CSS
        // appliqué comme px image, zoom crop centre en ignorant l'offset…).
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.src = processedUrl
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('image load'))
        })

        const containerSize = container.offsetWidth
        const canvasSize = 1200
        const cssToCanvas = canvasSize / containerSize

        const iW = img.naturalWidth
        const iH = img.naturalHeight
        // object-contain dans un carré → taille affichée = fit inside
        const containRatio = Math.min(containerSize / iW, containerSize / iH)
        const dispW = iW * containRatio * cssToCanvas
        const dispH = iH * containRatio * cssToCanvas

        const canvas = document.createElement('canvas')
        canvas.width = canvasSize
        canvas.height = canvasSize
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvasSize, canvasSize)

        // scale(z) rotate(d) translate(x,y) autour du centre
        ctx.translate(canvasSize / 2, canvasSize / 2)
        ctx.scale(zoom, zoom)
        ctx.rotate((totalRot * Math.PI) / 180)
        ctx.translate(offset.x * cssToCanvas, offset.y * cssToCanvas)
        ctx.drawImage(img, -dispW / 2, -dispH / 2, dispW, dispH)

        // JPEG (fond blanc opaque garanti) au lieu de PNG : ~5× plus léger, ça
        // reste sous la limite 4,5 Mo de Vercel (fin du 413 "Request Entity Too
        // Large"). Le serveur re-encode en PNG via sharp de toute façon.
        const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.95))
        const arrayBuffer = await blob.arrayBuffer()
        const uint8 = new Uint8Array(arrayBuffer)
        let binary = ''
        const chunk = 8192
        for (let i = 0; i < uint8.length; i += chunk) {
          binary += String.fromCharCode(...uint8.slice(i, i + chunk))
        }
        const base64 = btoa(binary)

        const res = await fetch('/api/detourage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64, uploadOnly: true, skipDetourage: true }),
        })
        const data = await parseDetourage(res)

        if (data.success && data.maskUrl) {
          onConfirm(data.maskUrl)
        } else {
          setError(data.error || 'Échec de l’upload de l’image transformée')
        }
      } catch (err: any) {
        console.error('Erreur handleConfirm transform:', err)
        setError(err?.message || 'Erreur lors de la transformation')
      } finally {
        setProcessing(false)
      }
    }

    return (
  <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
    <div className="bg-white rounded-2xl w-[95vw] max-w-5xl shadow-2xl h-[95vh] md:h-[85vh] flex flex-col md:flex-row relative overflow-hidden">
      <button onClick={onCancel} className="absolute top-3 right-3 p-2 hover:bg-gray-100 rounded-full z-10">
        <X size={20} />
      </button>

      <div className="flex-1 flex flex-col md:flex-row min-h-0 p-2 md:p-3 gap-2 md:gap-4 overflow-hidden">
        {/* Image à gauche - maximum de place */}
        <div ref={previewContainerRef} className="h-[45vh] md:h-full md:aspect-square relative bg-gray-50 rounded-xl overflow-hidden flex items-center justify-center flex-shrink-0">
          {(mode === 'erase' || mode === 'restore') ? (
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-full cursor-crosshair touch-none"
              onMouseDown={startDrawing}
              onMouseUp={stopDrawing}
              onMouseMove={draw}
              onMouseLeave={stopDrawing}
              onTouchStart={(e) => { e.preventDefault(); startDrawing(e) }}
              onTouchEnd={(e) => { e.preventDefault(); stopDrawing() }}
              onTouchMove={(e) => { e.preventDefault(); draw(e) }}
            />
          ) : mode === 'crop' ? (
            <div
              ref={cropContainerRef}
              className="relative w-full h-full overflow-hidden bg-white select-none touch-none"
              style={{ aspectRatio: '1 / 1', cursor: cropDragging ? 'grabbing' : 'grab' }}
              onMouseDown={cropPointerDown}
              onMouseMove={cropPointerMove}
              onMouseUp={cropPointerUp}
              onMouseLeave={cropPointerUp}
              onTouchStart={cropPointerDown}
              onTouchMove={cropPointerMove}
              onTouchEnd={cropPointerUp}
            >
              <img
                ref={cropImgRef}
                src={imageUrl}
                alt="Aperçu cadrage"
                crossOrigin="anonymous"
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`, transformOrigin: 'center center' }}
              />
              <div className="absolute inset-0 pointer-events-none ring-1 ring-black/40" />
            </div>
          ) : (
            <img
              src={currentDisplayUrl}
              alt="Aperçu"
              className="w-full h-full object-contain transition-transform"
              style={{ transform: `scale(${zoom}) rotate(${displayRotation}deg) translate(${offset.x}px, ${offset.y}px)` }}
            />
          )}
          {mode === 'erase' && !canvasReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/80">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          )}
        </div>

        {/* Boutons à droite - compact */}
        <div className="flex-1 flex flex-col gap-2 p-2 md:p-4 overflow-y-auto min-h-0">
          {processing && <p className="text-sm text-gray-500 text-center py-2">Traitement...</p>}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 p-2 rounded-lg text-xs">
              {error}
            </div>
          )}

          {(mode === 'erase' || mode === 'restore') && (
            <>
              <button
                onClick={() => setMode('erase')}
                className={`py-2 rounded-lg text-sm font-medium ${mode === 'erase' ? 'bg-red-100 text-red-700 border-2 border-red-400' : 'border text-gray-600'}`}
              >
                Gomme
              </button>
              <button
                onClick={() => setMode('restore')}
                className={`py-2 rounded-lg text-sm font-medium ${mode === 'restore' ? 'bg-green-100 text-green-700 border-2 border-green-400' : 'border text-gray-600'}`}
              >
                Restaurer
              </button>
              <div className="mt-2">
                <label className="text-xs text-gray-600 block mb-1">Pinceau: {brushSize}px</label>
                <input
                  type="range"
                  min="3"
                  max="100"
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <button
                onClick={handleUndo}
                disabled={canvasHistory.length <= 1}
                className="py-2 border rounded-lg text-sm disabled:opacity-40"
              >
                ↩ Annuler
              </button>
              <button
                onClick={handleSaveErased}
                className="py-2 bg-green-600 text-white rounded-lg text-sm"
              >
                Appliquer
              </button>
            </>
          )}

          {mode === 'view' && !processedUrl && choix && (
            <>
              <p className="text-xs text-gray-500 leading-snug">
                La photo n'est pas carrée : choisis la version à garder.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['crop', 'miroir'] as const).map(w => (
                  <button
                    key={w}
                    onClick={() => handleChoix(w)}
                    disabled={processing}
                    className="flex flex-col gap-1 border border-gray-300 rounded-lg p-1 hover:border-[#22209C] disabled:opacity-50"
                  >
                    <img src={w === 'crop' ? choix.cropUrl : choix.miroirUrl} alt={w} className="w-full aspect-square object-cover rounded" />
                    <span className="text-xs font-semibold text-gray-700">{w === 'crop' ? 'Recadrée' : 'Fond miroir'}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => { setChoix(null); setMode('crop') }}
                className="py-2 border border-gray-300 text-gray-700 rounded-lg text-sm"
              >
                Ajuster le cadrage à la main
              </button>
              <button
                onClick={() => setChoix(null)}
                className="py-2 text-gray-500 text-sm"
              >
                Retour
              </button>
            </>
          )}

          {mode === 'view' && !processedUrl && !processing && !choix && (
            <>
              <button
                onClick={handleAutoRemove}
                className="py-2 bg-[#22209C] text-white rounded-lg text-sm font-semibold"
              >
                Détourer
              </button>
              <button
                onClick={handleConserver}
                className="py-2 border border-gray-300 text-gray-700 rounded-lg text-sm"
              >
                Conserver
              </button>
            </>
          )}

          {mode === 'crop' && (
            <>
              <p className="text-xs text-gray-500 leading-snug">
                Déplace la photo avec le doigt pour choisir ce qui rentre dans le carré, puis valide.
              </p>
              <div className="bg-gray-50 rounded-lg p-2">
                <div className="flex justify-between items-center mb-1">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase">Zoom</h3>
                  {zoom !== 1 && (
                    <button onClick={() => setZoom(1)} className="text-xs text-red-500">Reset</button>
                  )}
                </div>
                <div className="flex items-center justify-center gap-1">
                  <button onClick={() => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(2)))} className="w-8 h-8 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600">−</button>
                  <span className="text-xs text-gray-600 w-10 text-center">{Math.round(zoom * 100)}%</span>
                  <button onClick={() => setZoom(z => Math.min(3, +(z + 0.1).toFixed(2)))} className="w-8 h-8 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600">+</button>
                </div>
              </div>
              <div className="bg-gray-50 rounded-lg p-2">
                <div className="flex justify-between items-center mb-1">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase">Position</h3>
                  {(offset.x !== 0 || offset.y !== 0) && (
                    <button onClick={() => setOffset({ x: 0, y: 0 })} className="text-xs text-red-500">Reset</button>
                  )}
                </div>
                <div className="flex justify-center">
                  <div className="inline-grid grid-cols-3 gap-0.5">
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, y: prev.y - 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▲</button>
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, x: prev.x - 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">◀</button>
                    <button onClick={() => setOffset({ x: 0, y: 0 })} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-400 text-xs">●</button>
                    <button onClick={() => setOffset(prev => ({ ...prev, x: prev.x + 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▶</button>
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, y: prev.y + 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▼</button>
                    <div></div>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => { setOffset({ x: 0, y: 0 }); setZoom(1); setMode('view') }}
                  className="flex-1 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm"
                >
                  Retour
                </button>
                <button
                  onClick={handleConfirmCrop}
                  disabled={processing}
                  className="flex-1 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  <Check size={14} className="inline mr-1" /> Valider
                </button>
              </div>
            </>
          )}

          {mode === 'view' && processing && (
            <div className="text-center text-gray-500 text-sm py-4">
              Veuillez patienter...
            </div>
          )}

          {mode === 'view' && processedUrl && !processing && (
            <>
              {/* Grille 2x2 sur mobile */}
              <div className="grid grid-cols-2 gap-2">
              {/* Section Détourage */}
              <div className="bg-gray-50 rounded-lg p-2">
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-1">Détourage</h3>
                <div className="flex flex-col gap-1">
                  <button
                    onClick={handleEnterEraseMode}
                    className="py-1.5 bg-white border border-gray-200 text-gray-700 rounded text-xs hover:bg-gray-50"
                  >
                    <Eraser size={12} className="inline mr-1" /> Gomme
                  </button>
                  <button
                    onClick={() => { setMode('restore'); setCanvasReady(false); setTimeout(initCanvas, 200) }}
                    className="py-1.5 bg-white border border-gray-200 text-gray-700 rounded text-xs hover:bg-gray-50"
                  >
                    Restaurer
                  </button>
                </div>
              </div>

              {/* Section Inclinaison */}
              <div className="bg-gray-50 rounded-lg p-2">
                <div className="flex justify-between items-center mb-1">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase">Rotation</h3>
                  {(rotation !== 0 || fineRotation !== 0) && (
                    <button onClick={() => { setRotation(0); setFineRotation(0) }} className="text-xs text-red-500">Reset</button>
                  )}
                </div>
                <div className="flex gap-1 mb-1">
                  <button onClick={() => handleRotate('left')} className="flex-1 py-1 bg-white border rounded hover:bg-gray-50"><RotateCcw size={14} className="mx-auto" /></button>
                  <button onClick={() => handleRotate('right')} className="flex-1 py-1 bg-white border rounded hover:bg-gray-50"><RotateCw size={14} className="mx-auto" /></button>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-500 w-6">{fineRotation}°</span>
                  <input type="range" min="-15" max="15" value={fineRotation} onChange={(e) => setFineRotation(Number(e.target.value))} className="flex-1" />
                </div>
              </div>

              {/* Section Position */}
              <div className="bg-gray-50 rounded-lg p-2">
                <div className="flex justify-between items-center mb-1">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase">Position</h3>
                  {(offset.x !== 0 || offset.y !== 0) && (
                    <button onClick={() => setOffset({ x: 0, y: 0 })} className="text-xs text-red-500">Reset</button>
                  )}
                </div>
                <div className="flex justify-center">
                  <div className="inline-grid grid-cols-3 gap-0.5">
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, y: prev.y - 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▲</button>
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, x: prev.x - 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">◀</button>
                    <button onClick={() => setOffset({ x: 0, y: 0 })} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-400 text-xs">●</button>
                    <button onClick={() => setOffset(prev => ({ ...prev, x: prev.x + 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▶</button>
                    <div></div>
                    <button onClick={() => setOffset(prev => ({ ...prev, y: prev.y + 20 }))} className="w-7 h-7 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600 text-xs">▼</button>
                    <div></div>
                  </div>
                </div>
              </div>

              {/* Section Zoom */}
              <div className="bg-gray-50 rounded-lg p-2">
                <div className="flex justify-between items-center mb-1">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase">Zoom</h3>
                  {zoom !== 1 && (
                    <button onClick={() => setZoom(1)} className="text-xs text-red-500">Reset</button>
                  )}
                </div>
                <div className="flex items-center justify-center gap-1">
                  <button onClick={() => setZoom(z => Math.max(0.5, z - 0.1))} className="w-8 h-8 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600">−</button>
                  <span className="text-xs text-gray-600 w-10 text-center">{Math.round(zoom * 100)}%</span>
                  <button onClick={() => setZoom(z => Math.min(3, z + 0.1))} className="w-8 h-8 bg-white border rounded hover:bg-gray-100 flex items-center justify-center text-gray-600">+</button>
                </div>
              </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 mt-2">
                <button
                  onClick={handleAutoRemove}
                  className="flex-1 py-2 bg-[#22209C] text-white rounded-lg text-sm font-semibold"
                >
                  Détourer
                </button>
                <button
                  onClick={handleConfirm}
                  className="flex-1 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold"
                >
                  <Check size={14} className="inline mr-1" /> Valider
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  </div>
)
}