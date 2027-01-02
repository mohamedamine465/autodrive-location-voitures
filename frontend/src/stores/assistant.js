import { ref } from 'vue'
import { defineStore } from 'pinia'
import api from '@/services/api'

export const useAssistantStore = defineStore('assistant', () => {
  const isOpen = ref(false)
  const activeTab = ref('chat') // 'chat' | 'history'
  const isLoading = ref(false)
  const confirmingId = ref(null)
  const messages = ref([])
  const history = ref([])
  const historyLoading = ref(false)
  const lastMutationAt = ref(null)

  function open() {
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  function toggle() {
    isOpen.value = !isOpen.value
  }

  function clearConversation() {
    messages.value = []
  }

  async function sendPrompt(rawPrompt) {
    const prompt = typeof rawPrompt === 'string' ? rawPrompt.trim() : ''
    if (!prompt || isLoading.value) return null

    activeTab.value = 'chat'
    messages.value.push({
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sender: 'user',
      text: prompt,
      createdAt: new Date().toISOString(),
    })

    isLoading.value = true
    try {
      const { data } = await api.post('/assistant/prompt', { prompt })
      const entry = {
        id: `bot-${data.commandId || Date.now()}`,
        sender: 'assistant',
        commandId: data.commandId || null,
        status: data.status,
        engine: data.engine,
        fallbackReason: data.fallbackReason || null,
        toolName: data.toolName || null,
        resultType: data.resultType || 'MESSAGE',
        summary: data.summary || '',
        data: data.data || null,
        preview: data.preview || null,
        clarification: data.clarification || null,
        errorCode: data.errorCode || null,
        expiresAt: data.expiresAt || null,
        latencyMs: data.latencyMs ?? null,
        createdAt: new Date().toISOString(),
      }
      messages.value.push(entry)
      return entry
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        'Impossible de joindre le serveur pour traiter votre commande.'
      const entry = {
        id: `err-${Date.now()}`,
        sender: 'assistant',
        status: 'FAILED',
        resultType: 'ERROR',
        summary: message,
        createdAt: new Date().toISOString(),
      }
      messages.value.push(entry)
      return entry
    } finally {
      isLoading.value = false
    }
  }

  async function confirmCommand(commandId) {
    if (!commandId || confirmingId.value) return null
    confirmingId.value = commandId
    try {
      const { data } = await api.post('/assistant/confirm', { commandId })
      const target = messages.value.find(
        (m) => m.sender === 'assistant' && m.commandId === commandId
      )
      if (target) {
        target.status = 'EXECUTED'
      }
      messages.value.push({
        id: `confirm-${commandId}-${Date.now()}`,
        sender: 'assistant',
        commandId: data.commandId,
        status: 'EXECUTED',
        toolName: data.toolName,
        resultType: data.resultType,
        summary: data.summary,
        data: data.data || null,
        createdAt: new Date().toISOString(),
      })
      lastMutationAt.value = Date.now()
      return data
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        'La confirmation a échoué. Veuillez réessayer.'
      const target = messages.value.find(
        (m) => m.sender === 'assistant' && m.commandId === commandId
      )
      if (target && [409, 410, 422].includes(err.response?.status)) {
        target.status = err.response?.status === 410 ? 'FAILED' : 'REJECTED'
      }
      messages.value.push({
        id: `confirm-err-${Date.now()}`,
        sender: 'assistant',
        status: 'REJECTED',
        resultType: 'ERROR',
        summary: message,
        createdAt: new Date().toISOString(),
      })
      return null
    } finally {
      confirmingId.value = null
    }
  }

  async function cancelCommand(commandId) {
    if (!commandId || confirmingId.value) return null
    confirmingId.value = commandId
    try {
      await api.post('/assistant/cancel', { commandId })
      const target = messages.value.find(
        (m) => m.sender === 'assistant' && m.commandId === commandId
      )
      if (target) {
        target.status = 'CANCELLED'
      }
      messages.value.push({
        id: `cancel-${commandId}-${Date.now()}`,
        sender: 'assistant',
        status: 'CANCELLED',
        resultType: 'MESSAGE',
        summary: 'Action annulée.',
        createdAt: new Date().toISOString(),
      })
      return true
    } catch (err) {
      const message =
        err.response?.data?.error?.message || 'Impossible d’annuler cette commande.'
      messages.value.push({
        id: `cancel-err-${Date.now()}`,
        sender: 'assistant',
        status: 'FAILED',
        resultType: 'ERROR',
        summary: message,
        createdAt: new Date().toISOString(),
      })
      return false
    } finally {
      confirmingId.value = null
    }
  }

  async function fetchHistory() {
    historyLoading.value = true
    try {
      const { data } = await api.get('/assistant/history')
      history.value = Array.isArray(data?.history) ? data.history : []
    } catch {
      history.value = []
    } finally {
      historyLoading.value = false
    }
  }

  async function downloadPdf(pdfPath, fileName = 'contrat-autodrive.pdf') {
    const response = await api.get(pdfPath, { responseType: 'blob' })
    const blob = new Blob([response.data], { type: 'application/pdf' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', fileName)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  return {
    isOpen,
    activeTab,
    isLoading,
    confirmingId,
    messages,
    history,
    historyLoading,
    lastMutationAt,
    open,
    close,
    toggle,
    clearConversation,
    sendPrompt,
    confirmCommand,
    cancelCommand,
    fetchHistory,
    downloadPdf,
  }
})
