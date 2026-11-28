import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

// YAZI BOYUTU (Ayarlar > Gorunum): butun yazi boyutlari ve sabit satir yukseklikleri --lz-yazi ile carpilir.
// Normal = 1 (boyutlar aynen). Mutfak Modu kurallari bu olcege girmez (aynen kalir).
const yaziOlcek = () => ({
  postcssPlugin: 'lz-yazi-olcek',
  Declaration(d) {
    if (d.prop !== 'font-size' && d.prop !== 'line-height') return
    if (!/^[\d.]+(px|rem)$/.test(d.value.trim())) return
    if (d.parent?.selector?.includes('.mutfak')) return
    d.value = `calc(${d.value.trim()} * var(--lz-yazi, 1))`
  }
})
yaziOlcek.postcss = true

export default { plugins: [tailwindcss(), yaziOlcek(), autoprefixer()] }
