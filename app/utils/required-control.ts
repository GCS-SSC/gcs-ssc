import BilingualFieldHost from '~/components/Extension/BilingualFieldHost.vue'
import { useBilingualFieldControl } from './bilingual-field-context'
import { Fragment, computed, defineComponent, h, inject, provide, shallowRef, onMounted, onUpdated, nextTick, unref, watch } from 'vue'
import type { Component, ComponentPublicInstance } from 'vue'
import { formFieldInjectionKey } from '@nuxt/ui/composables/useFormField'
import { fieldLabelKey, fieldRequirementKey, formRequirementKey } from './form-requirement-context'

export const booleanAttribute = (value: unknown): boolean => value === '' || value === true || value === 'true'

export const createRequiredControl = <T>(component: T, kind: 'standard' | 'select-menu' | 'segmented' | 'group' | 'range' | 'radio-group' = 'standard', options: { bilingualText?: boolean } = {}): T => defineComponent({
  name: 'RequiredControl',
  inheritAttrs: false,
  props: { required: { type: Boolean, default: undefined }, disabled: { type: Boolean, default: undefined }, readonly: { type: Boolean, default: undefined } },
  setup: (props, { attrs, slots, expose }) => {
    const labelId = inject(fieldLabelKey, undefined)
    const form = inject(formRequirementKey, undefined)
    const formField = inject(formFieldInjectionKey, undefined)
    const inherited = inject(fieldRequirementKey, undefined)
    provide(fieldRequirementKey, computed(() => false))
    const control = shallowRef<ComponentPublicInstance | null>(null)
    const isRequired = computed(() => props.required === undefined ? inherited?.value ?? false : booleanAttribute(props.required))
    const isEnabled = computed(() => !form?.disabled.value && !booleanAttribute(props.disabled) && !booleanAttribute(props.readonly))
    const hasTextBinding = computed(() => {
      if (attrs.type !== undefined && attrs.type !== 'text') return false
      const handlers = attrs['onUpdate:modelValue']
      return typeof handlers === 'function'
        || (Array.isArray(handlers) && handlers.length > 0 && handlers.every(handler => typeof handler === 'function'))
    })
    let bilingualElement: HTMLElement | undefined
    const bilingual = options.bilingualText
      ? useBilingualFieldControl(
          () => typeof attrs.name === 'string' ? attrs.name : formField?.value.name,
          {
            getText: () => {
              const modelValue = attrs.modelValue ?? attrs['model-value']
              return typeof modelValue === 'string' ? modelValue : ''
            },
            isEditable: () => isEnabled.value && hasTextBinding.value
              && (!bilingualElement || (!bilingualElement.matches(':disabled') && !bilingualElement.hasAttribute('readonly'))),
            setText: value => {
              const handlers = attrs['onUpdate:modelValue']
              for (const handler of Array.isArray(handlers) ? handlers : [handlers]) (handler as (value: string) => void)(value)
            }
          }
        )
      : undefined
    const elementOf = (reference: unknown): HTMLElement | undefined => {
      const value = unref(reference) as { $el?: HTMLElement } | HTMLElement | undefined
      return value instanceof HTMLElement ? value : value?.$el instanceof HTMLElement ? value.$el : undefined
    }
    const descriptionIds = () => {
      const explicit = typeof attrs['aria-describedby'] === 'string' ? attrs['aria-describedby'].split(/\s+/) : []
      const context = formField?.value
      const generated = context
        ? (['error', 'hint', 'description', 'help'] as const)
            .filter(key => context[key]).map(key => `${context.ariaId}-${key}`)
        : []
      return [...new Set([...explicit, ...generated])].filter(Boolean).join(' ')
    }
    const isInvalid = () => booleanAttribute(attrs['aria-invalid']) || Boolean(formField?.value.error)
    const updateAccessibility = async () => {
      await nextTick()
      const exposed = control.value as { inputsRef?: unknown[], inputRef?: unknown, textareaRef?: unknown, triggerRef?: unknown, $el?: unknown } | null
      if (!exposed) return
      const targets: HTMLElement[] = []
      if (kind === 'segmented') {
        for (const segment of exposed.inputsRef ?? []) {
          const element = elementOf(segment)
          if (!element || element.getAttribute('role') !== 'spinbutton') continue
          if (isRequired.value && isEnabled.value) element.setAttribute('aria-required', 'true')
          else element.removeAttribute('aria-required')
          targets.push(element)
        }
      } else if (kind === 'group') {
        const root = elementOf(exposed.$el)
        const fieldset = root?.querySelector('fieldset')
        if (fieldset) {
          const label = attrs['aria-labelledby'] ?? (attrs['aria-label'] ? undefined : labelId?.value)
          if (typeof label === 'string') fieldset.setAttribute('aria-labelledby', label)
          else fieldset.removeAttribute('aria-labelledby')
          if (typeof attrs['aria-label'] === 'string') fieldset.setAttribute('aria-label', attrs['aria-label'])
          targets.push(fieldset)
        }
      } else {
        const element = elementOf(exposed.inputRef) ?? elementOf(exposed.textareaRef) ?? elementOf(exposed.triggerRef)
        const root = elementOf(exposed.$el)
        const target = element ?? (root?.matches('input, textarea, [role="combobox"], [role="radiogroup"], [role="checkbox"], [role="switch"]')
          ? root
          : root?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, [role="combobox"], [role="radiogroup"], [role="checkbox"], [role="switch"]'))
        if (target) targets.push(target)
      }
      bilingualElement = options.bilingualText ? targets[0] : undefined
      const descriptions = descriptionIds()
      for (const target of targets) {
        if (descriptions) target.setAttribute('aria-describedby', descriptions)
        else target.removeAttribute('aria-describedby')
        if (attrs['aria-invalid'] !== undefined || formField?.value) target.setAttribute('aria-invalid', String(isInvalid()))
      }
      const root = elementOf(exposed.$el) ?? targets[0]?.parentElement
      if (kind === 'radio-group' && root) {
        const labels = [...root.querySelectorAll<HTMLElement>('[data-slot="label"][for]')]
        for (const radio of root.querySelectorAll<HTMLElement>('[role="radio"][id]')) {
          const label = labels.find(item => item.getAttribute('for') === radio.id)
          if (!label) continue
          const labelledBy = radio.getAttribute('aria-labelledby')
          if (labelledBy && labelledBy !== label.id) continue
          label.id ||= `${radio.id}-label`
          radio.setAttribute('aria-labelledby', label.id)
          radio.removeAttribute('aria-label')
        }
      }
    }
    onMounted(() => {
      void updateAccessibility()
    })
    onUpdated(() => {
      void updateAccessibility()
    })
    watch(descriptionIds, () => {
      void updateAccessibility()
    }, { flush: 'post' })
    watch(isInvalid, () => {
      void updateAccessibility()
    }, { flush: 'post' })
    expose(new Proxy({}, {
      get: (_target, key) => control.value?.[key as keyof ComponentPublicInstance],
      has: (_target, key) => control.value !== null && key in control.value
    }))
    return () => {
      const required = isRequired.value
      const enabled = isEnabled.value
      const fieldName = typeof attrs.name === 'string' ? attrs.name : formField?.value.name
      const contentLanguage = options.bilingualText && (attrs.type === undefined || attrs.type === 'text')
        ? /(?:^|[_.])(en|fr)$/.exec(fieldName ?? '')?.[1]
        : undefined
      const original = h(component as Component, {
        ...attrs,
        ...props,
        'lang': attrs.lang ?? contentLanguage,
        'required': kind !== 'range' && required && enabled,
        'aria-required': kind !== 'segmented' && kind !== 'group' && kind !== 'range' && required && enabled ? 'true' : undefined,
        ...(kind === 'select-menu' ? { 'role': 'combobox', 'aria-label': attrs['aria-label'], 'aria-labelledby': attrs['aria-labelledby'] ?? (attrs['aria-label'] ? undefined : labelId?.value) } : {}),
        ...(kind === 'segmented' || kind === 'group' ? { 'aria-labelledby': attrs['aria-labelledby'] ?? (attrs['aria-label'] ? undefined : labelId?.value) } : {}),
        'ref': control
      }, slots)
      const context = bilingual?.context.value
      const scope = bilingual?.scope?.value
      return options.bilingualText
        ? h(Fragment, [original, context && scope ? h(BilingualFieldHost, { context, scope }) : null])
        : original
    }
  }
}) as unknown as T
