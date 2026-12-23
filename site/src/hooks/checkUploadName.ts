// Розширення файлу має відповідати його вмісту: PDF — лише .pdf, картинка — лише .jpg/.png… Payload перевіряє
// тип вмісту, але не назву, і файл «сторінка.html» з PDF усередині потрапляв у медіатеку під такою назвою.
import { APIError, type CollectionBeforeOperationHook } from 'payload'

const IMAGE = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'avif']
const EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': IMAGE,
  'image/png': IMAGE,
  'image/webp': IMAGE,
  'image/gif': IMAGE,
  'image/avif': IMAGE,
  'application/pdf': ['pdf'],
  'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'video/mp4': ['mp4', 'm4v'],
  'video/webm': ['webm'],
}

export const uploadNameProblem = (name: string, mimetype: string): string | null => {
  if (/%(2f|5c|00)|[/\\]/i.test(name)) return 'Назва файлу містить недозволені символи. Перейменуйте файл і завантажте ще раз.'
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const allowed = EXTENSIONS[mimetype.split(';')[0].trim().toLowerCase()]
  // невідомий тип відхилить сам Payload (upload.mimeTypes)
  if (allowed && !allowed.includes(ext)) return `Розширення файлу «.${ext}» не відповідає його вмісту (має бути .${allowed.join(' або .')}).`
  return null
}

export const checkUploadName: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if ((operation === 'create' || operation === 'update') && req.file?.name) {
    const problem = uploadNameProblem(req.file.name, req.file.mimetype || '')
    if (problem) throw new APIError(problem, 400, null, true)
  }
  return args
}
