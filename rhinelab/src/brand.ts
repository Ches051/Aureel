// 中性标志：第 1 个 <path> 是闭合轮廓（开场描边用），第 2 个是加/减号占位。
// boot.ts 的约束：会取第一个 path 当轮廓、取第二个 path 当符号再移除，所以结构不能改。
const CONTOUR =
  'M22 73C22 44 52 24 155 24C258 24 288 44 288 73C288 102 258 122 155 122C52 122 22 102 22 73Z'
const SYMBOLS = 'M44 70h50M69 45v50M219 70h44'
const DECOR =
  '<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><rect x="104" y="52" width="102" height="42" rx="10"/><circle cx="130" cy="73" r="12"/><circle cx="180" cy="73" r="12"/></g>'

const paths = `<path d="${CONTOUR}" fill="none" stroke="currentColor" stroke-width="12" stroke-linejoin="round"/><path d="${SYMBOLS}" fill="none" stroke="currentColor" stroke-width="15"/>${DECOR}`

export const labelMarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 145" color="#171713">${paths}</svg>`
export const logo = `<svg viewBox="0 0 310 185" aria-label="Aureel" role="img">${paths}<text x="155" y="174" text-anchor="middle" font-family="MiSans,sans-serif" font-size="16" font-weight="700" letter-spacing="8">AUREEL</text></svg>`
export const bootMarkContour = CONTOUR

export const brandHeading = `<h1>AUREEL</h1><div>TAPE DECK SYSTEM</div><p><span class="brand-analysis">AUDIO</span><b>OS</b></p>`
