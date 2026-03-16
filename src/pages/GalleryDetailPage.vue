<template>
  <q-layout view="hhh Lpr ffr" @click="headercountdowntimer = false">
    <div v-if="currentMediaitem" class="fixed-full">
      <!-- v-if above is guard to hide all content that would fail if no currentMediaitem is avail -->
      <q-header class="bg-primary text-white">
        <HeaderCountdownTimer
          v-if="headercountdowntimer"
          :duration="configurationStore.configuration.uisettings.AUTOCLOSE_NEW_ITEM_ARRIVED"
          @trigger-timeout="$router.push({ path: '/' })"
        ></HeaderCountdownTimer>
        <HeaderProcessing v-if="displayIndeterminateProgressbar"></HeaderProcessing>
      </q-header>

      <q-drawer v-if="showFilter" id="gallery-drawer-filters" v-model="rightDrawerOpen" class="q-pa-sm" side="right" overlay elevated>
        <DrawerFilter
          v-if="rightDrawerOpen"
          :id="currentMediaitem.id"
          :available-filter="available_filter"
          @trigger-apply-filter="doApplyFilter"
        ></DrawerFilter>
      </q-drawer>

      <q-page-container class="q-pa-none galleryimagedetail full-height">
        <q-page class="full-height">
          <template v-if="itemPresenterMode">
            <MediaItemPreviewViewer :item="currentMediaitem" style="user-select: none" />
          </template>
          <template v-else>
            <PageCarouselView
              :mediaitem-id="currentMediaitem.id"
              :sliced-images="mediacollectionStore.collection"
              @trigger-changed-item="onCarouselTransition"
              @click="rightDrawerOpen = false"
            />
          </template>

          <q-page-sticky position="top-right" class="q-ma-lg" v-if="configurationStore.configuration.uisettings.gallery_show_qrcode">
            <PageQrCode
              :urls="qrShareUrls"
              :text-above="configurationStore.configuration.uisettings.qrcode_text_above"
              :text-below="configurationStore.configuration.uisettings.qrcode_text_below"
              :linkQrCodes="configurationStore.configuration.uisettings.qrcode_link_codes"
            />
          </q-page-sticky>

          <PageToolbar
            :item="currentMediaitem"
            :show-filter="configurationStore.configuration.uisettings.gallery_show_filter"
            :enable-filter="filterEnabled(currentMediaitem.media_type)"
            :show-share="
              configurationStore.configuration.uisettings.gallery_show_shareprint && configurationStore.configuration.share.sharing_enabled
            "
            :share-buttons="shareButtons"
            :show-delete="props.itemPresenterMode || configurationStore.configuration.uisettings.gallery_show_delete"
            :show-download="configurationStore.configuration.uisettings.gallery_show_download"
            :image_number="currentMediaitemNumber"
            :images_total="mediacollectionStore.collection_number_of_items"
            @trigger-toggle-display-filter="rightDrawerOpen = !rightDrawerOpen"
            @trigger-delete-mediaitem="doDeleteItem"
            @trigger-share-action="doShareAction"
          ></PageToolbar>

          <q-dialog v-model="showDialogShareActionWithParameters">
            <PageShareParameters
              :parameters="configurationStore.configuration.share.actions[shareActionWithParametersConfigIndex].processing.parameters"
              :parameters_dialog_caption="
                configurationStore.configuration.share.actions[shareActionWithParametersConfigIndex].processing.parameters_dialog_caption
              "
              :parameters_dialog_action_icon="
                configurationStore.configuration.share.actions[shareActionWithParametersConfigIndex].processing.parameters_dialog_action_icon
              "
              :parameters_dialog_action_label="
                configurationStore.configuration.share.actions[shareActionWithParametersConfigIndex].processing.parameters_dialog_action_label
              "
              :config_index="shareActionWithParametersConfigIndex"
              @trigger-share-action-with-parameters="doShareActionWithParameters"
            >
            </PageShareParameters>
          </q-dialog>
          <!-- Payment overlay for Variant B (payment before print) and extra copies -->
          <PaymentOverlay @payment-success="onPaymentSuccess" />

          <!-- Extra copies overlay (shown after successful print) -->
          <ExtraCopiesOverlay
            :visible="showExtraCopiesOverlay"
            @dismiss="onExtraCopiesDismiss"
            @pay-and-print="onExtraCopiesPayAndPrint"
          />
        </q-page>
      </q-page-container>
    </div>
    <div v-else>
      <!-- usually not visible but if page is called with wrong id or the page was not closed after an item is deleted -->
      <ItemNotAvailableError />
    </div>
  </q-layout>
</template>

<script setup lang="ts">
import { useConfigurationStore } from '../stores/configuration-store'
import { useMediacollectionStore } from '../stores/mediacollection-store'
import { usePaymentStore } from '../stores/payment-store'
import { ref, onBeforeMount, computed, onMounted, watch } from 'vue'
import { default as PageShareParameters } from '../components/mediaviewer/PageShareParameters.vue'
import { default as PageToolbar } from '../components/mediaviewer/PageToolbar.vue'
import { default as HeaderCountdownTimer } from '../components/mediaviewer/HeaderCountdownTimer.vue'
import { default as HeaderProcessing } from '../components/mediaviewer/HeaderProcessing.vue'
import { default as DrawerFilter } from '../components/mediaviewer/DrawerFilter.vue'
import { default as PageQrCode } from '../components/mediaviewer/PageQrCode.vue'
import { default as PageCarouselView } from '../components/mediaviewer/PageCarouselView.vue'
import ItemNotAvailableError from '../components/ItemNotAvailableError.vue'
import PaymentOverlay from '../components/PaymentOverlay.vue'
import ExtraCopiesOverlay from '../components/ExtraCopiesOverlay.vue'
import { useRouter, useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { type ShareSchema } from '../components/ShareTriggerButtons.vue'
import { remoteProcedureCall, _fetch } from '../util/fetch_api.js'
import { watchDebounced } from '@vueuse/core'
import { default as MediaItemPreviewViewer } from '../components/MediaItemPreviewViewer.vue'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const configurationStore = useConfigurationStore()
const mediacollectionStore = useMediacollectionStore()
const paymentStore = usePaymentStore()
const selectedMediaitemId = ref('')
const rightDrawerOpen = ref(false)
const headercountdowntimer = ref(false) // likely not used here, move to newitempresenter and approval...
const displayIndeterminateProgressbar = ref(false)
const showDialogShareActionWithParameters = ref(false)
const shareActionWithParametersConfigIndex = ref(0)
const available_filter = ref([])
const showExtraCopiesOverlay = ref(false)
const qrShareUrls = ref([])
const props = defineProps<{
  startTimer: boolean
  itemPresenterMode?: boolean
}>()

onBeforeMount(() => {
  selectedMediaitemId.value = route.params.id as string
  getAvailableFilter()
})
watch(route, (to) => {
  selectedMediaitemId.value = to.params.id as string
})
onMounted(() => {
  headercountdowntimer.value = props.startTimer
})
const onCarouselTransition = (newMediaitemId: string) => {
  selectedMediaitemId.value = newMediaitemId
}

const currentMediaitem = computed(() => {
  return getMediaitemById(selectedMediaitemId.value)
})

watchDebounced(
  selectedMediaitemId,
  async () => {
    try {
      const response = await _fetch(`/api/share/download/${selectedMediaitemId.value}`)
      if (!response.ok) {
        throw `Error: ${response.status} ${response.statusText}`
      }
      qrShareUrls.value = await response.json()
      console.log(qrShareUrls.value)
    } catch (error) {
      console.warn(error)
    }
  },

  { debounce: 600 },
)

const currentMediaitemNumber = computed(() => {
  return mediacollectionStore.collection.findIndex((mediaitem) => mediaitem.id == selectedMediaitemId.value) + 1
})
const showFilter = computed(() => {
  return configurationStore.configuration.uisettings.gallery_show_filter && filterEnabled(currentMediaitem.value.media_type)
})
const shareButtons = computed(() => {
  const result: ShareSchema[] = []

  const share_config = configurationStore.configuration.share.actions
  share_config.forEach((action, index: number) => {
    const trigger: ShareSchema = {
      config_index: index,
      handles_images_only: action.handles_images_only,
      show_button: action.trigger.ui_trigger.show_button,
      title: action.trigger.ui_trigger.title,
      icon: action.trigger.ui_trigger.icon,
    }

    result.push(trigger)
  })

  return result
})
const getMediaitemById = (id: string) => {
  return mediacollectionStore.collection.find((mediaitem) => mediaitem.id == id)
}

const filterEnabled = (media_type: string) => {
  return ['image'].includes(media_type)
}

const getAvailableFilter = async () => {
  try {
    const response = await _fetch('/api/filter/')

    available_filter.value = await response.json()
    console.log(available_filter.value)
  } catch (error) {
    console.warn(error)
  }
}
const doApplyFilter = (id: string, filter: string) => {
  displayIndeterminateProgressbar.value = true
  fetch(`/api/filter/${id}?filter=${filter}`, { method: 'PATCH' })
    .then((response) => {
      if (!response.ok) {
        throw new Error('Server returned ' + response.status)
      }

      displayIndeterminateProgressbar.value = false
    })
    .catch((err) => {
      console.error(err)
      displayIndeterminateProgressbar.value = false
    })
}
const doDeleteItem = (id: string) => {
  selectedMediaitemId.value = undefined
  mediacollectionStore.deleteItem(id)
  router.back()
}
const doShareAction = async (config_index: number) => {
  console.log('doShareAction', selectedMediaitemId.value, config_index)

  // Check if payment is required (Variant B: payment before print)
  const config = configurationStore.configuration as Record<string, unknown>
  const paymentConfig = (config?.payment ?? {}) as Record<string, unknown>

  if (paymentConfig?.enabled && !paymentConfig?.payment_before_capture) {
    const lastAction = paymentStore.lastAction
    if (lastAction && lastAction.price > 0) {
      // Payment required before printing – initiate payment
      paymentStore.setPendingShare(selectedMediaitemId.value, config_index)
      paymentStore.setPendingContext({
        action: `actions/${lastAction.actionType}`,
        configIndex: lastAction.actionIndex,
        paymentType: 'initial',
        numCopies: 1,
      })

      try {
        const response = await _fetch('/api/payment/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action_type: lastAction.actionType,
            action_index: lastAction.actionIndex,
            payment_type: 'initial',
            num_copies: 1,
          }),
        })

        if (!response.ok) {
          const err = await response.json()
          console.error('Payment initiation failed:', err)
          paymentStore.reset()
        }
      } catch (e) {
        console.error('Payment initiation error:', e)
        paymentStore.reset()
      }

      return // Wait for payment success
    }
  }

  // No payment required – proceed with share directly
  await proceedWithShare(config_index)
}

const proceedWithShare = async (config_index: number) => {
  const askUserForInput = configurationStore.configuration.share.actions[config_index].processing.ask_user_for_parameter_input
  if (askUserForInput) {
    shareActionWithParametersConfigIndex.value = config_index
    showDialogShareActionWithParameters.value = true
  } else {
    try {
      const response = await _fetch(`/api/share/actions/${selectedMediaitemId.value}/${config_index}`, { method: 'POST' })
      if (response.ok) {
        maybeShowExtraCopies(config_index)
      }
    } catch (e) {
      console.error('Share failed:', e)
    }
  }
}

const proceedWithShareCopies = async (config_index: number, copies: number) => {
  // Send share request with copies parameter
  try {
    const response = await _fetch(`/api/share/actions/${selectedMediaitemId.value}/${config_index}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copies: String(copies) }),
    })
    if (response.ok) {
      // After extra copies print, offer again
      maybeShowExtraCopies(config_index)
    }
  } catch (e) {
    console.error('Share copies failed:', e)
  }
}

const maybeShowExtraCopies = (config_index: number) => {
  const config = configurationStore.configuration as Record<string, unknown>
  const paymentConfig = (config?.payment ?? {}) as Record<string, unknown>
  const extraCopies = (paymentConfig?.extra_copies ?? {}) as Record<string, unknown>

  if (paymentConfig?.enabled && extraCopies?.enabled && paymentStore.lastAction && paymentStore.lastAction.price > 0) {
    // Remember which share config index to use for extra copies
    paymentStore.setPendingShare(selectedMediaitemId.value, config_index)
    showExtraCopiesOverlay.value = true
  }
}

const onPaymentSuccess = () => {
  const shareConfigIndex = paymentStore.pendingShareConfigIndex
  const pendingCtx = paymentStore.pendingContext

  if (pendingCtx?.paymentType === 'extra_copies' && shareConfigIndex !== null) {
    // Extra copies payment succeeded – print the copies
    proceedWithShareCopies(shareConfigIndex, pendingCtx.numCopies)
  } else if (shareConfigIndex !== null) {
    // Variant B initial payment succeeded – proceed with first print
    proceedWithShare(shareConfigIndex)
  }
}

const onExtraCopiesDismiss = () => {
  showExtraCopiesOverlay.value = false
}

const onExtraCopiesPayAndPrint = async (numCopies: number) => {
  showExtraCopiesOverlay.value = false

  const lastAction = paymentStore.lastAction
  const shareConfigIndex = paymentStore.pendingShareConfigIndex
  if (!lastAction || shareConfigIndex === null) return

  // Set context for extra copies payment
  paymentStore.setPendingContext({
    action: `actions/${lastAction.actionType}`,
    configIndex: lastAction.actionIndex,
    paymentType: 'extra_copies',
    numCopies: numCopies,
  })

  // Initiate extra copies payment
  try {
    const response = await _fetch('/api/payment/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action_type: lastAction.actionType,
        action_index: lastAction.actionIndex,
        payment_type: 'extra_copies',
        num_copies: numCopies,
      }),
    })

    if (!response.ok) {
      const err = await response.json()
      console.error('Extra copies payment failed:', err)
      paymentStore.reset()
    }
  } catch (e) {
    console.error('Extra copies payment error:', e)
    paymentStore.reset()
  }
}

const doShareActionWithParameters = async (config_index: number, input_data: unknown) => {
  console.warn(selectedMediaitemId.value, config_index, input_data)
  console.log(JSON.stringify(input_data))
  try {
    const response = await _fetch(`/api/share/actions/${selectedMediaitemId.value}/${config_index}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input_data),
    })
    console.log(response)
    if (!response.ok) {
      throw `Error: ${response.status} ${response.statusText}`
    }
  } catch (error) {
    console.error(error)
    $q.notify({
      message: error,
      caption: 'Request Error!',
      color: 'negative',
    })
  }
}
</script>
