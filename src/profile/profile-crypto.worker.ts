import {
  decryptProfileFile,
  encryptProfileFile,
  ProfileFileError,
  type ProfileFileErrorCode,
} from './profile-file'
import type {
  ProfileCryptoRequest,
  ProfileCryptoResponse,
} from './profile-crypto-messages'

const workerScope = self as typeof self & {
  postMessage: (message: ProfileCryptoResponse, transfer?: Transferable[]) => void
}

workerScope.addEventListener(
  'message',
  (event: MessageEvent<ProfileCryptoRequest>) => {
    void processRequest(event.data)
  },
)

async function processRequest(request: ProfileCryptoRequest) {
  try {
    if (request.type === 'encrypt') {
      const ciphertext = await encryptProfileFile(
        request.values,
        request.passphrase,
      )
      const buffer = new ArrayBuffer(ciphertext.byteLength)
      new Uint8Array(buffer).set(ciphertext)
      const response: ProfileCryptoResponse = {
        operationId: request.operationId,
        ok: true,
        type: 'encrypted',
        ciphertext: buffer,
      }
      workerScope.postMessage(response, [buffer])
      return
    }

    const values = await decryptProfileFile(
      new Uint8Array(request.ciphertext),
      request.passphrase,
    )
    const response: ProfileCryptoResponse = {
      operationId: request.operationId,
      ok: true,
      type: 'decrypted',
      values,
    }
    workerScope.postMessage(response)
  } catch (error) {
    const code: ProfileFileErrorCode =
      error instanceof ProfileFileError ? error.code : 'operation-failed'
    workerScope.postMessage({
      operationId: request.operationId,
      ok: false,
      code,
    } satisfies ProfileCryptoResponse)
  }
}
