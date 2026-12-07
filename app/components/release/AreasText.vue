<script setup lang="ts">
import { paragraphs } from '#shared/domain/text'

// Texto para as áreas da versão (o que subiu, em linguagem do cliente), escrito
// e revisado por Produtos no Enspace. É o único texto da versão que o painel mostra.
const props = defineProps<{ text: string, title?: string }>()

const blocks = computed(() => paragraphs(props.text))
</script>

<template>
  <section class="flex flex-col gap-2 rounded-md border border-default p-4">
    <h3 class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
      <UIcon name="i-lucide-message-square-text" class="size-4 shrink-0 text-primary" />
      {{ title ?? 'O que mudou para o cliente' }}
    </h3>
    <template v-for="(block, index) in blocks" :key="index">
      <ul v-if="block.list" class="list-disc space-y-1 ps-5 text-sm text-default">
        <li v-for="(line, i) in block.lines" :key="i">
          {{ line }}
        </li>
      </ul>
      <p v-else class="whitespace-pre-line text-sm text-default">
        {{ block.lines.join('\n') }}
      </p>
    </template>
  </section>
</template>
