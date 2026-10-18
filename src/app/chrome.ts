import { onUnmounted, reactive, toValue, watch, type MaybeRefOrGetter } from 'vue'

// App chrome state shared between App.vue and the study screens.
export const chrome = reactive({ studying: false })

// Hides the tab bar while `active` is true; always restores it when the caller unmounts.
export function useStudying(active: MaybeRefOrGetter<boolean>): void {
  watch(
    () => toValue(active),
    (value) => {
      chrome.studying = value
    },
    { immediate: true },
  )
  onUnmounted(() => {
    chrome.studying = false
  })
}
