<template>
  <q-dialog :model-value="visible" persistent maximized transition-show="fade" transition-hide="fade">
    <div class="extra-copies-overlay full-height full-width column justify-center items-center">
      <div class="text-h4 text-white text-weight-medium q-mb-xl">
        {{ $t('extra_copies_title') }}
      </div>

      <div class="row q-gutter-xl items-start justify-center" style="max-width: 700px">
        <!-- Left side: quantity + price + pay button -->
        <div class="column items-center q-gutter-md">
          <div class="text-subtitle1 text-white" style="opacity: 0.8">
            {{ $t('extra_copies_count_label') }}
          </div>

          <div class="row items-center q-gutter-md">
            <q-btn
              round
              flat
              color="white"
              icon="sym_o_remove"
              size="lg"
              :disable="numCopies <= 1"
              @click="numCopies--"
            />
            <div class="text-h2 text-white text-weight-bold" style="min-width: 80px; text-align: center">
              {{ numCopies }}
            </div>
            <q-btn
              round
              flat
              color="white"
              icon="sym_o_add"
              size="lg"
              @click="numCopies++"
            />
          </div>

          <div class="text-subtitle1 text-white q-mt-sm" style="opacity: 0.8">
            {{ $t('extra_copies_price_label') }}
          </div>
          <div class="text-h3 text-white text-weight-bold">
            {{ formattedPrice }}
          </div>

          <q-btn
            rounded
            no-caps
            color="primary"
            size="lg"
            icon="sym_o_print"
            :label="$t('extra_copies_btn_pay_print')"
            class="q-mt-md"
            @click="payAndPrint"
          />
        </div>

        <!-- Right side: no thanks + timer -->
        <div class="column items-center q-gutter-md" style="min-width: 200px">
          <q-btn
            rounded
            outline
            no-caps
            color="white"
            size="lg"
            icon="sym_o_check"
            :label="$t('extra_copies_btn_no_thanks')"
            @click="dismiss"
          />

          <div class="text-body1 text-white q-mt-md" style="opacity: 0.6">
            {{ $t('extra_copies_auto_close', { seconds: countdown }) }}
          </div>
        </div>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useConfigurationStore } from '../stores/configuration-store'
import { usePaymentStore } from '../stores/payment-store'

const configurationStore = useConfigurationStore()
const paymentStore = usePaymentStore()

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  dismiss: []
  payAndPrint: [numCopies: number]
}>()

const numCopies = ref(1)
const countdown = ref(0)
let countdownInterval: ReturnType<typeof setInterval> | null = null

// --- Config accessors (type-safe via cast) ---
function getPaymentConfig(): Record<string, unknown> {
  const config = configurationStore.configuration as Record<string, unknown>
  return (config?.payment ?? {}) as Record<string, unknown>
}

function getExtraCopiesConfig(): Record<string, unknown> {
  const payment = getPaymentConfig()
  return (payment?.extra_copies ?? {}) as Record<string, unknown>
}

// --- Price calculation (mirrors backend calculate_extra_copies_price) ---
const totalPrice = computed(() => {
  const basePrice = paymentStore.lastAction?.price || 0
  if (basePrice <= 0 || numCopies.value <= 0) return 0

  const ec = getExtraCopiesConfig()
  const pricePercent = (ec?.price_percent as number) || 80
  const bulkPricePercent = (ec?.bulk_price_percent as number) || 60
  const bulkThreshold = (ec?.bulk_threshold as number) || 5
  const bulkAbovePricePercent = (ec?.bulk_above_price_percent as number) || 50

  let total = 0
  for (let i = 1; i <= numCopies.value; i++) {
    if (i === 1) {
      total += basePrice * pricePercent / 100
    } else if (i < bulkThreshold) {
      total += basePrice * bulkPricePercent / 100
    } else {
      total += basePrice * bulkAbovePricePercent / 100
    }
  }

  return Math.round(total * 100) / 100
})

const formattedPrice = computed(() => {
  const currency = (getPaymentConfig()?.currency as string) || 'EUR'
  try {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(totalPrice.value)
  } catch {
    return `${totalPrice.value.toFixed(2)} ${currency}`
  }
})

// --- Countdown timer ---
function startCountdown() {
  const ec = getExtraCopiesConfig()
  const timeout = (ec?.decision_timeout_seconds as number) || 20
  countdown.value = timeout
  numCopies.value = 1

  clearCountdown()
  countdownInterval = setInterval(() => {
    countdown.value--
    if (countdown.value <= 0) {
      clearCountdown()
      dismiss()
    }
  }, 1000)
}

function clearCountdown() {
  if (countdownInterval) {
    clearInterval(countdownInterval)
    countdownInterval = null
  }
}

// Start/stop countdown when visibility changes
watch(() => props.visible, (visible) => {
  if (visible) {
    startCountdown()
  } else {
    clearCountdown()
  }
})

onUnmounted(() => {
  clearCountdown()
})

// --- Actions ---
function dismiss() {
  clearCountdown()
  emit('dismiss')
}

function payAndPrint() {
  clearCountdown()
  emit('payAndPrint', numCopies.value)
}
</script>

<style lang="scss" scoped>
.extra-copies-overlay {
  background: rgba(0, 0, 0, 0.92);
  user-select: none;
}
</style>
