<template>
  <q-dialog :model-value="paymentStore.isActive" persistent maximized transition-show="fade" transition-hide="fade">
    <div class="payment-overlay full-height full-width column justify-center items-center" :class="`payment-state-${paymentStore.state}`">
      <!-- PENDING STATE -->
      <template v-if="paymentStore.isPending">
        <div class="payment-content column items-center q-gutter-lg">
          <!-- Animated arrow pointing to terminal -->
          <div class="payment-arrow-container">
            <q-icon
              :name="arrowIcon"
              size="6em"
              color="white"
              class="payment-arrow-bounce"
            />
          </div>

          <div class="text-h4 text-white text-center text-weight-medium" style="max-width: 600px">
            {{ $t('payment_overlay_pending_title') }}
          </div>

          <div class="text-h3 text-white text-weight-bold q-mt-md">
            {{ paymentStore.formattedAmount }}
          </div>

          <div v-if="paymentStore.description" class="text-h6 text-white text-center" style="opacity: 0.8">
            {{ paymentStore.description }}
          </div>

          <q-btn
            flat
            rounded
            no-caps
            color="white"
            class="q-mt-xl"
            size="lg"
            icon="sym_o_close"
            :label="$t('payment_overlay_btn_cancel')"
            @click="cancelPayment"
          />
        </div>
      </template>

      <!-- SUCCESS STATE -->
      <template v-else-if="paymentStore.isSuccess">
        <div class="payment-content column items-center q-gutter-md">
          <q-icon name="sym_o_check_circle" size="8em" color="positive" class="payment-success-pop" />
          <div class="text-h4 text-white text-weight-medium">{{ $t('payment_overlay_success_title') }}</div>
        </div>
      </template>

      <!-- ERROR / TIMEOUT STATE -->
      <template v-else-if="paymentStore.isError">
        <div class="payment-content column items-center q-gutter-lg">
          <q-icon name="sym_o_error" size="6em" color="negative" />

          <div class="text-h4 text-white text-center text-weight-medium">{{ $t('payment_overlay_error_title') }}</div>

          <div v-if="paymentStore.errorMessage" class="text-body1 text-white text-center" style="opacity: 0.8; max-width: 500px">
            {{ paymentStore.errorMessage }}
          </div>

          <div class="row q-gutter-md q-mt-lg">
            <q-btn
              rounded
              no-caps
              color="primary"
              size="lg"
              icon="sym_o_refresh"
              :label="$t('payment_overlay_btn_retry')"
              @click="retryPayment"
            />
            <q-btn
              flat
              rounded
              no-caps
              color="white"
              size="lg"
              icon="sym_o_close"
              :label="$t('payment_overlay_btn_cancel')"
              @click="dismissPayment"
            />
          </div>

          <!-- Visible countdown timer -->
          <div class="text-body1 text-white q-mt-md" style="opacity: 0.6">
            {{ $t('payment_overlay_error_auto_cancel', { seconds: errorCountdown }) }}
          </div>
        </div>
      </template>

      <!-- CANCELLED STATE -->
      <template v-else-if="paymentStore.isCancelled">
        <div class="payment-content column items-center q-gutter-md">
          <q-icon name="sym_o_cancel" size="6em" color="warning" />
          <div class="text-h5 text-white text-weight-medium">{{ $t('payment_overlay_cancelled_title') }}</div>
        </div>
      </template>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, watch, ref, onUnmounted } from 'vue'
import { usePaymentStore } from '../stores/payment-store'
import { useConfigurationStore } from '../stores/configuration-store'
import { _fetch } from '../util/fetch_api'

const paymentStore = usePaymentStore()
const configurationStore = useConfigurationStore()

const emit = defineEmits<{
  paymentSuccess: []
}>()

// --- Arrow direction based on terminal_position_hint ---
const arrowIcon = computed(() => {
  const config = configurationStore.configuration as Record<string, unknown>
  const payment = (config?.payment ?? {}) as Record<string, unknown>
  const hint = (payment?.terminal_position_hint as string) || 'right'
  const map: Record<string, string> = {
    left: 'sym_o_arrow_back',
    right: 'sym_o_arrow_forward',
    top: 'sym_o_arrow_upward',
    bottom: 'sym_o_arrow_downward',
  }
  return map[hint] || 'sym_o_arrow_forward'
})

// --- Error countdown timer ---
const errorCountdown = ref(0)
let errorTimerInterval: ReturnType<typeof setInterval> | null = null

function startErrorTimer() {
  const config = configurationStore.configuration as Record<string, unknown>
  const payment = (config?.payment ?? {}) as Record<string, unknown>
  const timeout = (payment?.error_retry_timeout_seconds as number) || 30
  errorCountdown.value = timeout

  errorTimerInterval = setInterval(() => {
    errorCountdown.value--
    if (errorCountdown.value <= 0) {
      clearErrorTimer()
      dismissPayment()
    }
  }, 1000)
}

function clearErrorTimer() {
  if (errorTimerInterval) {
    clearInterval(errorTimerInterval)
    errorTimerInterval = null
  }
}

// --- Watch state transitions ---
watch(
  () => paymentStore.state,
  (newState) => {
    // Start error countdown when entering error/timeout state
    if (newState === 'error' || newState === 'timeout') {
      startErrorTimer()
    } else {
      clearErrorTimer()
    }

    // Auto-dismiss success after 2.5 seconds
    if (newState === 'success') {
      setTimeout(() => {
        emit('paymentSuccess')
        paymentStore.reset()
      }, 2500)
    }

    // Auto-dismiss cancelled after 1.5 seconds
    if (newState === 'cancelled') {
      setTimeout(() => {
        paymentStore.reset()
      }, 1500)
    }
  },
)

onUnmounted(() => {
  clearErrorTimer()
})

// --- Actions ---
async function cancelPayment() {
  try {
    await _fetch('/api/payment/cancel', { method: 'POST' })
  } catch (e) {
    console.error('Failed to cancel payment', e)
  }
}

async function retryPayment() {
  clearErrorTimer()

  const ctx = paymentStore.pendingContext
  if (!ctx) {
    dismissPayment()
    return
  }

  // Re-initiate the same payment
  try {
    const response = await _fetch('/api/payment/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action_type: ctx.action.replace('actions/', ''),
        action_index: ctx.configIndex,
        payment_type: ctx.paymentType,
        num_copies: ctx.numCopies,
      }),
    })

    if (!response.ok) {
      const err = await response.json()
      console.error('Retry payment failed:', err)
      paymentStore.updateFromSse({
        state: 'error',
        error_code: 'RETRY_FAILED',
        error_message: err.detail || 'Retry failed',
      })
    }
  } catch (e) {
    console.error('Retry payment error:', e)
  }
}

function dismissPayment() {
  clearErrorTimer()
  paymentStore.reset()
}
</script>

<style lang="scss" scoped>
.payment-overlay {
  background: rgba(0, 0, 0, 0.92);
  user-select: none;
}

// Bouncing arrow animation
.payment-arrow-bounce {
  animation: bounceArrow 1.5s ease-in-out infinite;
}

@keyframes bounceArrow {
  0%,
  100% {
    transform: translateX(0);
  }
  50% {
    transform: translateX(20px);
  }
}

// Success checkmark pop animation
.payment-success-pop {
  animation: popIn 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

@keyframes popIn {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
</style>
