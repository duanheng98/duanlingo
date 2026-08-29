import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { VocabularyCsvImport } from './VocabularyCsvImport.jsx'

const makeCsvFile = (contents, name = 'vocabulary.csv') => {
  const file = new File([contents], name, { type: 'text/csv' })
  Object.defineProperty(file, 'text', {
    configurable: true,
    value: vi.fn().mockResolvedValue(contents),
  })
  return file
}

describe('VocabularyCsvImport', () => {
  it('shows the existing vocabulary column format', () => {
    render(<VocabularyCsvImport language="German" onImport={vi.fn()} />)

    expect(screen.getByText('CSV columns: german, english, partOfSpeech, example')).toBeInTheDocument()
    expect(screen.getByLabelText('Import CSV')).toHaveAttribute('accept', '.csv,text/csv')
  })

  it('previews a valid file and imports it only after confirmation', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn().mockResolvedValue(true)
    render(<VocabularyCsvImport language="German" onImport={onImport} />)
    const file = makeCsvFile([
      'german,english,partOfSpeech,example',
      '"der Hund",dog,noun,"Der Hund bellt."',
      'lernen,"to learn",verb,"Ich lerne Deutsch."',
    ].join('\n'))

    await user.upload(screen.getByLabelText('Import CSV'), file)

    expect(await screen.findByText('2 valid words ready to import.')).toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Confirm import' }))

    await waitFor(() => expect(onImport).toHaveBeenCalledOnce())
    expect(onImport.mock.calls[0][0]).toEqual([
      expect.objectContaining({
        article: 'der',
        english: 'dog',
        example: 'Der Hund bellt.',
        german: 'der Hund',
        grammaticalGender: 'masculine',
        partOfSpeech: 'noun',
      }),
      expect.objectContaining({
        english: 'to learn',
        example: 'Ich lerne Deutsch.',
        german: 'lernen',
        partOfSpeech: 'verb',
      }),
    ])
    expect(await screen.findByRole('status')).toHaveTextContent('Imported 2 words.')
  })

  it('blocks the entire import and reports row numbers when a row is invalid', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn()
    render(<VocabularyCsvImport language="German" onImport={onImport} />)
    const file = makeCsvFile([
      'german,english,partOfSpeech,example',
      'lernen,to learn,verb,Ich lerne Deutsch.',
      'Hund,dog,noun,Der Hund bellt.',
    ].join('\n'))

    await user.upload(screen.getByLabelText('Import CSV'), file)

    expect(await screen.findByText(/Nothing imported\. Fix 1 issue/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Row 3:')
    expect(screen.getByRole('alert')).toHaveTextContent('German nouns must start with der, die, or das.')
    expect(screen.queryByRole('button', { name: 'Confirm import' })).not.toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('allows the same file to be selected again after a failed read', async () => {
    const onImport = vi.fn()
    render(<VocabularyCsvImport language="German" onImport={onImport} />)
    const input = screen.getByLabelText('Import CSV')
    const wrongFile = makeCsvFile('not csv', 'vocabulary.txt')

    fireEvent.change(input, { target: { files: [wrongFile] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a file with the .csv extension.')
    expect(input).toHaveValue('')

    fireEvent.change(input, { target: { files: [wrongFile] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a file with the .csv extension.')
    expect(onImport).not.toHaveBeenCalled()
  })

  it('keeps the preview open when the app rejects the batch save', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn().mockResolvedValue(false)
    render(<VocabularyCsvImport language="German" onImport={onImport} />)
    const file = makeCsvFile([
      'german,english,partOfSpeech,example',
      'lernen,to learn,verb,Ich lerne Deutsch.',
    ].join('\n'))

    await user.upload(screen.getByLabelText('Import CSV'), file)
    await user.click(await screen.findByRole('button', { name: 'Confirm import' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The import could not be saved right now.')
    expect(screen.getByText('1 valid word ready to import.')).toBeInTheDocument()
  })
})
