import { defineStore, acceptHMRUpdate } from 'pinia'

export type PaymentState = 'idle' | 'pending' | 'success' | 'error' | 'cancelled' | 'timeout'

export interface PendingPaymentContext {
  /** The action string to call after successful payment, e.g. "actions/image" */
  action: string
  /** Action config index */
  configIndex: number
  /** "initial" or "extra_copies" */
  paymentType: 'initial' | 'extra_copies'
  /** Number of extra copies (only relevant for extra_copies) */
  numCopies: number
}

export interface LastActionInfo {
  /** Action type, e.g. "image", "collage" */
  actionType: string
  /** Action config index */
  actionIndex: number
  /** Price of this action */
  price: number
  /** Product name for payment terminal */
  productName: string
}

export const usePaymentStore = defineStore('payment-store', {
  state: () => ({
    state: 'idle' as PaymentState,
    amount: 0,
    currency: 'EUR',
    description: '',
    errorCode: '',
    errorMessage: '',
    checkoutId: '',
    transactionId: '',

    /** Context about what to do after payment succeeds */
    pendingContext: null as PendingPaymentContext | null,

    /** Info about the last triggered action (used by Variant B to know the price at print time) */
    lastAction: null as LastActionInfo | null,

    /** The share config_index and mediaitem_id to call after Variant B payment succeeds */
    pendingShareConfigIndex: null as number | null,
    pendingShareMediaitemId: null as string | null,
  }),
  actions: {
    /** Called when SSE PaymentState event is received */
    updateFromSse(data: {
      state: PaymentState
      amount?: number
      currency?: string
      description?: string
      error_code?: string
      error_message?: string
      checkout_id?: string
      transaction_id?: string
    }) {
      this.state = data.state
      if (data.amount !== undefined) this.amount = data.amount
      if (data.currency !== undefined) this.currency = data.currency
      if (data.description !== undefined) this.description = data.description
      if (data.error_code !== undefined) this.errorCode = data.error_code
      if (data.error_message !== undefined) this.errorMessage = data.error_message
      if (data.checkout_id !== undefined) this.checkoutId = data.checkout_id
      if (data.transaction_id !== undefined) this.transactionId = data.transaction_id
    },

    /** Set context for the pending payment (what to do on success) */
    setPendingContext(context: PendingPaymentContext) {
      this.pendingContext = context
    },

    /** Remember the last triggered action (so Variant B knows the price at print time) */
    setLastAction(info: LastActionInfo) {
      this.lastAction = info
    },

    /** Store which share action to execute after Variant B payment succeeds */
    setPendingShare(mediaitemId: string, configIndex: number) {
      this.pendingShareMediaitemId = mediaitemId
      this.pendingShareConfigIndex = configIndex
    },

    /** Reset everything back to idle */
    reset() {
      this.state = 'idle'
      this.amount = 0
      this.currency = 'EUR'
      this.description = ''
      this.errorCode = ''
      this.errorMessage = ''
      this.checkoutId = ''
      this.transactionId = ''
      this.pendingContext = null
      this.pendingShareConfigIndex = null
      this.pendingShareMediaitemId = null
      // Note: lastAction is NOT reset here – it persists across payment cycles
    },
  },
  getters: {
    isActive: (state) => state.state !== 'idle',
    isPending: (state) => state.state === 'pending',
    isSuccess: (state) => state.state === 'success',
    isError: (state) => state.state === 'error' || state.state === 'timeout',
    isCancelled: (state) => state.state === 'cancelled',

    /** Formatted amount string, e.g. "3,00 €" */
    formattedAmount: (state) => {
      try {
        return new Intl.NumberFormat('de-DE', { style: 'currency', currency: state.currency }).format(state.amount)
      } catch {
        return `${state.amount.toFixed(2)} ${state.currency}`
      }
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(usePaymentStore, import.meta.hot))
}
