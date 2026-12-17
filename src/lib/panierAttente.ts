// Id du panier en attente rattaché à un email (visiteur connu) — partagé client/serveur.
export function idPanierEmail(email: string) {
  return 'e_' + String(email).trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 140)
}
