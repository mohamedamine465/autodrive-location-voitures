<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAssistantStore } from '@/stores/assistant'

const props = defineProps({
  message: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['quick-prompt', 'navigate'])

const router = useRouter()
const authStore = useAuthStore()
const assistantStore = useAssistantStore()
const downloadingPdf = ref(false)
const pdfError = ref('')

function formatMoney(amount) {
  return `${Number(amount || 0).toLocaleString('fr-MA', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} MAD`
}

function goTo(path) {
  emit('navigate')
  router.push(path)
}

function buildReservePrompt(vehicle) {
  const filters = props.message.data?.filters || {}
  if (filters.startDate && filters.endDate) {
    return `Réserve ${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber}) du ${filters.startDate} au ${filters.endDate}`
  }
  return `Estime le prix de ${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber}) demain pour 3 jours`
}

function buildQuoteToReservePrompt() {
  const quote = props.message.data?.quote
  const vehicle = props.message.data?.vehicle
  if (!quote || !vehicle) return ''
  const optNames = (quote.options || []).map((o) => o.name).join(', ')
  const optSuffix = optNames ? ` avec ${optNames}` : ''
  return `Réserve ${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber}) du ${quote.startDate} au ${quote.endDate}${optSuffix}`
}

function handleClarificationChoice(candidate) {
  const tpl = props.message.clarification?.promptTemplate || '{label}'
  const prompt = tpl.replace('{label}', candidate.label)
  emit('quick-prompt', prompt)
}

async function handleDownloadPdf(pdfPath, fileName) {
  pdfError.value = ''
  downloadingPdf.value = true
  try {
    await assistantStore.downloadPdf(pdfPath, fileName)
  } catch {
    pdfError.value = 'Erreur lors du téléchargement du contrat PDF.'
  } finally {
    downloadingPdf.value = false
  }
}

function statusBadgeClass(status) {
  if (status === 'CONFIRMEE' || status === 'TERMINEE') return 'badge badge-emerald'
  if (status === 'EN_ATTENTE' || status === 'EN_COURS') return 'badge badge-amber'
  return 'badge badge-slate'
}
</script>

<template>
  <div class="arc-wrap">
    <!-- Résumé principal -->
    <p
      class="arc-summary"
      :class="{
        'arc-summary-error': message.resultType === 'ERROR' || message.status === 'REJECTED' || message.status === 'FAILED',
      }"
    >
      {{ message.summary }}
    </p>

    <!-- 1. Liste de véhicules -->
    <div
      v-if="message.resultType === 'VEHICLE_LIST' && message.data?.vehicles?.length"
      class="arc-vehicle-list"
    >
      <div
        v-for="v in message.data.vehicles.slice(0, 6)"
        :key="v.id"
        class="arc-vehicle-card"
      >
        <div class="arc-vehicle-head">
          <div>
            <strong>{{ v.brand }} {{ v.model }}</strong>
            <span class="arc-muted"> ({{ v.year }})</span>
          </div>
          <span class="arc-price">{{ formatMoney(v.dailyPrice) }}/j</span>
        </div>
        <div class="arc-tags">
          <span class="badge badge-slate">{{ v.category }}</span>
          <span class="badge badge-slate">{{ v.fuelType }}</span>
          <span class="badge badge-slate">{{ v.transmission }}</span>
        </div>
        <div class="arc-actions">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            @click="goTo(`/vehicles/${v.id}`)"
          >
            Voir fiche
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            @click="emit('quick-prompt', buildReservePrompt(v))"
          >
            {{ message.data?.filters?.startDate && authStore.userRole === 'CLIENT' ? 'Réserver' : 'Simuler devis' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 2. Disponibilités d'un véhicule -->
    <div
      v-else-if="message.resultType === 'AVAILABILITY' && message.data"
      class="arc-box"
    >
      <div class="arc-box-title">{{ message.data.vehicle?.label }}</div>
      <ul v-if="message.data.blockedRanges?.length" class="arc-list">
        <li v-for="(range, idx) in message.data.blockedRanges" :key="idx">
          Indisponible du <strong>{{ range.startDate }}</strong> au
          <strong>{{ range.endDate }}</strong> ({{ range.source || range.status }})
        </li>
      </ul>
      <p v-else class="arc-muted">Aucun créneau bloqué à venir.</p>
    </div>

    <!-- 3. Liste des options -->
    <div
      v-else-if="message.resultType === 'OPTION_LIST' && message.data?.options?.length"
      class="arc-box"
    >
      <ul class="arc-list">
        <li v-for="opt in message.data.options" :key="opt.id" class="arc-option-row">
          <span><strong>{{ opt.name }}</strong></span>
          <span>
            {{ formatMoney(opt.price) }}
            <small class="arc-muted">
              {{ opt.pricingType === 'PER_DAY' ? '/ jour' : 'forfait' }}
            </small>
          </span>
        </li>
      </ul>
    </div>

    <!-- 4. Devis simulé (RG-03) -->
    <div
      v-else-if="message.resultType === 'QUOTE_PREVIEW' && message.data?.quote"
      class="arc-box"
    >
      <div class="arc-box-title">
        {{ message.data.vehicle?.brand }} {{ message.data.vehicle?.model }}
      </div>
      <div class="arc-kv">
        <span>Période</span>
        <strong>{{ message.data.quote.startDate }} → {{ message.data.quote.endDate }} ({{ message.data.quote.daysCount }} j)</strong>
      </div>
      <div class="arc-kv">
        <span>Véhicule</span>
        <span>{{ formatMoney(message.data.quote.baseVehiclePrice) }}</span>
      </div>
      <div
        v-for="opt in message.data.quote.options || []"
        :key="opt.optionId"
        class="arc-kv"
      >
        <span>Option : {{ opt.name }}</span>
        <span>{{ formatMoney(opt.subtotal) }}</span>
      </div>
      <div class="arc-kv arc-kv-total">
        <span>Total estimé (RG-03)</span>
        <strong>{{ formatMoney(message.data.quote.totalPrice) }}</strong>
      </div>
      <div class="arc-actions">
        <button
          v-if="authStore.userRole === 'CLIENT'"
          type="button"
          class="btn btn-primary btn-sm"
          @click="emit('quick-prompt', buildQuoteToReservePrompt())"
        >
          Préparer la réservation
        </button>
        <button
          v-else-if="!authStore.isAuthenticated"
          type="button"
          class="btn btn-outline btn-sm"
          @click="goTo('/login')"
        >
          Se connecter pour réserver
        </button>
      </div>
    </div>

    <!-- 5. Liste des réservations client -->
    <div
      v-else-if="message.resultType === 'RESERVATION_LIST' && message.data?.reservations?.length"
      class="arc-vehicle-list"
    >
      <div
        v-for="r in message.data.reservations.slice(0, 6)"
        :key="r.id"
        class="arc-vehicle-card"
      >
        <div class="arc-vehicle-head">
          <strong>{{ r.reference }}</strong>
          <span :class="statusBadgeClass(r.status)">{{ r.status }}</span>
        </div>
        <div class="arc-muted">
          {{ r.vehicle?.brand }} {{ r.vehicle?.model }} • {{ r.startDate }} → {{ r.endDate }}
        </div>
        <div class="arc-vehicle-head">
          <span class="arc-price">{{ formatMoney(r.totalPrice) }}</span>
          <div class="arc-actions">
            <button
              v-if="['CONFIRMEE', 'EN_COURS', 'TERMINEE'].includes(r.status)"
              type="button"
              class="btn btn-outline btn-sm"
              :disabled="downloadingPdf"
              @click="handleDownloadPdf(`/reservations/${r.id}/pdf`, `contrat-${r.reference}.pdf`)"
            >
              Contrat PDF
            </button>
            <button
              v-if="['EN_ATTENTE', 'CONFIRMEE'].includes(r.status)"
              type="button"
              class="btn btn-outline btn-sm"
              @click="emit('quick-prompt', `Annule la réservation ${r.reference}`)"
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 6. Carte de confirmation Preview -> Confirm -->
    <div
      v-else-if="message.resultType === 'ACTION_CONFIRMATION' && message.preview"
      class="arc-confirm-box"
    >
      <div class="arc-box-title">{{ message.preview.title }}</div>

      <template v-if="message.preview.actionType === 'create_reservation'">
        <div class="arc-kv">
          <span>Véhicule</span>
          <strong>{{ message.preview.vehicle?.label }}</strong>
        </div>
        <div class="arc-kv">
          <span>Période</span>
          <strong>{{ message.preview.startDate }} → {{ message.preview.endDate }} ({{ message.preview.daysCount }} j)</strong>
        </div>
        <div v-if="message.preview.options?.length" class="arc-kv">
          <span>Options</span>
          <span>{{ message.preview.options.map((o) => o.name).join(', ') }}</span>
        </div>
        <div class="arc-kv arc-kv-total">
          <span>Total à payer sur place</span>
          <strong>{{ formatMoney(message.preview.totalPrice) }}</strong>
        </div>
      </template>

      <template v-else-if="message.preview.actionType === 'cancel_reservation'">
        <div class="arc-kv">
          <span>Référence</span>
          <strong>{{ message.preview.reference }}</strong>
        </div>
        <div class="arc-kv">
          <span>Véhicule</span>
          <span>{{ message.preview.vehicleLabel }}</span>
        </div>
        <div class="arc-kv">
          <span>Période</span>
          <span>{{ message.preview.startDate }} → {{ message.preview.endDate }}</span>
        </div>
        <div class="arc-kv">
          <span>Statut actuel</span>
          <span :class="statusBadgeClass(message.preview.currentStatus)">
            {{ message.preview.currentStatus }}
          </span>
        </div>
      </template>

      <div v-if="message.preview.checks?.length" class="arc-checks">
        <span v-for="(chk, idx) in message.preview.checks" :key="idx" class="arc-check-pill">
          ✓ {{ chk }}
        </span>
      </div>

      <div v-if="message.status === 'PENDING_CONFIRMATION'" class="arc-actions">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="assistantStore.confirmingId === message.commandId"
          @click="assistantStore.confirmCommand(message.commandId)"
        >
          {{
            assistantStore.confirmingId === message.commandId
              ? 'Validation...'
              : message.preview.confirmLabel || 'Confirmer'
          }}
        </button>
        <button
          type="button"
          class="btn btn-outline btn-sm"
          :disabled="assistantStore.confirmingId === message.commandId"
          @click="assistantStore.cancelCommand(message.commandId)"
        >
          Annuler
        </button>
      </div>
      <div v-else class="arc-status-note">
        Statut : <strong>{{ message.status }}</strong>
      </div>
    </div>

    <!-- 7. Confirmation effectuée (Réservation créée / annulée) -->
    <div
      v-else-if="
        (message.resultType === 'RESERVATION_CREATED' ||
          message.resultType === 'RESERVATION_CANCELLED') &&
        message.data?.reservation
      "
      class="arc-box arc-box-success"
    >
      <div class="arc-kv">
        <span>Référence</span>
        <strong>{{ message.data.reservation.reference }}</strong>
      </div>
      <div class="arc-kv">
        <span>Statut</span>
        <span :class="statusBadgeClass(message.data.reservation.status)">
          {{ message.data.reservation.status }}
        </span>
      </div>
      <div class="arc-actions">
        <button
          type="button"
          class="btn btn-outline btn-sm"
          @click="goTo('/reservations')"
        >
          Voir mes réservations
        </button>
      </div>
    </div>

    <!-- 8. Lien Contrat PDF (blob authentifié) -->
    <div
      v-else-if="message.resultType === 'PDF_LINK' && message.data"
      class="arc-box"
    >
      <div class="arc-kv">
        <span>Référence</span>
        <strong>{{ message.data.reference }}</strong>
      </div>
      <div class="arc-kv">
        <span>Véhicule</span>
        <span>{{ message.data.vehicleLabel }}</span>
      </div>
      <div class="arc-actions">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="downloadingPdf"
          @click="handleDownloadPdf(message.data.pdfPath, message.data.fileName)"
        >
          {{ downloadingPdf ? 'Téléchargement...' : 'Télécharger le contrat PDF' }}
        </button>
      </div>
    </div>

    <!-- 9. Clarification (véhicule ambigu) -->
    <div
      v-else-if="
        message.resultType === 'CLARIFICATION' &&
        message.clarification?.candidates?.length
      "
      class="arc-clarification"
    >
      <button
        v-for="cand in message.clarification.candidates"
        :key="cand.id"
        type="button"
        class="arc-chip-btn"
        @click="handleClarificationChoice(cand)"
      >
        {{ cand.label }} — {{ formatMoney(cand.dailyPrice) }}/j
      </button>
    </div>

    <p v-if="pdfError" class="arc-summary-error">{{ pdfError }}</p>
  </div>
</template>

<style scoped>
.arc-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.arc-summary {
  margin: 0;
  font-size: 0.92rem;
  color: var(--text);
}

.arc-summary-error {
  margin: 0;
  font-size: 0.88rem;
  color: var(--danger);
  font-weight: 500;
}

.arc-vehicle-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.arc-vehicle-card,
.arc-box,
.arc-confirm-box {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.7rem 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.arc-confirm-box {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.arc-box-success {
  border-color: var(--success-border);
  background: var(--success-bg);
}

.arc-vehicle-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.arc-box-title {
  font-weight: 700;
  font-size: 0.92rem;
  color: var(--text);
}

.arc-price {
  font-weight: 700;
  color: var(--primary);
  white-space: nowrap;
}

.arc-muted {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.arc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.arc-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.2rem;
}

.arc-list {
  margin: 0;
  padding-left: 1.1rem;
  font-size: 0.86rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.arc-option-row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}

.arc-kv {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.86rem;
}

.arc-kv-total {
  border-top: 1px solid var(--border);
  padding-top: 0.4rem;
  margin-top: 0.15rem;
  font-size: 0.92rem;
}

.arc-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.arc-check-pill {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--success);
  background: var(--success-bg);
  border: 1px solid var(--success-border);
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
}

.arc-status-note {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.arc-clarification {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.arc-chip-btn {
  text-align: left;
  padding: 0.5rem 0.7rem;
  border-radius: 8px;
  border: 1px solid var(--primary);
  background: var(--surface);
  color: var(--primary);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.arc-chip-btn:hover {
  background: var(--primary-soft);
}
</style>
