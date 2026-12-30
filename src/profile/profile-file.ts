import { Decrypter, Encrypter } from 'age-encryption'
import { z } from 'zod'
import { ProfileValuesSchema } from '../domain/schema'

export const PROFILE_FILE_FORMAT = 'kagazmukt-profile'
export const PROFILE_FILE_VERSION = 1
export const MAX_ENCRYPTED_PROFILE_FILE_BYTES = 128 * 1024
export const MAX_PROFILE_FILE_PLAINTEXT_BYTES = 16 * 1024
export const MIN_NEW_PROFILE_PASSPHRASE_LENGTH = 20
export const MAX_PROFILE_PASSPHRASE_LENGTH = 1024
const MAX_PROFILE_FILE_HEADER_BYTES = 16 * 1024
const PROFILE_FILE_SCRYPT_WORK_FACTOR = 18

const ProfileFilePayloadSchema = z
  .object({
    format: z.literal(PROFILE_FILE_FORMAT),
    version: z.literal(PROFILE_FILE_VERSION),
    values: ProfileValuesSchema,
  })
  .strict()

export type ProfileFileValues = z.infer<typeof ProfileValuesSchema>

export type ProfileFileErrorCode =
  | 'file-too-large'
  | 'unsupported-file'
  | 'unsupported-version'
  | 'decrypt-failed'
  | 'invalid-profile'
  | 'operation-failed'

export class ProfileFileError extends Error {
  constructor(readonly code: ProfileFileErrorCode) {
    super(code)
    this.name = 'ProfileFileError'
  }
}

function fail(code: ProfileFileErrorCode): never {
  throw new ProfileFileError(code)
}

function readHeaderLine(
  ciphertext: Uint8Array,
  offset: number,
): { line: string; nextOffset: number } {
  const end = ciphertext.indexOf(0x0a, offset)
  if (end < 0 || end - offset > MAX_PROFILE_FILE_HEADER_BYTES) {
    return fail('unsupported-file')
  }

  let line = ''
  for (let index = offset; index < end; index += 1) {
    const byte = ciphertext[index]
    if (byte === undefined || byte > 0x7f) {
      return fail('unsupported-file')
    }
    line += String.fromCharCode(byte)
  }

  return { line, nextOffset: end + 1 }
}

function validatePassphraseFileHeader(ciphertext: Uint8Array): number {
  if (
    ciphertext.byteLength > MAX_ENCRYPTED_PROFILE_FILE_BYTES
  ) {
    return fail('file-too-large')
  }

  const version = readHeaderLine(ciphertext, 0)
  const stanza = readHeaderLine(ciphertext, version.nextOffset)
  const wrappedKey = readHeaderLine(ciphertext, stanza.nextOffset)
  const mac = readHeaderLine(ciphertext, wrappedKey.nextOffset)
  const headerSize = mac.nextOffset

  if (
    headerSize > MAX_PROFILE_FILE_HEADER_BYTES ||
    version.line !== 'age-encryption.org/v1' ||
    !new RegExp(
      `^-> scrypt [A-Za-z0-9+/]{22} ${PROFILE_FILE_SCRYPT_WORK_FACTOR}$`,
    ).test(stanza.line) ||
    !/^[A-Za-z0-9+/]{43}$/.test(wrappedKey.line) ||
    !/^--- [A-Za-z0-9+/]{43}$/.test(mac.line) ||
    ciphertext.byteLength < headerSize + 32
  ) {
    return fail('unsupported-file')
  }

  return headerSize
}

export function parseProfileFilePayload(input: unknown): ProfileFileValues {
  if (
    typeof input === 'object' &&
    input !== null &&
    'format' in input &&
    input.format === PROFILE_FILE_FORMAT &&
    'version' in input &&
    input.version !== PROFILE_FILE_VERSION
  ) {
    return fail('unsupported-version')
  }

  const parsed = ProfileFilePayloadSchema.safeParse(input)
  if (!parsed.success) {
    return fail('invalid-profile')
  }
  return parsed.data.values
}

export function encodeProfileFilePayload(valuesInput: unknown): Uint8Array {
  const values = ProfileValuesSchema.safeParse(valuesInput)
  if (!values.success) {
    return fail('invalid-profile')
  }

  const payload = ProfileFilePayloadSchema.parse({
    format: PROFILE_FILE_FORMAT,
    version: PROFILE_FILE_VERSION,
    values: values.data,
  })
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  if (plaintext.byteLength > MAX_PROFILE_FILE_PLAINTEXT_BYTES) {
    return fail('invalid-profile')
  }
  return plaintext
}

export function decodeProfileFilePayload(
  plaintext: Uint8Array,
): ProfileFileValues {
  if (plaintext.byteLength > MAX_PROFILE_FILE_PLAINTEXT_BYTES) {
    return fail('invalid-profile')
  }

  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext))
  } catch {
    return fail('invalid-profile')
  }
  return parseProfileFilePayload(input)
}

export async function encryptProfileFile(
  valuesInput: unknown,
  passphrase: string,
): Promise<Uint8Array> {
  const plaintext = encodeProfileFilePayload(valuesInput)
  const encrypter = new Encrypter()
  encrypter.setPassphrase(passphrase)
  const ciphertext = await encrypter.encrypt(plaintext)
  if (ciphertext.byteLength > MAX_ENCRYPTED_PROFILE_FILE_BYTES) {
    return fail('file-too-large')
  }
  return ciphertext
}

export async function decryptProfileFile(
  ciphertext: Uint8Array,
  passphrase: string,
): Promise<ProfileFileValues> {
  validatePassphraseFileHeader(ciphertext)

  const decrypter = new Decrypter()
  decrypter.addPassphrase(passphrase)

  let plaintext: Uint8Array
  try {
    plaintext = await decrypter.decrypt(ciphertext)
  } catch {
    return fail('decrypt-failed')
  }

  return decodeProfileFilePayload(plaintext)
}
