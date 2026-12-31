import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createLocalEmbeddingRequest,
  LOCAL_AI_TIMEOUT_MS,
  LocalEmbeddingResultSchema,
  type LocalEmbeddingResult,
  type LocalEmbeddingWorkerResponse,
} from './local-embedding'
import type { FieldMatchCandidate, MatchFieldMetadata } from './field-matcher'

export interface LocalEmbeddingState {
  phase: 'idle' | 'loading' | 'ready' | 'cancelled' | 'unavailable' | 'error'
  progress: number | null
  message: string
}

interface ActiveRequest {
  requestId: number
  resolve: (result: LocalEmbeddingResult | null) => void
  timeoutId: number
}

const initialState: LocalEmbeddingState = {
  phase: 'idle',
  progress: null,
  message: '',
}

export function useLocalEmbedding() {
  const [state, setState] = useState(initialState)
  const workerRef = useRef<Worker | null>(null)
  const activeRequestRef = useRef<ActiveRequest | null>(null)
  const requestSequenceRef = useRef(0)

  const stop = useCallback(
    (nextState: LocalEmbeddingState = initialState) => {
      const activeRequest = activeRequestRef.current
      if (activeRequest !== null) {
        window.clearTimeout(activeRequest.timeoutId)
        activeRequest.resolve(null)
        activeRequestRef.current = null
      }
      workerRef.current?.terminate()
      workerRef.current = null
      setState(nextState)
    },
    [],
  )

  const cancel = useCallback(() => {
    stop({
      phase: 'cancelled',
      progress: null,
      message: 'On-device matching was cancelled. Rules-only suggestions remain available.',
    })
  }, [stop])

  const reset = useCallback(() => {
    stop()
  }, [stop])

  const run = useCallback(
    (fields: readonly MatchFieldMetadata[], rules: readonly FieldMatchCandidate[]) =>
      new Promise<LocalEmbeddingResult | null>((resolve) => {
        if (activeRequestRef.current !== null) return resolve(null)

        const requestId = requestSequenceRef.current + 1
        requestSequenceRef.current = requestId
        let worker = workerRef.current
        try {
          worker ??= new Worker(
            new URL('./local-embedding.worker.ts', import.meta.url),
            { type: 'module' },
          )
          workerRef.current = worker
        } catch {
          setState({
            phase: 'unavailable',
            progress: null,
            message: 'On-device AI is unavailable in this browser. You can continue with rules-only review.',
          })
          resolve(null)
          return
        }

        const request = createLocalEmbeddingRequest(requestId, fields, rules)
        if (request === null) {
          setState({
            phase: 'ready',
            progress: null,
            message: 'No safe unresolved English labels are eligible for on-device matching.',
          })
          resolve(null)
          return
        }

        const timeoutId = window.setTimeout(() => {
          stop({
            phase: 'error',
            progress: null,
            message: 'On-device matching took too long and was stopped. You can retry or continue with rules only.',
          })
        }, LOCAL_AI_TIMEOUT_MS)
        activeRequestRef.current = { requestId, resolve, timeoutId }
        setState({
          phase: 'loading',
          progress: null,
          message:
            'Loading the local model and CPU runtime (about 39 MB or 37 MiB the first time).',
        })

        worker.onmessage = (event: MessageEvent<LocalEmbeddingWorkerResponse>) => {
          const response = event.data
          if (response.requestId !== requestId) return
          if (response.type === 'progress') {
            setState({
              phase: 'loading',
              progress: response.progress,
              message:
                response.progress === null
                  ? 'Loading the local model and CPU runtime. No values are sent to the model.'
                  : `Loading local model assets: ${response.progress}%.`,
            })
            return
          }

          const activeRequest = activeRequestRef.current
          if (activeRequest === null || activeRequest.requestId !== requestId) {
            return
          }
          window.clearTimeout(activeRequest.timeoutId)
          activeRequestRef.current = null
          if (response.type === 'success') {
            const parsedResult = LocalEmbeddingResultSchema.safeParse(
              response.result,
            )
            if (!parsedResult.success) {
              workerRef.current?.terminate()
              workerRef.current = null
              setState({
                phase: 'error',
                progress: null,
                message: 'The local model returned an invalid result. Retry or continue with rules-only review.',
              })
              activeRequest.resolve(null)
              return
            }
            setState({
              phase: 'ready',
              progress: 100,
              message: 'Local suggestions are ready. Review each label and value; nothing was approved automatically.',
            })
            activeRequest.resolve(parsedResult.data)
            return
          }

          workerRef.current?.terminate()
          workerRef.current = null
          const unavailable =
            response.code === 'assets-missing' ||
            response.code === 'integrity-failed'
          setState({
            phase: unavailable ? 'unavailable' : 'error',
            progress: null,
            message:
              response.code === 'assets-missing'
                ? 'On-device AI is disabled because its local assets are missing. Run npm.cmd run model:prepare, then reload.'
                : response.code === 'integrity-failed'
                  ? 'On-device AI is disabled because a local model or runtime file failed its integrity check. Re-run npm.cmd run model:prepare, then reload.'
                  : 'The local model could not run. Retry or continue with rules-only review.',
          })
          activeRequest.resolve(null)
        }
        worker.onerror = () => {
          stop({
            phase: 'error',
            progress: null,
            message: 'The local model worker failed. Retry or continue with rules-only review.',
          })
        }
        worker.onmessageerror = () => {
          stop({
            phase: 'error',
            progress: null,
            message: 'The local model worker returned an invalid result. Retry or continue with rules-only review.',
          })
        }
        try {
          worker.postMessage(request)
        } catch {
          stop({
            phase: 'error',
            progress: null,
            message: 'The local model request could not be started. Retry or continue with rules-only review.',
          })
        }
      }),
    [stop],
  )

  useEffect(() => () => stop(), [stop])

  return { state, run, cancel, reset }
}
