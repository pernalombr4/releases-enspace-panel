// Texto simples que vem do Enspace (texto para as áreas, texto de novidades):
// parágrafos separados por linha em branco; linha que começa com "• " é item
// de lista. O painel monta parágrafos e listas a partir disso, sem HTML.

export interface TextBlock {
  list: boolean
  lines: string[]
}

export function paragraphs(text: string): TextBlock[] {
  return text
    .split(/\n{2,}/)
    .map(block => block.split('\n').map(line => line.trim()).filter(Boolean))
    .filter(lines => lines.length > 0)
    .flatMap((lines): TextBlock[] => {
      const blocks: TextBlock[] = []
      for (const line of lines) {
        const isItem = line.startsWith('• ')
        const content = isItem ? line.slice(2).trim() : line
        const last = blocks[blocks.length - 1]
        if (last && last.list === isItem) last.lines.push(content)
        else blocks.push({ list: isItem, lines: [content] })
      }
      return blocks
    })
}
