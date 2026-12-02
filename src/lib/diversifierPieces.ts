// Évite d'afficher plusieurs pièces de la même créatrice d'affilée (ex. 3 sacs Salé collés) :
// on garde l'ordre (plus likées d'abord) mais en limitant chaque créatrice et en alternant.
// Créatrice = trigramme, ou préfixe lettres du SKU à défaut.
const cleCreatrice = (p: { trigramme?: string; sku?: string }) =>
  String(p.trigramme || (p.sku || '').match(/^[A-Za-z]+/)?.[0] || '').toUpperCase()

export function diversifierPieces<T extends { trigramme?: string; sku?: string }>(liste: T[], maxParCreatrice = 2): T[] {
  const compte = new Map<string, number>()
  const gardees = liste.filter(p => {
    const k = cleCreatrice(p)
    const n = compte.get(k) || 0
    if (k && n >= maxParCreatrice) return false
    compte.set(k, n + 1)
    return true
  })
  // Réordonne : jamais deux fois la même créatrice d'affilée quand c'est possible
  const res: T[] = []
  const reste = [...gardees]
  while (reste.length) {
    const derniere = res.length ? cleCreatrice(res[res.length - 1]) : ''
    const i = reste.findIndex(p => !cleCreatrice(p) || cleCreatrice(p) !== derniere)
    res.push(reste.splice(i >= 0 ? i : 0, 1)[0])
  }
  return res
}
