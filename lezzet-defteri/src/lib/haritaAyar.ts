// HARITA MODU (Ayarlar): Hafif (varsayilan) = harita kapali acilir, "Haritayı Göster" ile kurulur; Normal = eski gibi acik acilir.
// Iki modda da pinler en fazla 20'ser yuklenir, kumeleme kapalidir.
const KEY = 'lz-harita-mod'
export type HaritaModu = 'hafif' | 'normal'
export const HARITA_EN_FAZLA_PIN = 20
export function haritaModu(): HaritaModu {
  try {
    return localStorage.getItem(KEY) === 'normal' ? 'normal' : 'hafif'
  } catch {
    return 'hafif'
  }
}
export function haritaModuKaydet(m: HaritaModu): void {
  try {
    localStorage.setItem(KEY, m)
  } catch {
    /* yok */
  }
}
