import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { SoundSettings } from './SoundSettings.jsx'
import { ComboBadge } from './ComboBadge.jsx'
import { getSoundSettings } from '../services/gameSounds.js'

it('adjusts effects separately from Combo, keeps streaks visible and supports a silent volume', () => {
  const { container } = render(<><SoundSettings /><ComboBadge combo={5} /></>)
  // jsdom exposes the element but doesn't implement native modal methods.
  const dialog = container.querySelector('dialog')
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  const button = name => screen.getByRole('button', { name })
  fireEvent.click(button('Sound settings'))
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
  expect(getSoundSettings()).toEqual({ enabled: false, volume: 55, combo: false })
  fireEvent.click(button('Close sound settings'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
