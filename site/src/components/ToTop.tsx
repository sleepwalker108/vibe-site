'use client'

// Кнопка «Нагору» в підвалі: плавно прокручує на початок сторінки.
// Фокус клавіатури теж переходить нагору — на логотип у шапці (перший пункт після «Перейти до основного вмісту»):
// інакше сторінка прокручувалась, а фокус лишався в підвалі, і наступне натискання Tab знову кидало вниз.
// preventScroll — щоб перехід фокусу не перервав плавну прокрутку.
export const ToTop = ({ label }: { label: string }) => (
  <button
    type="button"
    className="to-top"
    onClick={() => {
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
      document.querySelector<HTMLElement>('.topbar .brand')?.focus({ preventScroll: true })
    }}
  >
    {label}
  </button>
)
