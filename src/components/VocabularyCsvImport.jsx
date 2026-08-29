import { useId, useRef, useState } from 'react'
import { FileUp, Loader2, X } from 'lucide-react'
import {
  VOCABULARY_CSV_HEADERS,
  parseVocabularyCsv,
} from '../domain/vocabularyCsv.js'

const readFileText = (file) => {
  if (typeof file?.text === 'function') return file.text()

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('The selected file could not be read.'))
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsText(file, 'UTF-8')
  })
}

const formatImportError = (error) => {
  const rowLabel = Number.isFinite(error?.row) ? `Row ${error.row}: ` : ''
  return `${rowLabel}${error?.message || 'Invalid CSV data.'}`
}

export const VocabularyCsvImport = ({ language, onImport }) => {
  const inputId = useId()
  const inputRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [status, setStatus] = useState(null)
  const [isReading, setIsReading] = useState(false)
  const [isImporting, setIsImporting] = useState(false)

  const resetInput = () => {
    if (inputRef.current) inputRef.current.value = ''
  }

  const clearPreview = () => {
    setPreview(null)
    setStatus(null)
    resetInput()
  }

  const selectFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setIsReading(true)
    setPreview(null)
    setStatus(null)

    try {
      if (!file.name.toLowerCase().endsWith('.csv')) {
        throw new Error('Choose a file with the .csv extension.')
      }

      const result = parseVocabularyCsv(await readFileText(file), { language })
      setPreview({
        errors: result.errors,
        fileName: file.name,
        items: result.items,
      })
    } catch (error) {
      setStatus({ kind: 'error', message: error?.message || 'The CSV file could not be read.' })
    } finally {
      setIsReading(false)
      resetInput()
    }
  }

  const confirmImport = async () => {
    if (!preview || preview.errors.length > 0 || preview.items.length === 0 || isImporting) return

    setIsImporting(true)
    setStatus(null)
    try {
      const accepted = await onImport(preview.items)
      if (accepted === false) {
        throw new Error('The import could not be saved right now. Please try again.')
      }
      const importedCount = preview.items.length
      setPreview(null)
      setStatus({
        kind: 'success',
        message: `Imported ${importedCount} ${importedCount === 1 ? 'word' : 'words'}.`,
      })
    } catch (error) {
      setStatus({ kind: 'error', message: error?.message || 'The import could not be completed.' })
    } finally {
      setIsImporting(false)
    }
  }

  const hasBlockingErrors = Boolean(preview?.errors.length)

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-700">Import the current vocabulary format</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            CSV columns: {VOCABULARY_CSV_HEADERS.join(', ')}
          </p>
        </div>
        <label
          htmlFor={inputId}
          aria-disabled={isReading || isImporting}
          className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50 ${(isReading || isImporting) ? 'pointer-events-none opacity-60' : ''}`}
        >
          {isReading
            ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            : <FileUp aria-hidden="true" className="h-4 w-4" />}
          {isReading ? 'Reading…' : 'Import CSV'}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          disabled={isReading || isImporting}
          onChange={event => void selectFile(event)}
          className="sr-only"
        />
      </div>

      {preview && (
        <div className={`mt-2 rounded-lg border p-3 text-sm ${hasBlockingErrors ? 'border-red-200 bg-red-50 text-red-800' : 'border-indigo-200 bg-indigo-50 text-indigo-900'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="break-all font-bold">{preview.fileName}</p>
              <p className="mt-1">
                {hasBlockingErrors
                  ? `Nothing imported. Fix ${preview.errors.length} ${preview.errors.length === 1 ? 'issue' : 'issues'} and choose the file again.`
                  : `${preview.items.length} valid ${preview.items.length === 1 ? 'word' : 'words'} ready to import.`}
              </p>
            </div>
            <button type="button" aria-label="Cancel CSV import" onClick={clearPreview} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/70">
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          {hasBlockingErrors && (
            <ul role="alert" className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {preview.errors.slice(0, 5).map((error, index) => (
                <li key={`${error.row ?? 'file'}-${index}`}>{formatImportError(error)}</li>
              ))}
              {preview.errors.length > 5 && <li>{preview.errors.length - 5} more issues…</li>}
            </ul>
          )}

          {!hasBlockingErrors && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => void confirmImport()} disabled={isImporting} className="min-h-11 flex-1 rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white disabled:cursor-wait disabled:opacity-60">
                {isImporting ? 'Importing…' : 'Confirm import'}
              </button>
              <button type="button" onClick={clearPreview} disabled={isImporting} className="min-h-11 rounded-lg bg-white px-4 py-2 font-bold text-slate-600 disabled:opacity-60">Cancel</button>
            </div>
          )}
        </div>
      )}

      {status && (
        <p role={status.kind === 'error' ? 'alert' : 'status'} className={`mt-2 text-xs font-bold ${status.kind === 'error' ? 'text-red-700' : 'text-green-700'}`}>
          {status.message}
        </p>
      )}
    </div>
  )
}
