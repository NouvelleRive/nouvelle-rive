// src/app/api/checkout/route.ts
import { NextResponse } from 'next/server'
import { Client, Environment } from 'square'
import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getFraisLivraison } from '@/lib/shipping'
import { lireCodePromo } from '@/lib/codesPromo'
import { CLUB_CODE, CLUB_REMISE_PCT, verifierClubNR } from '@/lib/clubNR'
import { validerBon, BON_REMISE_PCT } from '@/lib/promoCodes'
import { idPanierEmail } from '@/lib/panierAttente'
import { OPERATION_EN_COURS, remiseEffective, prixClient } from '@/lib/remiseOperation'

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  })
}

const adminDb = getFirestore()

const client = new Client({
  accessToken: process.env.SQUARE_ACCESS_TOKEN!,
  environment: process.env.SQUARE_ENV === 'production'
    ? Environment.Production
    : Environment.Sandbox
})

type ItemPanier = {
  id: string
  nom: string
  prix: number
  imageUrl?: string | null
}

const cleanProductName = (nom: string) => nom.replace(/^[A-Z]+\d*\s*[-–]\s*/i, '')

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      items,
      clientInfo,
      adresse,
      modeLivraison,
      paysCode,
      attribution,
      fbp,
      fbc,
      consent,
      promoCode
    }: {
      items: ItemPanier[]
      clientInfo: { prenom: string; nom: string; email: string; telephone?: string }
      adresse: any
      modeLivraison: 'retrait' | 'livraison'
      paysCode?: string
      promoCode?: string | null
      attribution?: {
        utm_source?: string
        utm_medium?: string
        utm_campaign?: string
        utm_content?: string
        utm_term?: string
        fbclid?: string
      }
      fbp?: string
      fbc?: string
      consent?: 'granted' | 'denied' | null
    } = body

    const codePays = (paysCode || adresse?.paysCode || 'FR').toUpperCase()

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, error: 'Panier vide' }, { status: 400 })
    }

    console.log('🔵 Création paiement Square (panier multi-articles)')
    console.log('Client:', clientInfo.email)
    console.log('Articles:', items.length)
    console.log('Mode:', modeLivraison)

    // Recharger les prix côté serveur pour éviter qu'un client trafique le prix
    const prixServeur: { id: string; nom: string; prix: number; sku: string; bw: number }[] = []
    for (const it of items) {
      const snap = await adminDb.collection('produits').doc(it.id).get()
      if (!snap.exists) {
        return NextResponse.json({ success: false, error: `Produit ${it.id} introuvable` }, { status: 400 })
      }
      const d = snap.data() as any
      if (d.vendu === true) {
        return NextResponse.json({ success: false, error: `Produit ${it.nom || it.id} déjà vendu`, soldOutId: it.id }, { status: 409 })
      }
      prixServeur.push({ id: it.id, nom: d.nom || it.nom, prix: Number(d.prix) || 0, sku: String(d.sku || '').toUpperCase(), bw: remiseEffective(OPERATION_EN_COURS, Number(d.remiseBlackWeek) || 0) })
    }

    const sousTotal = prixServeur.reduce((s, p) => s + p.prix, 0)

    // Black Week (lib/remiseOperation) : remise par pièce, uniquement pendant la période.
    const remiseBW = prixServeur.reduce((s, p) => s + (p.bw ? p.prix - prixClient(p.prix, p.bw) : 0), 0)

    let fraisLivraison = 0
    if (modeLivraison === 'livraison') {
      fraisLivraison = getFraisLivraison(codePays, sousTotal - remiseBW)
    }

    // Code promo ciblé (lib/codesPromo) : remise sur les seules pièces listées,
    // jamais sur la livraison. Financée par NR : la vente chineuse reste au prix plein.
    // CLUBNR (lib/clubNR) : -10 % sur tout le panier, 1er achat d'une inscrite newsletter.
    const estClub = String(promoCode || '').trim().toUpperCase() === CLUB_CODE
    let promo = null as Awaited<ReturnType<typeof lireCodePromo>>
    let estBon = false
    if (estClub) {
      const v = await verifierClubNR(clientInfo.email)
      if (!v.ok) {
        return NextResponse.json({ success: false, error: 'Code promo invalide', promoInvalid: true, clubRaison: v.raison }, { status: 400 })
      }
      promo = { code: CLUB_CODE, remisePct: CLUB_REMISE_PCT, skus: prixServeur.map(p => p.sku) }
    } else {
      promo = promoCode ? await lireCodePromo(String(promoCode)) : null
      // Bon fidélité MERCI (« PRÉNOM10 », nominatif) : -10 % sur tout le panier, valable avec l'email de la cliente
      if (!promo && promoCode) {
        const bon = await validerBon(String(promoCode), clientInfo.email)
        if (bon.valid) {
          promo = { code: String(bon.code), remisePct: bon.remisePct || BON_REMISE_PCT, skus: prixServeur.map(p => p.sku) }
          estBon = true
        }
      }
    }
    if (promoCode && String(promoCode).trim() && !promo) {
      return NextResponse.json({ success: false, error: 'Code promo invalide', promoInvalid: true }, { status: 400 })
    }
    // Pas de cumul : une pièce en Black Week n'est pas éligible au code promo.
    const eligible = (p: { sku: string; bw: number }) => !!promo && !p.bw && promo.skus.includes(p.sku)
    const remise = promo
      ? prixServeur.filter(eligible).reduce((s, p) => s + Math.round(p.prix * promo.remisePct) / 100, 0)
      : 0
    const DISCOUNT_UID = 'code-promo'
    const listeDiscounts: { uid: string; name: string; percentage: string; scope: 'LINE_ITEM' }[] = []
    if (promo && remise > 0) listeDiscounts.push({ uid: DISCOUNT_UID, name: `${promo.code} -${promo.remisePct}%`, percentage: String(promo.remisePct), scope: 'LINE_ITEM' })
    for (const pct of Array.from(new Set(prixServeur.filter(p => p.bw).map(p => p.bw)))) {
      listeDiscounts.push({ uid: `bw-${pct}`, name: `${OPERATION_EN_COURS.label} -${pct} %`, percentage: String(pct), scope: 'LINE_ITEM' })
    }
    const discounts = listeDiscounts.length ? listeDiscounts : undefined

    const totalFinal = sousTotal - remise - remiseBW + fraisLivraison
    console.log('💰 Sous-total:', sousTotal.toFixed(2), '€ — Remise:', remise.toFixed(2), '€ — Livraison:', fraisLivraison, '€ — Total:', totalFinal.toFixed(2), '€')

    const idempotencyKey = `cart-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`

    const productIds = prixServeur.map(p => p.id).join(',')

    // Identifiant partagé navigateur ↔ webhook (event_id Meta Purchase)
    const nrRef = crypto.randomUUID()

    const metadata: any = {
      nrRef,
      productIds,
      clientEmail: clientInfo.email,
      clientNom: `${clientInfo.prenom} ${clientInfo.nom}`,
      modeLivraison,
      nombreArticles: prixServeur.length.toString(),
      sousTotal: sousTotal.toString(),
      fraisLivraison: fraisLivraison.toString(),
    }
    if (promo && remise > 0) {
      metadata.promoCode = promo.code
      metadata.remise = remise.toFixed(2)
      if (estBon) metadata.promoType = 'bon'
    }
    if (remiseBW > 0) metadata.remiseBlackWeek = remiseBW.toFixed(2)

    if (clientInfo.telephone && clientInfo.telephone.trim() !== '') {
      metadata.clientTelephone = clientInfo.telephone
    }

    if (modeLivraison === 'livraison' && adresse) {
      metadata.adresseLivraison = JSON.stringify(adresse)
    }

    // Attribution marketing (survit à l'aller-retour Square → webhook).
    // Valeurs Square metadata : max 255 caractères par champ.
    const putMeta = (k: string, v?: string | null) => {
      if (v && String(v).trim() !== '') metadata[k] = String(v).slice(0, 255)
    }
    putMeta('utmSource', attribution?.utm_source)
    putMeta('utmMedium', attribution?.utm_medium)
    putMeta('utmCampaign', attribution?.utm_campaign)
    putMeta('utmContent', attribution?.utm_content)
    putMeta('utmTerm', attribution?.utm_term)
    putMeta('fbclid', attribution?.fbclid)
    if (consent === 'granted') {
      metadata.mktConsent = '1'
      putMeta('fbp', fbp)
      putMeta('fbc', fbc)
    }

    const lineItems: any[] = prixServeur.map((p, idx) => {
      const original = items[idx]
      return {
        name: cleanProductName(p.nom),
        quantity: '1',
        basePriceMoney: {
          amount: BigInt(Math.round(p.prix * 100)),
          currency: 'EUR'
        },
        note: [
          `productId:${p.id}`,
          original?.imageUrl ? `Image: ${original.imageUrl}` : null
        ].filter(Boolean).join(' | ').substring(0, 500),
        ...(p.bw ? { appliedDiscounts: [{ discountUid: `bw-${p.bw}` }] } : eligible(p) ? { appliedDiscounts: [{ discountUid: DISCOUNT_UID }] } : {})
      }
    })

    if (fraisLivraison > 0) {
      lineItems.push({
        name: 'Frais de livraison',
        quantity: '1',
        basePriceMoney: {
          amount: BigInt(Math.round(fraisLivraison * 100)),
          currency: 'EUR'
        }
      })
    } else if (modeLivraison === 'livraison') {
      lineItems.push({
        name: '🎁 Livraison offerte',
        quantity: '1',
        basePriceMoney: { amount: BigInt(0), currency: 'EUR' }
      })
    }

    // Square refuse la commande (donc le paiement) au-delà de 10 métadonnées ou
    // d'une valeur de plus de 255 caractères. On garde d'abord ce que lit le
    // webhook pour la commande, puis le tracking Meta, puis les UTM.
    if (metadata.adresseLivraison?.length > 255) {
      const { pays, ...court } = adresse || {}
      metadata.adresseLivraison = JSON.stringify(court)
      if (metadata.adresseLivraison.length > 255) {
        metadata.adresseLivraison = JSON.stringify({ ...court, adresse: String(court.adresse || '').slice(0, 255 - metadata.adresseLivraison.length + String(court.adresse || '').length) })
      }
    }
    const PRIORITE_META = [
      'nrRef', 'productIds', 'clientEmail', 'clientNom', 'modeLivraison', 'fraisLivraison', 'adresseLivraison', 'clientTelephone',
      'mktConsent', 'fbc', 'fbp', 'utmSource', 'utmCampaign', 'utmMedium', 'fbclid', 'utmContent', 'utmTerm',
      'promoCode', 'remise', 'remiseBlackWeek', 'sousTotal', 'nombreArticles',
    ]
    const clesMeta = PRIORITE_META.filter(k => metadata[k] != null && metadata[k] !== '')
    const metaSquare: Record<string, string> = Object.fromEntries(clesMeta.slice(0, 10).map(k => [k, String(metadata[k]).slice(0, 255)]))
    if (clesMeta.length > 10) console.log('ℹ️ Métadonnées Square non envoyées (limite 10):', clesMeta.slice(10).join(', '))

    const orderResponse = await client.ordersApi.createOrder({
      order: {
        locationId: process.env.SQUARE_LOCATION_ID!,
        lineItems,
        ...(discounts ? { discounts } : {}),
        metadata: metaSquare
      },
      idempotencyKey
    })

    const orderId = orderResponse.result.order?.id
    if (!orderId) throw new Error('Ordre non créé')

    console.log('✅ Ordre créé:', orderId)

    // On NE pré-remplit PAS buyerEmail : sans email côté Square, Square n'envoie pas
    // son reçu automatique. C'est Nouvelle Rive qui envoie ses propres emails
    // (confirmation, expédition…). On garde nom/adresse pour la logistique.
    const prePopulatedData: any = {
      buyerAddress: {
        firstName: clientInfo.prenom,
        lastName: clientInfo.nom,
      }
    }

    // Square refuse tout numéro sans indicatif (« 0612… », « 6946… ») et fait
    // échouer le paiement : on envoie le format +XX…, sinon rien (le numéro
    // reste dans les metadata de la commande).
    if (clientInfo.telephone && clientInfo.telephone.trim() !== '') {
      const tel = clientInfo.telephone.replace(/[\s.\-()]/g, '').replace(/^00/, '+')
      const e164 = tel.startsWith('+') ? tel : codePays === 'FR' && /^0\d{9}$/.test(tel) ? `+33${tel.slice(1)}` : null
      if (e164 && /^\+\d{8,15}$/.test(e164)) prePopulatedData.buyerPhoneNumber = e164
    }

    if (modeLivraison === 'livraison' && adresse) {
      prePopulatedData.buyerAddress = {
        ...prePopulatedData.buyerAddress,
        addressLine1: adresse.adresse || adresse.rue,
        locality: adresse.ville,
        postalCode: adresse.codePostal,
        ...(adresse.etat ? { administrativeDistrictLevel1: adresse.etat } : {}),
        country: codePays
      }
    }

    const creerLien = (idem: string, prePopulatedData?: any, walletsForces = true) => client.checkoutApi.createPaymentLink({
      idempotencyKey: idem,
      order: {
        locationId: process.env.SQUARE_LOCATION_ID!,
        lineItems,
        ...(discounts ? { discounts } : {}),
        metadata: metaSquare
      },
      checkoutOptions: {
        redirectUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/confirmation?orderId=${orderId}&productIds=${encodeURIComponent(productIds)}&ref=${nrRef}`,
        askForShippingAddress: modeLivraison === 'livraison',
        ...(walletsForces ? { acceptedPaymentMethods: { applePay: true, googlePay: true } } : {})
      },
      ...(prePopulatedData ? { prePopulatedData } : {})
    })
    // Le pré-remplissage (tél, adresse, État, code postal…) n'est qu'un confort : si Square
    // refuse quoi que ce soit dedans, on relance sans, et c'est la page Square qui fait
    // saisir et valider les coordonnées. Jamais une vente bloquée par un champ.
    const checkoutResponse = await creerLien(`checkout-${idempotencyKey}`, prePopulatedData).catch((e: any) => {
      console.error('⚠️ Lien refusé avec pré-remplissage, relance sans:', JSON.stringify(e?.errors || e?.message))
      return creerLien(`checkout-${idempotencyKey}-brut`, undefined, false)
    })

    const checkoutUrl = checkoutResponse.result.paymentLink?.url
    if (!checkoutUrl) throw new Error('Lien de paiement non créé')

    console.log('✅ Lien de paiement créé')

    // Infos au-delà des 10 acceptées par Square : rangées dans Firestore sous l'id
    // de la commande du lien, le webhook les relit à la vente. Jamais bloquant.
    const orderIdLien = checkoutResponse.result.paymentLink?.orderId
    if (orderIdLien && (clesMeta.length > 10 || clesMeta.some(k => String(metadata[k]).length > 255))) {
      await adminDb.collection('checkoutMeta').doc(orderIdLien).set({ ...metadata, createdAt: new Date() })
        .catch(e => console.error('⚠️ checkoutMeta KO:', e?.message))
    }

    // Panier oublié : on enregistre le panier ; le cron /api/cron/reminders relance ~1 h puis ~24 h
    // si la commande n'est pas payée (le webhook Square supprime le doc au paiement). Jamais bloquant.
    if (clientInfo?.email) {
      const idPanier = orderIdLien || orderId
      await adminDb.collection('paniersEnAttente').doc(idPanier).set({
        email: String(clientInfo.email).trim().toLowerCase(),
        prenom: clientInfo.prenom || '',
        paysCode: codePays,
        orderIds: [orderId, orderIdLien].filter(Boolean),
        articles: prixServeur.map(p => ({ id: p.id, nom: p.nom, prix: p.prix, image: items.find(i => i.id === p.id)?.imageUrl || null })),
        paye: false,
        createdAt: new Date(),
      }).catch(e => console.error('⚠️ paniersEnAttente KO:', e?.message))
      // Un seul panier relancé par email : on retire le panier « visiteur connu » rattaché à cet email
      await adminDb.collection('paniersEnAttente').doc(idPanierEmail(String(clientInfo.email))).delete().catch(() => {})
    }

    return NextResponse.json({
      success: true,
      orderId,
      checkoutUrl,
      total: totalFinal,
      sousTotal,
      fraisLivraison,
    })

  } catch (error: any) {
    console.error('❌ Erreur Square:', error)
    console.error('Détails:', error.errors || error.body)
    return NextResponse.json({
      success: false,
      error: error.message,
      details: error.errors || error.body
    }, { status: 500 })
  }
}
