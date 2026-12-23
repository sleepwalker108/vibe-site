// Скидання пароля користувача адмінки прямо на сервері (коли вхід заблоковано або пароль невідомий):
//   sudo nartu-task reset-password
// Скрипт спитає пошту і двічі новий пароль (пароль на екрані не видно і в історію команд він не потрапляє).
// Заодно знімає блокування після невдалих спроб і завершує всі сесії цього користувача на всіх пристроях.
import { getPayload } from 'payload'
import config from '../payload.config'
import { passwordProblem } from '../lib/authSecurity'

const stdin = process.stdin

// у терміналі — читаємо посимвольно; інакше (передано через |) — рядками
const lines: string[] = []
let pending: ((s: string) => void) | null = null
let buffered = ''
if (!stdin.isTTY) {
  stdin.setEncoding('utf8')
  stdin.on('data', (d: string) => {
    buffered += d
    const parts = buffered.split(/\r?\n/)
    buffered = parts.pop() || ''
    for (const p of parts) {
      if (pending) { const r = pending; pending = null; r(p) } else lines.push(p)
    }
  })
  stdin.on('end', () => {
    if (buffered) lines.push(buffered)
    buffered = ''
    if (pending) { const r = pending; pending = null; r(lines.shift() ?? '') }
  })
}

const ask = (question: string, hidden = false): Promise<string> =>
  new Promise((resolve) => {
    process.stdout.write(question)
    if (!stdin.isTTY) {
      if (lines.length) return resolve(lines.shift() as string)
      pending = resolve
      return
    }
    let value = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stdout.write('\n')
          return resolve(value)
        }
        if (ch === '\u0003') { process.stdout.write('\nСкасовано.\n'); process.exit(130) } // Ctrl+C
        if (ch === '\u007f' || ch === '\b') {
          if (value) { value = value.slice(0, -1); if (!hidden) process.stdout.write('\b \b') }
          continue
        }
        if (ch < ' ') continue
        value += ch
        process.stdout.write(hidden ? '' : ch)
      }
    }
    stdin.on('data', onData)
  })

const payload = await getPayload({ config: await config })

const { docs: users } = await payload.find({ collection: 'users', limit: 100, depth: 0, overrideAccess: true })
console.log('\nКористувачі адмінки:')
for (const u of users) console.log(`  ${u.email}  (${u.role === 'admin' ? 'адміністратор' : 'редактор'})`)
console.log('')

const email = (await ask('Пошта користувача, якому скинути пароль: ')).trim().toLowerCase()
const user = users.find((u) => String(u.email).toLowerCase() === email)
if (!user) {
  console.log('Такого користувача немає. Нічого не змінено.')
  process.exit(1)
}

let password = ''
for (;;) {
  password = await ask('Новий пароль (символів не видно): ', true)
  if (!password) { console.log('Скасовано. Нічого не змінено.'); process.exit(1) }
  const problem = passwordProblem(password, user.email)
  if (problem) { console.log(problem); continue }
  const again = await ask('Повторіть новий пароль: ', true)
  if (again !== password) { console.log('Паролі не збігаються, спробуйте ще раз.'); continue }
  break
}

await payload.update({
  collection: 'users',
  id: user.id,
  overrideAccess: true,
  data: {
    password,
    // знімаємо блокування після невдалих спроб
    loginAttempts: 0,
    lockUntil: null,
    // виходимо з усіх пристроїв: старі сесії більше не діють
    sessions: [],
  } as any,
})

console.log(`\nГотово: пароль для ${user.email} змінено, блокування знято, усі старі сесії завершено.`)
console.log('Увійдіть в адмінку з новим паролем.')
process.exit(0)
