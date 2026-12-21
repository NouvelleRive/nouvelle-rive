// Collections officielles des créatrices (repris de leur site), par marque → nom de collection → codes modèle.
// Utilisé par le bloc « Collection … » de la fiche produit. Code modèle = « IP25_CO27 » dans le nom de la pièce.
// Source Ines Pineau : inespineau.com/collections (déc. 2026, Kumo exclu).
export const COLLECTIONS_CREATRICES: Record<string, Record<string, string[]>> = {
  'INES PINEAU': {
    'WATCH IT': ['IP24_BC05', 'IP22_CO11', 'IP25_CO08', 'IP23_CO25', 'IP25_CO07', 'IP25_CO06', 'IP25_BO18', 'IP22_BA09', 'IP23_BA05'],
    'DRIVE IT': ['IP26_BA12', 'IP23_CO01', 'IP22_BA14', 'IP23_BS01'],
    'EAT IT': ['IP25_CO17', 'IP25_CO28', 'IP25_CO27', 'IP25_CO26'],
    'LIGHT IT': ['IP26_CO08', 'IP26_BA19'],
    'SHINE IT': ['IP25_BA13', 'IP23_CO13', 'IP25_CO15', 'IP25_CO20', 'IP26_ER01', 'IP25_CO21', 'IP25_CO18', 'IP25_AP04', 'IP25_BO12', 'IP25_BO05', 'IP25_BA14', 'IP23_BO11', 'IP23_CO27', 'IP23_BO09', 'IP24_CO13'],
  },
}

export function collectionCreatrice(marque: string | undefined, code: string | null): string | null {
  if (!marque || !code) return null
  const cols = COLLECTIONS_CREATRICES[marque.toUpperCase()]
  if (!cols) return null
  for (const [nom, codes] of Object.entries(cols)) if (codes.includes(code)) return nom
  return null
}
