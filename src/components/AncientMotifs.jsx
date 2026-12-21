import { memo } from 'react'
import { TempleVista } from './TempleVista.jsx'

const marks = [
  'M4 19V2L12 7 4 12M7 10L13 19', 'M8 20V2M2 5L8 11 14 5', 'M8 2L2 11 8 20 14 11Z M8 8V14',
  'M3 19V2L13 8 3 14 M6 16L13 12', 'M3 2L13 19V2 M3 19V10L13 15',
  'M8 20V2L1 8 M8 2L15 8 M3 12L8 16 13 12', 'M13 18L3 11 13 4 M3 4L13 11 3 18',
  'M4 19V2L13 7 4 11 13 15 4 19', 'M2 11L8 3 14 11 8 19Z M1 5L15 17',
  'M8 19V2M2 3L8 9 14 3 M2 12L8 18 14 12',
]

export const Rune = ({ index }) => (
  <svg aria-hidden="true" viewBox="0 0 16 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
    <path d={marks[index % marks.length]} />
  </svg>
)

export const Vista = memo(function Vista() {
  return <div className="temple-vista" aria-hidden="true"><TempleVista /></div>
})

export const Cipher = () => <div className="cipher-dial" aria-hidden="true" />
