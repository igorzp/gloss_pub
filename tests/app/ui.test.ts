import busySource from '../../src/app/components/ui/BusyButton.vue?raw'
import skeletonSource from '../../src/app/components/ui/Skeleton.vue?raw'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BusyButton from '../../src/app/components/ui/BusyButton.vue'
import Skeleton from '../../src/app/components/ui/Skeleton.vue'
import flipSource from '../../src/app/components/ui/FlipCard.vue?raw'
import PillGroup from '../../src/app/components/ui/PillGroup.vue'
import NumberStepper from '../../src/app/components/ui/NumberStepper.vue'
import FlipCard from '../../src/app/components/ui/FlipCard.vue'

describe('BusyButton', () => {
  it('shows the idle label and is enabled', () => {
    const w = mount(BusyButton, { props: { busyLabel: 'Saving…' }, slots: { default: 'Save' } })
    expect(w.text()).toBe('Save')
    expect(w.attributes('disabled')).toBeUndefined()
    expect(w.attributes('aria-busy')).toBeUndefined()
  })

  it('shows busyLabel, aria-busy and disabled while busy', () => {
    const w = mount(BusyButton, { props: { busy: true, busyLabel: 'Saving…' }, slots: { default: 'Save' } })
    expect(w.text()).toBe('Saving…')
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.attributes('disabled')).toBeDefined()
    expect(w.find('.spinner').attributes('aria-hidden')).toBe('true')
  })

  it('ignores clicks while busy', async () => {
    const spy = vi.fn()
    const w = mount(BusyButton, { props: { busy: true, busyLabel: 'Saving…' }, attrs: { onClick: spy }, slots: { default: 'Save' } })
    await w.trigger('click')
    await w.trigger('click')
    await w.trigger('click')
    expect(spy).not.toHaveBeenCalled()
  })

  it('passes clicks and attributes through when idle', async () => {
    const spy = vi.fn()
    const w = mount(BusyButton, { props: { busyLabel: 'Saving…' }, attrs: { onClick: spy, 'data-x': '1' }, slots: { default: 'Save' } })
    await w.trigger('click')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(w.attributes('data-x')).toBe('1')
  })

  it('passes type=submit through', () => {
    const w = mount(BusyButton, { props: { busyLabel: 'Saving…', type: 'submit' }, slots: { default: 'Save' } })
    expect(w.attributes('type')).toBe('submit')
    expect(mount(BusyButton, { props: { busyLabel: 'x' } }).attributes('type')).toBe('button')
  })

  it('stops the spinner under reduced motion', () => {
    expect(busySource).toContain('prefers-reduced-motion: reduce')
  })
})

describe('Skeleton', () => {
  it('has role=status and accessible Loading… text', () => {
    const w = mount(Skeleton)
    expect(w.attributes('role')).toBe('status')
    expect(w.find('.sr-only').text()).toBe('Loading…')
    expect(w.findAll('.bar')).toHaveLength(3)
    expect(mount(Skeleton, { props: { lines: 5 } }).findAll('.bar')).toHaveLength(5)
  })

  it('stops pulsing under reduced motion', () => {
    expect(skeletonSource).toContain('prefers-reduced-motion: reduce')
  })
})

describe('PillGroup', () => {
  it('marks the selected pill pressed and emits on click', async () => {
    const w = mount(PillGroup, {
      props: { modelValue: 'a', ariaLabel: 'Pick', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
    })
    expect(w.attributes('role')).toBe('group')
    expect(w.attributes('aria-label')).toBe('Pick')
    const pills = w.findAll('button')
    expect(pills.map((p) => p.attributes('aria-pressed'))).toEqual(['true', 'false'])
    expect(pills[0].attributes('type')).toBe('button')
    await pills[1].trigger('click')
    expect(w.emitted('update:modelValue')).toEqual([['b']])
  })
})

describe('NumberStepper', () => {
  const make = (modelValue: string) => mount(NumberStepper, { props: { modelValue, min: 1, max: 5, name: 'dailyLearning', label: 'new words' } })

  it('+ and − step and clamp', async () => {
    const w = make('3')
    await w.find('button[aria-label="Increase new words"]').trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['4'])
    await w.find('button[aria-label="Decrease new words"]').trigger('click')
    expect(w.emitted('update:modelValue')![1]).toEqual(['2'])

    expect(make('5').find('button[aria-label="Increase new words"]').attributes('disabled')).toBeDefined()
    expect(make('1').find('button[aria-label="Decrease new words"]').attributes('disabled')).toBeDefined()

    const blank = make('abc')
    await blank.find('button[aria-label="Increase new words"]').trigger('click')
    expect(blank.emitted('update:modelValue')![0]).toEqual(['1'])
  })

  it('emits typed input as a string', async () => {
    const w = make('3')
    await w.find('input').setValue('4')
    expect(w.emitted('update:modelValue')![0]).toEqual(['4'])
  })

  it('keeps the input name for forms', () => {
    const w = make('3')
    const input = w.find('input[name="dailyLearning"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('type')).toBe('number')
    expect(input.attributes('inputmode')).toBe('numeric')
    expect(w.find('label').text()).toBe('new words')
  })
})

describe('FlipCard', () => {
  const slots = { front: '<p class="f">front</p>', back: '<p class="b">back</p>' }

  it('renders only the front until flipped', () => {
    const w = mount(FlipCard, { props: { flipped: false }, slots })
    expect(w.find('.f').exists()).toBe(true)
    expect(w.find('.b').exists()).toBe(false)
    expect(w.find('.f').element.closest('[inert]')).toBeNull()
  })

  it('makes the front inert when flipped and shows the back', () => {
    const w = mount(FlipCard, { props: { flipped: true }, slots })
    expect(w.find('.b').exists()).toBe(true)
    const front = w.find('.f').element.closest('[inert]')!
    expect(front).not.toBeNull()
    expect(front.getAttribute('aria-hidden')).toBe('true')
  })

  it('has a reduced-motion override', () => {
    expect(flipSource).toContain('prefers-reduced-motion: reduce')
  })

  it('gives the front its own transform so Firefox hides it when flipped', () => {
    expect(/\.front\s*\{([^}]*)\}/.exec(flipSource)?.[1]).toContain('transform: rotateY(0deg)')
  })
})
