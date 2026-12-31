export interface SyntheticPdfOptions {
  pageCount?: number
  widgetCount?: number
  pageRotations?: number[]
  widgetFieldNames?: string[]
  widgetLabels?: string[]
  widgetValues?: Array<string | null>
  includeSignature?: boolean
  includeJavaScript?: boolean
  includeOpenAction?: boolean
  includeAttachment?: boolean
}

export function createSyntheticPdfBytes({
  pageCount = 1,
  widgetCount = 0,
  pageRotations = [],
  widgetFieldNames = [],
  widgetLabels = [],
  widgetValues = [],
  includeSignature = false,
  includeJavaScript = false,
  includeOpenAction = false,
  includeAttachment = false,
}: SyntheticPdfOptions = {}): Uint8Array {
  const objects: string[] = []
  const reserveObject = () => {
    objects.push('')
    return objects.length
  }
  const setObject = (id: number, body: string) => {
    objects[id - 1] = body
  }

  const catalogId = reserveObject()
  const pagesId = reserveObject()
  const fontId = reserveObject()
  const pageIds: number[] = []
  const contentIds: number[] = []
  for (let index = 0; index < pageCount; index += 1) {
    pageIds.push(reserveObject())
    contentIds.push(reserveObject())
  }

  const allWidgetCount =
    Math.max(
      widgetCount,
      widgetFieldNames.length,
      widgetLabels.length,
      widgetValues.length,
    ) + Number(includeSignature)
  const widgetIds = Array.from({ length: allWidgetCount }, reserveObject)
  const javascriptId = includeJavaScript || includeOpenAction
    ? reserveObject()
    : undefined
  const attachmentStreamId = includeAttachment ? reserveObject() : undefined
  const attachmentFileId = includeAttachment ? reserveObject() : undefined

  setObject(fontId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  setObject(
    pagesId,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
  )

  for (let index = 0; index < pageCount; index += 1) {
    const pageId = pageIds[index]
    const contentId = contentIds[index]
    if (pageId === undefined || contentId === undefined) continue
    const pageWidgets = widgetIds.filter(
      (_, widgetIndex) => widgetIndex % pageCount === index,
    )
    const annotations = pageWidgets.length
      ? ` /Annots [${pageWidgets.map((id) => `${id} 0 R`).join(' ')}]`
      : ''
    const content = [
      '0.5 w',
      '72 650 m 540 650 l S',
      '72 590 m 540 590 l S',
      `BT /F1 18 Tf 72 700 Td (Synthetic blank PDF page ${index + 1}) Tj ET`,
    ].join('\n')
    setObject(
      pageId,
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Rotate ${pageRotations[index] ?? 0} /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R${annotations} >>`,
    )
    setObject(
      contentId,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    )
  }

  widgetIds.forEach((widgetId, index) => {
    const pageIndex = index % pageCount
    const pageId = pageIds[pageIndex]
    const isSignature = includeSignature && index === widgetIds.length - 1
    const positionInPage = Math.floor(index / pageCount)
    const left = 72 + (positionInPage % 2) * 250
    const bottom = 610 - Math.floor(positionInPage / 2) * 70
    const fieldName = widgetFieldNames[index] ?? `SyntheticField${index + 1}`
    const label = widgetLabels[index] ?? ''
    const value = widgetValues[index] ?? ''
    const escapedLabel = label.replace(/[\\()]/g, '\\$&')
    const escapedValue = value.replace(/[\\()]/g, '\\$&')
    setObject(
      widgetId,
      `<< /Type /Annot /Subtype /Widget /FT /${isSignature ? 'Sig' : 'Tx'} /T (${fieldName})${label ? ` /TU (${escapedLabel})` : ''}${value ? ` /V (${escapedValue})` : ''} /F 4 /Rect [${left} ${bottom} ${left + 188} ${bottom + 28}] /P ${pageId} 0 R >>`,
    )
    if (label) {
      const contentId = contentIds[pageIndex]
      const originalContent = objects[(contentId ?? 1) - 1] ?? ''
      const textLine = `BT /F1 10 Tf ${left} ${bottom + 35} Td (${escapedLabel}) Tj ET`
      setObject(
        contentId ?? 1,
        originalContent.replace(/endstream$/, `${textLine}\nendstream`),
      )
    }
  })

  const catalogEntries = [`/Type /Catalog /Pages ${pagesId} 0 R`]
  const nameTreeEntries: string[] = []
  if (widgetIds.length > 0) {
    catalogEntries.push(
      `/AcroForm << /Fields [${widgetIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
    )
  }
  if (javascriptId !== undefined) {
    setObject(
      javascriptId,
      '<< /Type /Action /S /JavaScript /JS (1 + 1) >>',
    )
    if (includeOpenAction) {
      catalogEntries.push(`/OpenAction ${javascriptId} 0 R`)
    }
    if (includeJavaScript) {
      nameTreeEntries.push(
        `/JavaScript << /Names [(Synthetic action) ${javascriptId} 0 R] >>`,
      )
    }
  }
  if (
    attachmentStreamId !== undefined &&
    attachmentFileId !== undefined
  ) {
    setObject(
      attachmentStreamId,
      '<< /Type /EmbeddedFile /Length 0 >>\nstream\n\nendstream',
    )
    setObject(
      attachmentFileId,
      `<< /Type /Filespec /F (synthetic.txt) /EF << /F ${attachmentStreamId} 0 R >> >>`,
    )
    nameTreeEntries.push(
      `/EmbeddedFiles << /Names [(synthetic.txt) ${attachmentFileId} 0 R] >>`,
    )
  }
  if (nameTreeEntries.length > 0) {
    catalogEntries.push(`/Names << ${nameTreeEntries.join(' ')} >>`)
  }
  setObject(catalogId, `<< ${catalogEntries.join(' ')} >>`)

  const encoder = new TextEncoder()
  let contents = '%PDF-1.7\n% Synthetic KagazMukt fixture\n'
  const offsets = [0]
  objects.forEach((body, index) => {
    offsets.push(encoder.encode(contents).byteLength)
    contents += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefOffset = encoder.encode(contents).byteLength
  contents += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.slice(1).forEach((offset) => {
    contents += `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  contents += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return encoder.encode(contents)
}

export function createSyntheticPdfFile(
  options: SyntheticPdfOptions = {},
  name = 'synthetic-blank-form.pdf',
): File {
  const bytes = createSyntheticPdfBytes(options)
  const blobBytes = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(blobBytes).set(bytes)
  return new File([blobBytes], name, {
    type: 'application/pdf',
  })
}
