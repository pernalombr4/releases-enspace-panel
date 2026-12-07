import { describe, expect, it } from 'vitest'
import type { EnspaceSnapshot } from './mapping'
import { SyncValidationError, formatSyncReport, panelTimestamp, sameJson, syncReleases } from './sync'
import { DEMAND_FIELD_DEFS, LAUNCH_FIELD_DEFS, VERSION_FIELD_DEFS, item, ref, relation } from './testing'

const NOW = new Date('2026-12-07T16:40:00.000Z')

function snapshot(
  versions: Record<string, unknown>[],
  demands: { versionId: number, data?: Record<string, unknown> }[] = [],
  launches: Record<string, unknown>[] = []
): EnspaceSnapshot {
  return {
    versions: {
      items: versions.map((data, i) => item(i + 1, ref('REL', i + 1), { tipo: 'minor', status: 'no_ar', data_hora: '2026-12-10', ...data })),
      fields: VERSION_FIELD_DEFS
    },
    launches: {
      items: launches.map((data, i) => item(50 + i, ref('LAN', 50 + i), { status: 'preparando', ...data })),
      fields: LAUNCH_FIELD_DEFS
    },
    demands: {
      items: demands.map(({ versionId, data }, i) => item(100 + i, ref('DEM', 100 + i), {
        titulo: `Demanda ${100 + i}`,
        status: 'concluido',
        subiu_na_versao: relation(versionId, 'Versão', ref('REL', versionId)),
        ...data
      })),
      fields: DEMAND_FIELD_DEFS
    },
    requests: { items: [], fields: [] }
  }
}

const base = {
  sample: false,
  updatedAt: '2026-10-01T10:00:00-03:00',
  releases: [
    { version: '3.0', releasedAt: '2026-08-25', links: [{ label: 'Release notes', url: 'https://exemplo.com/3-0' }] },
    {
      version: '3.5',
      targetDate: '2026-12-10',
      summary: 'Resumo das release notes',
      links: [{ label: 'Release notes', url: 'https://exemplo.com/3-5' }],
      reverted: true,
      items: [{ id: 'A', title: 'Manual', status: 'ready', updatedAt: '2026-10-01T10:00:00-03:00' }]
    }
  ]
}

describe('panelTimestamp e sameJson', () => {
  it('formata no horário de Brasília', () => {
    expect(panelTimestamp(new Date('2026-10-03T16:40:00.000Z'))).toBe('2026-10-03T13:40:00-03:00')
    expect(panelTimestamp(new Date('2026-01-01T02:05:09.000Z'))).toBe('2025-12-31T23:05:09-03:00')
  })

  it('compara conteúdo sem olhar a ordem das chaves', () => {
    expect(sameJson({ a: 1, b: [{ c: 1, d: 2 }] }, { b: [{ d: 2, c: 1 }], a: 1 })).toBe(true)
    expect(sameJson([1, 2], [2, 1])).toBe(false)
  })
})

describe('syncReleases', () => {
  it('na mesma versão, os campos do Enspace valem e o resto da base continua; só na base continua', () => {
    const result = syncReleases(snapshot([{ versao: '3.5.0', texto_areas: '<p>Exportação em PDF.</p>' }, { versao: '3.6.0' }], [{ versionId: 1 }]), base, NOW)
    expect(result.changed).toBe(true)
    expect(result.file.updatedAt).toBe('2026-12-07T13:40:00-03:00')
    const releases = result.file.releases as Record<string, unknown>[]
    expect(releases.map(r => r.version)).toEqual(['3.0', '3.5', '3.6'])
    expect(releases[0]).toBe(base.releases[0])
    expect(releases[1]).toEqual({
      version: '3.5',
      targetDate: '2026-12-10',
      summary: 'Resumo das release notes',
      links: [{ label: 'Release notes', url: 'https://exemplo.com/3-5' }],
      type: 'minor',
      stage: 'released',
      releasedAt: '2026-12-10',
      areasText: 'Exportação em PDF.',
      items: [expect.objectContaining({ id: ref('DEM', 100), status: 'released' })]
    })
    expect(result.comparison.map(c => [c.version, c.source, c.change])).toEqual([
      ['3.6', 'enspace', 'added'],
      ['3.5', 'enspace', 'changed'],
      ['3.0', 'manual', 'unchanged']
    ])
  })

  it('versão do Enspace sem demandas mantém os itens da base', () => {
    const result = syncReleases(snapshot([{ versao: '3.5.0' }]), base, NOW)
    const r35 = (result.file.releases as { version: string, items: { id: string }[] }[]).find(r => r.version === '3.5')
    expect(r35?.items.map(i => i.id)).toEqual(['A'])
  })

  it('registro do ciclo antigo não mexe na base', () => {
    const result = syncReleases(snapshot([{ versao: '3.5.0', status: 'montagem_escopo' }]), base, NOW)
    expect(result.changed).toBe(false)
    expect(result.file.releases).toEqual(base.releases)
  })

  it('versão cancelada no Enspace sai mesmo estando na base', () => {
    const result = syncReleases(snapshot([{ versao: '3.5.0', status: 'cancelada' }]), base, NOW)
    expect((result.file.releases as { version: string }[]).map(r => r.version)).toEqual(['3.0'])
    expect(result.comparison.find(c => c.version === '3.5')).toMatchObject({ change: 'removed', source: undefined })
  })

  it('lançamentos do mês vêm do Enspace e substituem os da base', () => {
    const result = syncReleases(snapshot(
      [{ versao: '3.6.0', lancamento_rel: relation(50, 'Dez', ref('LAN', 50)) }],
      [],
      [{ mes: '2026-12-01', prazo_texto: '2026-12-29' }, { mes: '2027-01-01', status: 'texto_enviado', texto_novidades: '<p>Novidades</p>' }]
    ), { ...base, launches: [{ month: '2026-11', textStatus: 'sent' }] }, NOW)
    expect(result.file.launches).toEqual([
      { month: '2026-12', textDeadline: '2026-12-29', textStatus: 'preparing', highlights: [] },
      { month: '2027-01', textStatus: 'sent', text: 'Novidades', highlights: [] }
    ])
    expect(result.launches.map(l => [l.month, l.change])).toEqual([['2026-11', 'removed'], ['2026-12', 'added'], ['2027-01', 'added']])
    const report = formatSyncReport(result, { dryRun: true, workspace: 'produtos' })
    expect(report).toMatch(/2026-12\s+nova\s+Preparando o texto\s+29\/12\/2026\s+3\.6\s+0/)
    expect(report).toMatch(/2027-01\s+nova\s+Texto enviado às áreas\s+sem data\s+—\s+0/)
  })

  it('sem mudança, mantém o updatedAt da base', () => {
    const first = syncReleases(snapshot([{ versao: '3.6.0' }], [], [{ mes: '2026-12-01' }]), base, NOW)
    const second = syncReleases(snapshot([{ versao: '3.6.0' }], [], [{ mes: '2026-12-01' }]), first.file, new Date('2026-12-08T09:50:00Z'))
    expect(second.changed).toBe(false)
    expect(second.file).toEqual(first.file)
    expect(second.comparison.every(c => c.change === 'unchanged')).toBe(true)
  })

  it('sem base, o arquivo tem só o que veio do Enspace', () => {
    const result = syncReleases(snapshot([{ versao: '3.6.0' }]), undefined, NOW)
    expect(result.file).toEqual({
      sample: false,
      updatedAt: '2026-12-07T13:40:00-03:00',
      releases: [{ version: '3.6', type: 'minor', stage: 'released', releasedAt: '2026-12-10', items: [] }],
      launches: []
    })
  })

  it('release de subproduto continua, com os itens que a versão do Enspace marca com o produto', () => {
    const withWord = {
      ...base,
      releases: [...base.releases, { product: 'word-plugin', version: '1.2.0', originVersion: '3.5' }]
    }
    const result = syncReleases(snapshot([{ versao: '3.5.0' }], [{ versionId: 1, data: { produto: 'en-ms-plugin' } }, { versionId: 1 }]), withWord, NOW)
    const releases = result.file.releases as { product?: string, version: string }[]
    expect(releases.map(r => `${r.product ?? 'en-space'}:${r.version}`)).toEqual(['en-space:3.0', 'en-space:3.5', 'word-plugin:1.2.0'])
    const word = result.comparison.find(c => c.product === 'word-plugin')
    expect(word).toMatchObject({ version: '1.2.0', source: 'manual', change: 'changed' })
    expect(word?.after?.items.map(i => i.id)).toEqual([ref('DEM', 100)])
    expect(formatSyncReport(result, { dryRun: true, workspace: 'produtos' })).toContain('Word Plugin 1.2.0: os itens vêm da release 3.5 do ENSPACE, marcados com o produto.')
  })

  it('recusa base inválida', () => {
    expect(() => syncReleases(snapshot([]), { releases: [{ version: '3.1', items: [{ id: 'x' }] }] }, NOW)).toThrow(SyncValidationError)
  })
})

describe('formatSyncReport', () => {
  it('mostra o que foi lido, origem, itens, fase e datas de cada versão, as mudanças e os avisos', () => {
    const result = syncReleases(snapshot(
      [{ versao: '3.5.0' }, { versao: '3.6.0', data_hora: '2026-12-20' }, { versao: '3.1.0', status: 'montagem_escopo' }],
      [{ versionId: 2 }, { versionId: 2, data: { tipo: 'pesquisa' } }]
    ), base, NOW)
    const report = formatSyncReport(result, { dryRun: true, workspace: 'produtos', basePath: 'data/releases.json' })
    expect(report).toContain('simulação, nada foi gravado')
    expect(report).toContain('Lido do Enspace (workspace produtos): 3 versões, 0 lançamentos do mês, 2 demandas, 0 chamados.')
    expect(report).toContain('  Versões: 2 no ar, 0 revertidas, 0 canceladas, 1 do ciclo antigo ou sem status (fora do painel).')
    expect(report).toContain('  Ciclo antigo, fora do painel: 3.1.')
    expect(report).toContain('Base: data/releases.json, 2 releases.')
    expect(report).toContain('Resultado: 3 releases (1 nova, 1 alterada, 0 saindo, 1 igual).')
    expect(report).toMatch(/3\.6\s+Enspace\s+nova\s+2\s+Liberada\s+20\/12\/2026 \(saiu\)/)
    expect(report).toContain('  revertida: sim → não')
    expect(report).toContain('Nenhum lançamento do mês no Enspace.')
    expect(report).toContain('Avisos (2)')
  })

  it('sem simulação, diz se gravou', () => {
    const result = syncReleases(snapshot([]), base, NOW)
    expect(formatSyncReport(result, { dryRun: false, workspace: 'produtos', outPath: 'x.json', written: false })).toContain('Sem mudanças: x.json fica como está.')
    expect(formatSyncReport(result, { dryRun: false, workspace: 'produtos', outPath: 'x.json', written: true })).toContain('Gravado em x.json.')
  })
})
