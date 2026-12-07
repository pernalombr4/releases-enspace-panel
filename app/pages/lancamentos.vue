<script setup lang="ts">
import type { EnTableColumn } from '@be-enlighten/enspace-sdk-ui/base'
import { currentMonth, launchReleases, monthLabel, releaseType } from '#shared/domain/calendar'
import { formatCountdown, formatDateTime, formatDayYear, plural } from '#shared/domain/format'
import { LAUNCH_STATUS_META, TIER_META } from '#shared/domain/labels'
import type { Launch } from '#shared/domain/model'
import { releasePath } from '#shared/domain/products'

// Lançamento do mês: a cada mês, Produtos escreve o texto de novidades das
// versões minor e major e o Enspace o envia ao Marketing e a Projetos.
useSeoMeta({ title: 'Lançamentos do mês · ENSPACE Releases' })

const route = useRoute()
const router = useRouter()
const { data, launches, releases } = useReleases()
const now = useNow({ interval: 60_000 })

const thisMonth = computed(() => currentMonth(now.value))

// Mês aberto: o da URL (?mes=2026-12); sem ele, o mês atual, o próximo com
// lançamento ou o último que houver.
const selectedMonth = computed(() => {
  const asked = typeof route.query.mes === 'string' ? route.query.mes : undefined
  if (asked && launches.value.some(l => l.month === asked)) return asked
  const list = launches.value
  return (list.find(l => l.month === thisMonth.value)
    ?? list.find(l => l.month > thisMonth.value)
    ?? list[list.length - 1])?.month
})
const launch = computed(() => launches.value.find(l => l.month === selectedMonth.value))

function open(month: string) {
  router.replace({ query: { ...route.query, mes: month } })
}

const status = (l: Launch) => LAUNCH_STATUS_META[l.textStatus]
const title = (l: Launch) => l.title ?? `Novidades de ${monthLabel(l.month)}`
const versionsOf = (month: string) => launchReleases(month, releases.value)
const versions = computed(() => launch.value ? versionsOf(launch.value.month) : [])
const tierMeta = (tier: number | undefined) => tier ? TIER_META[tier as 1 | 2 | 3] : undefined

const deadline = computed(() => {
  const l = launch.value
  if (!l?.textDeadline) return undefined
  const date = formatDayYear(l.textDeadline)
  return l.textStatus === 'preparing' ? `${date} (${formatCountdown(l.textDeadline, now.value)})` : date
})

const relation = (month: string) => month === thisMonth.value ? 'Este mês' : month < thisMonth.value ? 'Mês passado' : 'Próximo mês'

const columns: EnTableColumn[] = [
  { key: 'month', label: 'Mês' },
  { key: 'status', label: 'Texto de novidades' },
  { key: 'deadline', label: 'Prazo do texto' },
  { key: 'sentAt', label: 'Enviado às áreas em' },
  { key: 'versions', label: 'Versões' },
  { key: 'open', label: '', align: 'right' }
]
// O slot do EnTable entrega a linha sem tipo: o acesso tipado passa por funções.
const rowStatus = (row: Launch) => status(row)
</script>

<template>
  <UDashboardPanel id="launches">
    <template #header>
      <UDashboardNavbar title="Lançamentos do mês">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <PanelNotices />

      <div v-if="!data" class="flex justify-center py-24">
        <UIcon name="i-lucide-loader-circle" class="size-8 animate-spin text-muted" />
      </div>

      <UEmpty
        v-else-if="!launch"
        icon="i-lucide-megaphone"
        title="Nenhum lançamento do mês cadastrado ainda"
        description="Os meses aparecem aqui quando Produtos os cadastra no Enspace."
      />

      <template v-else>
        <UPageCard
          :title="title(launch)"
          description="Todo mês, Produtos escreve o texto de novidades das versões minor e major e o envia ao Marketing e a Projetos."
          variant="subtle"
        >
          <template #leading>
            <span class="text-xs font-semibold uppercase tracking-wide text-primary">{{ relation(launch.month) }}</span>
          </template>

          <div class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center gap-1.5">
              <UTooltip :text="status(launch).description">
                <UBadge
                  :label="status(launch).label"
                  :icon="status(launch).icon"
                  :color="status(launch).color"
                  variant="subtle"
                />
              </UTooltip>
            </div>

            <dl class="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt class="text-muted">
                  Prazo do texto
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ deadline ?? 'Sem prazo definido' }}
                </dd>
              </div>
              <div>
                <dt class="text-muted">
                  Enviado às áreas em
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ launch.sentAt ? formatDateTime(launch.sentAt) : 'Ainda não enviado' }}
                </dd>
              </div>
              <div v-if="launch.launchDate">
                <dt class="text-muted">
                  Data do lançamento
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ formatDayYear(launch.launchDate) }}
                </dd>
              </div>
            </dl>

            <section class="flex flex-col gap-2">
              <h3 class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
                <UIcon name="i-lucide-package" class="size-4 shrink-0 text-muted" />
                Versões do mês
              </h3>
              <div v-if="versions.length" class="flex flex-wrap gap-2">
                <UButton
                  v-for="release in versions"
                  :key="release.version"
                  :to="releasePath(release)"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  trailing-icon="i-lucide-arrow-right"
                >
                  <span>Versão {{ release.version }}</span>
                  <ReleaseTypeBadge :type="releaseType(release)" />
                  <span v-if="release.releasedAt" class="text-muted">{{ formatDayYear(release.releasedAt) }}</span>
                </UButton>
              </div>
              <p v-else class="text-sm text-muted">
                Nenhuma versão minor ou major subiu neste mês ainda.
              </p>
            </section>

            <section v-if="launch.highlights.length" class="flex flex-col gap-2">
              <h3 class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
                <UIcon name="i-lucide-star" class="size-4 shrink-0 text-muted" />
                Em destaque no mês
              </h3>
              <ul class="divide-y divide-default rounded-md border border-default">
                <li v-for="highlight in launch.highlights" :key="highlight.id" class="flex flex-wrap items-center gap-2 p-3">
                  <span class="min-w-0 flex-1 text-sm text-highlighted">{{ highlight.title }}</span>
                  <ItemKindBadge v-if="highlight.kind" :kind="highlight.kind" />
                  <UTooltip v-if="tierMeta(highlight.tier)" :text="`Nível de lançamento: ${tierMeta(highlight.tier)!.description}`">
                    <UBadge
                      :label="tierMeta(highlight.tier)!.label"
                      :icon="tierMeta(highlight.tier)!.icon"
                      :color="tierMeta(highlight.tier)!.color"
                      variant="soft"
                      size="sm"
                    />
                  </UTooltip>
                </li>
              </ul>
            </section>

            <ReleaseAreasText v-if="launch.text" :text="launch.text" title="Texto de novidades enviado às áreas" />
            <UAlert
              v-else
              color="neutral"
              variant="subtle"
              icon="i-lucide-info"
              description="O texto de novidades aparece aqui depois de enviado às áreas."
            />
          </div>
        </UPageCard>

        <UCard :ui="{ body: 'p-0 sm:p-0' }">
          <template #header>
            <div>
              <h2 class="font-semibold text-highlighted">
                Todos os meses
              </h2>
              <p class="text-sm text-muted">
                {{ plural(launches.length, 'mês cadastrado', 'meses cadastrados') }}, do mais antigo para o mais novo
              </p>
            </div>
          </template>

          <EnTable :columns="columns" :rows="launches">
            <template #cell-month="{ row }">
              <span class="font-medium text-highlighted first-letter:uppercase">{{ monthLabel(row.month) }}</span>
            </template>
            <template #cell-status="{ row }">
              <UBadge
                :label="rowStatus(row).label"
                :icon="rowStatus(row).icon"
                :color="rowStatus(row).color"
                variant="subtle"
              />
            </template>
            <template #cell-deadline="{ row }">
              {{ row.textDeadline ? formatDayYear(row.textDeadline) : '—' }}
            </template>
            <template #cell-sentAt="{ row }">
              {{ row.sentAt ? formatDateTime(row.sentAt) : '—' }}
            </template>
            <template #cell-versions="{ row }">
              {{ versionsOf(row.month).length || '—' }}
            </template>
            <template #cell-open="{ row }">
              <UButton
                :label="row.month === launch.month ? 'Aberto' : 'Ver'"
                :disabled="row.month === launch.month"
                trailing-icon="i-lucide-arrow-up"
                color="neutral"
                variant="ghost"
                size="sm"
                @click="open(row.month)"
              />
            </template>
          </EnTable>
        </UCard>
      </template>
    </template>
  </UDashboardPanel>
</template>
