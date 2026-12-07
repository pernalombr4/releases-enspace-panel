import { describe, expect, it } from 'vitest'
import { paragraphs } from './text'

describe('paragraphs', () => {
  it('separa parágrafos e listas', () => {
    expect(paragraphs('Primeiro.\nSegunda linha.\n\n• A\n• B\n\nFim.')).toEqual([
      { list: false, lines: ['Primeiro.', 'Segunda linha.'] },
      { list: true, lines: ['A', 'B'] },
      { list: false, lines: ['Fim.'] }
    ])
  })

  it('texto e lista no mesmo bloco viram 2 blocos', () => {
    expect(paragraphs('Novidades:\n• A')).toEqual([{ list: false, lines: ['Novidades:'] }, { list: true, lines: ['A'] }])
  })
})
