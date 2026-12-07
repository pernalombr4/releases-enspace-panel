<script setup lang="ts">
import { BOARD_ORDER, ITEM_KIND, ITEM_STATUS, KIND_ORDER, LAUNCH_STATUS_META, POSTPONEMENT_META, RELEASE_HEALTH_META, RELEASE_STAGE, RELEASE_TYPE_META, REVERTED_META, TIER_META } from '#shared/domain/labels'
import { MARKER_KEYS, MARKER_META } from '#shared/domain/markers'
import { PRODUCTS, PRODUCT_META } from '#shared/domain/products'
import { itemProgress } from '#shared/domain/progress'
import { LAUNCH_STATUSES, LAUNCH_TIERS, RELEASE_HEALTH, RELEASE_STAGES, RELEASE_TYPES } from '#shared/domain/vocabulary'

useSeoMeta({ title: 'Como ler o painel · ENSPACE Releases' })

const statuses = [...BOARD_ORDER.filter(s => s !== 'blocked'), 'blocked' as const, 'postponed' as const]
const progressStatuses = statuses.filter(s => s !== 'postponed')
</script>

<template>
  <UDashboardPanel id="guide" :ui="{ body: 'lg:py-12' }">
    <template #header>
      <UDashboardNavbar title="Como ler o painel">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto flex w-full flex-col gap-4 sm:gap-6 lg:max-w-3xl">
        <UPageCard
          title="Produtos"
          description="O painel mostra as releases de 3 produtos, cada um com a sua numeração. No menu, escolha um produto ou veja os 3. O calendário e a busca seguem a escolha."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="p in PRODUCTS" :key="p" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="PRODUCT_META[p].label"
                  :icon="PRODUCT_META[p].icon"
                  color="neutral"
                  variant="outline"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ PRODUCT_META[p].description }}
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted">
            Um item do Word Plugin ou do Beni App aparece nas 2 releases: na do ENSPACE, com o selo do produto, e na versão do produto que sai com ela. Por exemplo, a correção do chat do plugin está na release 3.1 e no Word Plugin 1.1.0.
          </p>
        </UPageCard>

        <UPageCard
          title="Versões"
          description="Desde dezembro de 2026, cada versão do ENSPACE sobe quando fica pronta, em qualquer dia. O calendário mostra cada versão na data em que entrou no ar, com o destaque do tipo."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  label="O que mudou para o cliente"
                  icon="i-lucide-message-square-text"
                  color="neutral"
                  variant="outline"
                />
              </dt>
              <dd class="text-sm text-muted">
                Texto escrito e revisado por Produtos, em linguagem do cliente. Aparece na página da versão quando está pronto.
              </dd>
            </div>
            <div class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="REVERTED_META.label"
                  :icon="REVERTED_META.icon"
                  :color="REVERTED_META.color"
                  variant="subtle"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ REVERTED_META.description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Lançamentos do mês"
          description="Todo mês, Produtos escreve o texto de novidades das versões minor e major e o envia ao Marketing e a Projetos até a última terça-feira. Patch não entra: só traz correção."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="s in LAUNCH_STATUSES" :key="s" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="LAUNCH_STATUS_META[s].label"
                  :icon="LAUNCH_STATUS_META[s].icon"
                  :color="LAUNCH_STATUS_META[s].color"
                  variant="subtle"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ LAUNCH_STATUS_META[s].description }}
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted">
            Nível de lançamento de cada item, definido por Produtos:
          </p>
          <dl class="flex flex-col gap-3">
            <div v-for="t in LAUNCH_TIERS" :key="t" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="TIER_META[t].label"
                  :icon="TIER_META[t].icon"
                  :color="TIER_META[t].color"
                  variant="soft"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ TIER_META[t].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Status dos itens"
          description="Cada item cotado para uma release passa por estas etapas."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="s in statuses" :key="s" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt><ItemStatusBadge :status="s" /></dt>
              <dd class="text-sm text-muted">
                {{ ITEM_STATUS[s].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Classificação dos itens"
          description="Todo item é uma correção, uma melhoria ou uma inovação."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="k in KIND_ORDER" :key="k" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt><ItemKindBadge :kind="k" size="md" /></dt>
              <dd class="text-sm text-muted">
                {{ ITEM_KIND[k].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Marcadores"
          description="Selos que aparecem nos itens quando se aplicam. Na página de itens, dá para filtrar por eles."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="m in MARKER_KEYS" :key="m" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="MARKER_META[m].label"
                  :icon="MARKER_META[m].icon"
                  :color="MARKER_META[m].color"
                  variant="soft"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ MARKER_META[m].description }}
              </dd>
            </div>
            <div class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  label="Todos os clientes"
                  icon="i-lucide-users"
                  color="neutral"
                  variant="soft"
                />
              </dt>
              <dd class="text-sm text-muted">
                Quem recebe a mudança: todos os clientes, alguns clientes, um cliente específico ou só uso interno.
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Tipos de release"
          description="No calendário, cada tipo tem um destaque diferente. Quando não é informado, o tipo vem da versão: 3.0 é major, 3.1 é minor e 3.1.2 é patch."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="t in RELEASE_TYPES" :key="t" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt><ReleaseTypeBadge :type="t" /></dt>
              <dd class="text-sm text-muted">
                {{ RELEASE_TYPE_META[t].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Fases da release"
          description="A fase acompanha os itens: quando algum começa, a release passa a “Em desenvolvimento”; quando todos chegam a testes, “Em homologação”; quando todos ficam prontos, “Pronta para subir”. Se o time de Produto informar uma fase mais avançada, vale a dele."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="s in RELEASE_STAGES" :key="s" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="RELEASE_STAGE[s].label"
                  :icon="RELEASE_STAGE[s].icon"
                  color="neutral"
                  variant="outline"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ RELEASE_STAGE[s].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Adiamento"
          description="Indica publicamente se a data de subida da release foi adiada ou mantida. Quando adiada, o resumo da release mostra a data original, a nova data e o motivo, e o calendário mostra a data original riscada."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="meta in [POSTPONEMENT_META.postponed, POSTPONEMENT_META.kept]" :key="meta.label" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="meta.label"
                  :icon="meta.icon"
                  :color="meta.color"
                  :variant="meta === POSTPONEMENT_META.postponed ? 'solid' : 'outline'"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ meta.description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Saúde da release"
          description="Informada pelo time de Produto; quando não informada, o painel calcula pelo prazo, pelos bloqueios e pelos itens em risco."
          variant="subtle"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="h in RELEASE_HEALTH" :key="h" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt>
                <UBadge
                  :label="RELEASE_HEALTH_META[h].label"
                  :icon="RELEASE_HEALTH_META[h].icon"
                  :color="RELEASE_HEALTH_META[h].color"
                  variant="subtle"
                />
              </dt>
              <dd class="text-sm text-muted">
                {{ RELEASE_HEALTH_META[h].description }}
              </dd>
            </div>
          </dl>
        </UPageCard>

        <UPageCard
          title="Como o andamento é calculado"
          description="Cada release é feita das suas demandas. O andamento de cada item vem do status dele, e o andamento da release é a média dos itens. Itens adiados saem da conta. O painel se atualiza sozinho a cada minuto."
          variant="subtle"
          icon="i-lucide-chart-no-axes-column-increasing"
        >
          <dl class="flex flex-col gap-3">
            <div v-for="s in progressStatuses" :key="s" class="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt><ItemStatusBadge :status="s" /></dt>
              <dd class="text-sm text-muted">
                {{ itemProgress({ status: s }) }}% do caminho{{ s === 'blocked' ? ' (conta onde parou: em desenvolvimento)' : '' }}
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted">
            Exemplo: com 3 itens, um em desenvolvimento (33%), um em testes (67%) e um pronto (100%), a release está com 67% de andamento.
          </p>
        </UPageCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
