import { describe, expect, it } from 'vitest'
import { calendarEntries, calendarStatus, currentMonth, hasDetails, launchReleases, monthLabel, originalDateEntries, releaseType, showsOverview, undatedReleases } from './calendar'
import { ReleasesFileSchema, ReleaseSchema } from './model'

describe('releaseType', () => {
  it('deduz o tipo pela versão', () => {
    expect(releaseType({ version: '3.0' })).toBe('major')
    expect(releaseType({ version: '4.0.0' })).toBe('major')
    expect(releaseType({ version: '3.1' })).toBe('minor')
    expect(releaseType({ version: '3.1.0' })).toBe('minor')
    expect(releaseType({ version: '3.1.2' })).toBe('patch')
    expect(releaseType({ version: 'v3.0.1' })).toBe('patch')
  })

  it('respeita o tipo informado, inclusive em português', () => {
    expect(releaseType(ReleaseSchema.parse({ version: '3.2', type: 'Hotfix' }))).toBe('patch')
    expect(releaseType(ReleaseSchema.parse({ version: '3.2', type: 'major' }))).toBe('major')
  })
})

describe('releases antigas só com versão e data', () => {
  it('são válidas e ficam como liberadas, sem detalhes', () => {
    const file = ReleasesFileSchema.parse({ releases: [{ version: '3.0.2', releasedAt: '2026-08-20' }] })
    const [release] = file.releases
    expect(release?.stage).toBe('released')
    expect(release && hasDetails(release)).toBe(false)
  })

  it('sem data nenhuma, ficam em planejamento e fora do calendário', () => {
    const release = ReleaseSchema.parse({ version: '3.3' })
    expect(release.stage).toBe('planning')
    expect(calendarEntries([release])).toEqual([])
    expect(undatedReleases([release])).toEqual([release])
  })
})

describe('calendarEntries', () => {
  it('ordena por data e marca liberada, adiada ou prevista', () => {
    const releases = [
      ReleaseSchema.parse({ version: '3.2', targetDate: '2026-12-11', postponement: { postponed: true, originalDate: '2026-12-04' } }),
      ReleaseSchema.parse({ version: '3.0.1', releasedAt: '2026-07-02' }),
      ReleaseSchema.parse({ version: '3.1', stage: 'development', targetDate: '2026-10-30', items: [] })
    ]
    expect(calendarEntries(releases).map(e => [e.date, e.release.version, e.type, e.status])).toEqual([
      ['2026-07-02', '3.0.1', 'patch', 'released'],
      ['2026-10-30', '3.1', 'minor', 'planned'],
      ['2026-12-11', '3.2', 'minor', 'postponed']
    ])
  })
})

describe('releases futuras', () => {
  it('sempre têm página, mesmo antes de os itens serem publicados', () => {
    expect(hasDetails(ReleaseSchema.parse({ version: '3.1', targetDate: '2026-10-06' }))).toBe(true)
  })
})

describe('originalDateEntries', () => {
  it('marca a data original das releases adiadas', () => {
    const releases = [
      ReleaseSchema.parse({ version: '3.1', targetDate: '2026-10-06', postponement: { postponed: true, originalDate: '2026-09-29' } }),
      ReleaseSchema.parse({ version: '3.2', targetDate: '2026-10-27', postponement: { postponed: false } })
    ]
    expect(originalDateEntries(releases).map(e => [e.date, e.release.version, e.status])).toEqual([
      ['2026-09-29', '3.1', 'moved']
    ])
  })
})

describe('releases antigas com resumo', () => {
  it('têm página de resumo, sem o painel de andamento', () => {
    const release = ReleaseSchema.parse({
      version: '3.0',
      releasedAt: '2026-08-25',
      summary: 'Destaques da release.',
      links: [{ label: 'Release notes', url: 'https://exemplo.com/release-3-0-0' }]
    })
    expect(hasDetails(release)).toBe(true)
    expect(showsOverview(release)).toBe(false)
  })
})

describe('versões e lançamentos do mês', () => {
  const parse = (r: Record<string, unknown>) => ReleaseSchema.parse(r)

  it('versão revertida aparece como Revertida; com texto para as áreas, tem página', () => {
    expect(calendarStatus(parse({ version: '3.5', releasedAt: '2026-12-10', reverted: true }))).toBe('reverted')
    expect(hasDetails(parse({ version: '3.5', releasedAt: '2026-12-10', areasText: 'Texto' }))).toBe(true)
    expect(hasDetails(parse({ version: '3.5', releasedAt: '2026-12-10' }))).toBe(false)
  })

  it('versões do mês: as ligadas ao mês e, sem ligação, as minor e major que saíram nele', () => {
    const releases = [
      parse({ version: '3.5', releasedAt: '2026-12-10', launch: '2026-12' }),
      parse({ version: '3.5.1', releasedAt: '2026-12-12' }),
      parse({ version: '3.6', releasedAt: '2026-12-20' }),
      parse({ version: '3.7', releasedAt: '2026-12-28', launch: '2027-01' }),
      parse({ version: '3.8', releasedAt: '2026-12-29', reverted: true })
    ]
    expect(launchReleases('2026-12', releases).map(r => r.version)).toEqual(['3.5', '3.6'])
    expect(launchReleases('2027-01', releases).map(r => r.version)).toEqual(['3.7'])
  })

  it('nome do mês e mês de hoje em Brasília', () => {
    expect(monthLabel('2026-12')).toBe('dezembro de 2026')
    expect(currentMonth(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12')
  })
})
