import busySource from '../../src/app/components/ui/BusyButton.vue?raw'
import skeletonSource from '../../src/app/components/ui/Skeleton.vue?raw'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BusyButton from '../../src/app/components/ui/BusyButton.vue'
import Skeleton from '../../src/app/components/ui/Skeleton.vue'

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
