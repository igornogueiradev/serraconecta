const EXTRAS_WINANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const ESPACOS_ESPECIAIS = new RegExp(`[${String.fromCharCode(0xa0)}${String.fromCharCode(0x202f)}]`, 'g');

export function pdfTexto(s: string): string {
  const limpo = s.replace(/\s*(?:→|->)\s*/g, ' – ').replace(ESPACOS_ESPECIAIS, ' ');
  return Array.from(limpo)
    .filter(ch => ch.charCodeAt(0) <= 0xff || EXTRAS_WINANSI.has(ch))
    .join('')
    .replace(/ {2,}/g, ' ');
}
