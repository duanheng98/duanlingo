import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SoundSettings } from './SoundSettings.jsx'
import { ComboBadge } from './ComboBadge.jsx'
import { DefenseMusicControl } from './DefenseMusicControl.jsx'
import { getSoundSettings, updateSoundSettings } from '../services/gameSounds.js'

const defaults = getSoundSettings()
afterEach(() => {
  act(() => updateSoundSettings(defaults))
})

const button = name => screen.getByRole('button', { name })
const openSettings = () => {
  const { container, unmount } = render(<><SoundSettings /><ComboBadge combo={5} /></>)
  // jsdom exposes the element but doesn't implement native modal methods.
  const dialog = container.querySelector('dialog')
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  fireEvent.click(button('Sound settings'))
  return unmount
}

it('adjusts effects separately from Combo, keeps streaks visible and supports a silent volume', () => {
  openSettings()
  const slider = screen.getByRole('slider', { name: 'Effects volume' })
  expect(slider).toHaveValue('40')
  fireEvent.change(slider, { target: { value: '0' } })
  expect(button('Preview sound')).toBeDisabled()
  fireEvent.change(slider, { target: { value: '55' } })
  expect(button('Preview sound')).toBeEnabled()
  fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }))
  expect(slider).toBeDisabled()
  expect(button('Preview sound')).toBeDisabled()
  expect(screen.getByText('5 Combo')).toHaveClass('combo-pop')
  fireEvent.click(screen.getByRole('switch', { name: 'Combo effects' }))
  expect(screen.getByText('5 Combo')).not.toHaveClass('combo-pop')
  expect(getSoundSettings()).toMatchObject({ enabled: false, volume: 55, combo: false })
  fireEvent.click(button('Close sound settings'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('shares music settings with the pause menu and keeps effects independently adjustable', () => {
  const unmount = openSettings()
  const toggle = () => screen.getByRole('switch', { name: 'Battle music' })
  const volume = () => screen.getByRole('slider', { name: 'Music volume' })
  expect(screen.getByText('Word Defense only')).toBeInTheDocument()
  expect(toggle()).toBeChecked()
  expect(volume()).toHaveValue('30')
  fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }))
  expect(toggle()).toBeChecked()
  expect(volume()).toBeEnabled()
  fireEvent.change(volume(), { target: { value: '17' } })
  fireEvent.click(toggle())
  expect(volume()).toBeDisabled()
  unmount()

  render(<DefenseMusicControl compact />)
  expect(toggle()).not.toBeChecked()
  expect(volume()).toBeDisabled()
  expect(volume()).toHaveValue('17')
  fireEvent.click(toggle())
  expect(volume()).toBeEnabled()
  fireEvent.change(volume(), { target: { value: '0' } })
  expect(volume()).toHaveAttribute('aria-valuetext', '0%')
  expect(getSoundSettings()).toMatchObject({ music: true, musicVolume: 0, enabled: false, volume: 40 })
})
