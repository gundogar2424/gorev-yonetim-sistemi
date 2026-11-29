// MESAFE: her yerde tek set. 1 km, 3 km, 10 km, 30 km; baslangic her zaman 1 km.
// Yakınımda ne var?, Yakınında suzgeci, Konum karti, Harita, Çevremdeki Hype ayni cipleri kullanir.
// 10 km ya da 30 km birden taranmaz: cipe basinca yalnizca o mesafe gelir.
export const MESAFE_KM = [1, 3, 10, 30]

export function MesafeCipleri({ km, sec, kapali = false }: { km: number; sec: (km: number) => void; kapali?: boolean }) {
  return (
    <div className="grid grid-cols-4 gap-2" data-mesafe-cipleri>
      {MESAFE_KM.map((k) => (
        <button key={k} className={`lz-chip justify-center !px-1 ${km === k ? 'lz-chip-on' : ''}`} disabled={kapali} onClick={() => sec(k)}>
          {k} km
        </button>
      ))}
    </div>
  )
}

// SECILI YAKININDA MESAFESI: durum seridi ile Mekanlarım'daki Yakınında ayni mesafeyi kullanir.
// Uygulama acilinca 1 km; Yakınında kapatilinca yine 1 km. Telefona yazilmaz (baslangic her zaman 1 km).
let seciliYakinKm = MESAFE_KM[0]
const dinleyiciler = new Set<() => void>()
export function yakinKmAl(): number {
  return seciliYakinKm
}
export function yakinKmYaz(km: number): void {
  const yeni = MESAFE_KM.includes(km) ? km : MESAFE_KM[0]
  if (yeni === seciliYakinKm) return
  seciliYakinKm = yeni
  dinleyiciler.forEach((f) => f())
}
// MEKANLARIM SEHIR SEC (durum seridi icin): '' = Tümü / Yakınında. Telefona yazilmaz.
let mekanSehri = ''
export function mekanSehirAl(): string {
  return mekanSehri
}
export function mekanSehirYaz(s: string): void {
  if (s === mekanSehri) return
  mekanSehri = s
  dinleyiciler.forEach((f) => f())
}
export function yakinKmDinle(f: () => void): () => void {
  dinleyiciler.add(f)
  return () => dinleyiciler.delete(f)
}
