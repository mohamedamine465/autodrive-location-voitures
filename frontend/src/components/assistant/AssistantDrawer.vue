<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useAssistantStore } from '@/stores/assistant'
import AssistantResultCard from '@/components/assistant/AssistantResultCard.vue'

const authStore = useAuthStore()
const assistantStore = useAssistantStore()

const promptInput = ref('')
const inputEl = ref(null)
const messagesEl = ref(null)

const quickPrompts = computed(() => {
  const role = authStore.userRole
  if (role === 'CLIENT') {
    return [
      'SUV diesel dispo demain pour 3 jours',
      'Estime le prix de la Dacia Duster demain pour 3 jours avec GPS',
      'Montre mes réservations',
      'Quelles options de location sont disponibles ?',
    ]
  }
  return [
    'SUV diesel dispo demain pour 3 jours',
    'Citadines à moins de 350 MAD',
    'Estime le prix de la Renault Clio demain pour 3 jours avec GPS',
    'Quelles options de location sont disponibles ?',
  ]
})

function handleKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    assistantStore.toggle()
  } else if (event.key === 'Escape' && assistantStore.isOpen) {
    assistantStore.close()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})

watch(
  () => assistantStore.isOpen,
  async (opened) => {
    if (opened) {
      await nextTick()
      inputEl.value?.focus()
    }
  }
)

watch(
  () => assistantStore.messages.length,
  async () => {
    await nextTick()
    if (messagesEl.value) {
      messagesEl.value.scrollTop = messagesEl.value.scrollHeight
    }
  }
)

watch(
  () => assistantStore.activeTab,
  (tab) => {
    if (tab === 'history' && authStore.isAuthenticated) {
      assistantStore.fetchHistory()
    }
  }
)

async function submitPrompt(customText) {
  const text = typeof customText === 'string' ? customText : promptInput.value
  if (!text.trim() || assistantStore.isLoading) return
  if (typeof customText !== 'string') {
    promptInput.value = ''
  }
  await assistantStore.sendPrompt(text)
}

function engineLabel(engine) {
  if (engine === 'GEMINI') return 'Gemini'
  if (engine === 'LOCAL_FALLBACK') return 'Moteur local'
  return ''
}
</script>

<template>
  <!-- Bouton flottant discret -->
  <button
    v-if="!assistantStore.isOpen"
    type="button"
    class="assistant-fab"
    aria-label="Ouvrir l’assistant de commandes (Ctrl+K)"
    @click="assistantStore.open()"
  >
    <span>Assistant</span>
    <kbd class="assistant-kbd">Ctrl+K</kbd>
  </button>

  <!-- Overlay + Tiroir latéral -->
  <div
    v-if="assistantStore.isOpen"
    class="assistant-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label="Assistant de commandes AutoDrive"
    @click.self="assistantStore.close()"
  >
    <aside class="assistant-drawer">
      <header class="assistant-header">
        <div>
          <h2 class="assistant-title">Assistant AutoDrive</h2>
          <p class="assistant-subtitle">
            Commandes rapides en langage naturel • Validation avant toute action
          </p>
        </div>
        <button
          type="button"
          class="assistant-close"
          aria-label="Fermer l’assistant"
          @click="assistantStore.close()"
        >
          &times;
        </button>
      </header>

      <div class="assistant-tabs">
        <button
          type="button"
          class="assistant-tab"
          :class="{ active: assistantStore.activeTab === 'chat' }"
          @click="assistantStore.activeTab = 'chat'"
        >
          Commandes
        </button>
        <button
          v-if="authStore.isAuthenticated"
          type="button"
          class="assistant-tab"
          :class="{ active: assistantStore.activeTab === 'history' }"
          @click="assistantStore.activeTab = 'history'"
        >
          Historique
        </button>
        <button
          v-if="assistantStore.activeTab === 'chat' && assistantStore.messages.length"
          type="button"
          class="assistant-clear"
          @click="assistantStore.clearConversation()"
        >
          Effacer
        </button>
      </div>

      <!-- Onglet Commandes -->
      <div
        v-if="assistantStore.activeTab === 'chat'"
        ref="messagesEl"
        class="assistant-body"
      >
        <div v-if="!assistantStore.messages.length" class="assistant-empty">
          <p class="assistant-empty-title">Exemples de commandes :</p>
          <div class="assistant-chips">
            <button
              v-for="(chip, idx) in quickPrompts"
              :key="idx"
              type="button"
              class="assistant-chip"
              @click="submitPrompt(chip)"
            >
              {{ chip }}
            </button>
          </div>
        </div>

        <div
          v-for="msg in assistantStore.messages"
          :key="msg.id"
          class="assistant-msg"
          :class="msg.sender === 'user' ? 'assistant-msg-user' : 'assistant-msg-bot'"
        >
          <template v-if="msg.sender === 'user'">
            <div class="assistant-bubble-user">{{ msg.text }}</div>
          </template>
          <template v-else>
            <div class="assistant-bubble-bot">
              <AssistantResultCard
                :message="msg"
                @quick-prompt="submitPrompt"
                @navigate="assistantStore.close()"
              />
              <div v-if="msg.engine || msg.latencyMs !== null" class="assistant-meta">
                <span v-if="msg.engine">{{ engineLabel(msg.engine) }}</span>
                <span v-if="msg.latencyMs !== null">• {{ msg.latencyMs }} ms</span>
              </div>
            </div>
          </template>
        </div>

        <div v-if="assistantStore.isLoading" class="assistant-loading">
          Analyse de votre commande...
        </div>
      </div>

      <!-- Onglet Historique -->
      <div v-else class="assistant-body">
        <p v-if="assistantStore.historyLoading" class="assistant-loading">
          Chargement de l’historique...
        </p>
        <p v-else-if="!assistantStore.history.length" class="assistant-empty-title">
          Aucune commande enregistrée pour le moment.
        </p>
        <div v-else class="assistant-history-list">
          <div
            v-for="item in assistantStore.history"
            :key="item.id"
            class="assistant-history-item"
          >
            <div class="assistant-history-top">
              <strong>{{ item.promptText }}</strong>
              <span class="badge badge-slate">{{ item.status }}</span>
            </div>
            <p v-if="item.resultSummary" class="assistant-history-summary">
              {{ item.resultSummary }}
            </p>
            <div class="assistant-meta">
              <span>{{ engineLabel(item.engine) }}</span>
              <span v-if="item.toolName">• {{ item.toolName }}</span>
              <span v-if="item.latencyMs">• {{ item.latencyMs }} ms</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Barre de saisie -->
      <form class="assistant-footer" @submit.prevent="submitPrompt()">
        <input
          ref="inputEl"
          v-model="promptInput"
          type="text"
          class="assistant-input"
          placeholder="Ex : SUV diesel dispo demain pour 3 jours..."
          :disabled="assistantStore.isLoading"
        />
        <button
          type="submit"
          class="btn btn-primary btn-sm"
          :disabled="assistantStore.isLoading || !promptInput.trim()"
        >
          Envoyer
        </button>
      </form>
    </aside>
  </div>
</template>

<style scoped>
.assistant-fab {
  position: fixed;
  right: 1.5rem;
  bottom: 1.5rem;
  z-index: 40;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 1rem;
  border-radius: 999px;
  border: 1px solid var(--primary);
  background: var(--primary);
  color: #ffffff;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  box-shadow: 0 10px 25px rgba(37, 99, 235, 0.25);
}

.assistant-fab:hover {
  background: var(--primary-hover);
}

.assistant-kbd {
  font-family: inherit;
  font-size: 0.72rem;
  padding: 0.1rem 0.4rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.assistant-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  justify-content: flex-end;
}

.assistant-drawer {
  width: 100%;
  max-width: 480px;
  height: 100%;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  box-shadow: -8px 0 30px rgba(15, 23, 42, 0.15);
}

.assistant-header {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 1rem 1.25rem;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.assistant-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}

.assistant-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--text-muted);
}

.assistant-close {
  border: none;
  background: transparent;
  font-size: 1.5rem;
  line-height: 1;
  color: var(--text-muted);
  cursor: pointer;
  padding: 0 0.25rem;
}

.assistant-tabs {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 0.4rem 1.25rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.assistant-tab {
  border: none;
  background: transparent;
  padding: 0.35rem 0.7rem;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
}

.assistant-tab.active {
  background: var(--primary-soft);
  color: var(--primary);
}

.assistant-clear {
  margin-left: auto;
  border: none;
  background: transparent;
  font-size: 0.8rem;
  color: var(--text-muted);
  cursor: pointer;
}

.assistant-clear:hover {
  color: var(--danger);
}

.assistant-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.assistant-empty-title {
  margin: 0 0 0.6rem;
  font-size: 0.86rem;
  color: var(--text-muted);
  font-weight: 600;
}

.assistant-chips {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.assistant-chip {
  text-align: left;
  padding: 0.6rem 0.8rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
  cursor: pointer;
}

.assistant-chip:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.assistant-msg {
  display: flex;
}

.assistant-msg-user {
  justify-content: flex-end;
}

.assistant-msg-bot {
  justify-content: flex-start;
}

.assistant-bubble-user {
  max-width: 85%;
  padding: 0.6rem 0.85rem;
  border-radius: 12px 12px 2px 12px;
  background: var(--primary);
  color: #ffffff;
  font-size: 0.9rem;
}

.assistant-bubble-bot {
  width: 100%;
  padding: 0.75rem 0.9rem;
  border-radius: 12px 12px 12px 2px;
  background: var(--surface);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.assistant-meta {
  display: flex;
  gap: 0.4rem;
  font-size: 0.74rem;
  color: var(--text-muted);
}

.assistant-loading {
  font-size: 0.85rem;
  color: var(--text-muted);
}

.assistant-history-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.assistant-history-item {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.7rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.assistant-history-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 0.86rem;
}

.assistant-history-summary {
  margin: 0;
  font-size: 0.82rem;
  color: var(--text-muted);
}

.assistant-footer {
  background: var(--surface);
  border-top: 1px solid var(--border);
  padding: 0.75rem 1rem;
  display: flex;
  gap: 0.5rem;
}

.assistant-input {
  flex: 1;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  font-size: 0.9rem;
  outline: none;
}

.assistant-input:focus {
  border-color: var(--primary);
}
</style>
