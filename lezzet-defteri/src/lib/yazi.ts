// YAZI BOYUTU: Normal / Büyük / Çok Büyük. Varsayilan Normal, secim telefonda hatirlanir.
// Normal = su anki boyutlar. Büyük = govde %25, basliklar %20. Çok Büyük = govde %40, basliklar %30.
// Telefonun yazi boyutu ayari uygulamayi etkilemez (yerel katmanda yazi yakinlastirmasi %100); yalnizca bu ayar gecerlidir.
export type YaziBoyutu = 'normal' | 'buyuk' | 'cok'
export const YAZI_BOYUTLARI: [YaziBoyutu, string][] = [
  ['normal', 'Normal'],
  ['buyuk', 'Büyük'],
  ['cok', 'Çok Büyük']
]
const KEY = 'lz-yazi-boyutu'
const dinleyiciler = new Set<() => void>()

export function yaziBoyutu(): YaziBoyutu {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'buyuk' || v === 'cok' ? v : 'normal'
  } catch {
    return 'normal'
  }
}
export function yaziUygula(v: YaziBoyutu = yaziBoyutu()): void {
  if (v === 'normal') delete document.documentElement.dataset.yazi
  else document.documentElement.dataset.yazi = v
}
export function yaziBoyutuYaz(v: YaziBoyutu): void {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* yok */
  }
  yaziUygula(v)
  dinleyiciler.forEach((f) => f())
}
// A+ dugmesi: Normal -> Büyük -> Çok Büyük -> Normal
export function yaziSonraki(): YaziBoyutu {
  const sira: YaziBoyutu[] = ['normal', 'buyuk', 'cok']
  const yeni = sira[(sira.indexOf(yaziBoyutu()) + 1) % sira.length]
  yaziBoyutuYaz(yeni)
  return yeni
}
export function yaziDinle(f: () => void): () => void {
  dinleyiciler.add(f)
  return () => dinleyiciler.delete(f)
}
