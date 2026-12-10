const { Solar, HolidayUtil } = require('./lunar.js')

function pad(n) {
  return String(n).padStart(2, '0')
}

function ymd(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function parseYmd(value) {
  const [y, m, d] = String(value).split('-').map(Number)
  return new Date(y, m - 1, d)
}

function holidayOf(year, month, day) {
  const holiday = HolidayUtil.getHoliday(year, month, day)
  if (!holiday) return { name: '', mark: '' }
  const name = holiday.getName()
  return { name, mark: holiday.isWork() ? '班' : '休' }
}

function describe(date) {
  const solar = Solar.fromDate(date instanceof Date ? date : parseYmd(date))
  const lunar = solar.getLunar()
  const festivals = []
  ;(solar.getFestivals() || []).forEach((item) => festivals.push(item))
  ;(lunar.getFestivals() || []).forEach((item) => festivals.push(item))
  const jieqi = lunar.getJieQi() || ''
  const lunarDay = lunar.getDayInChinese()
  const lunarMonth = `${lunar.getMonthInChinese()}月`
  let sub = lunarDay
  let subKind = 'lunar'
  if (jieqi) {
    sub = jieqi
    subKind = 'term'
  } else if (festivals.length) {
    sub = festivals[0]
    subKind = 'festival'
  } else if (lunarDay === '初一') {
    sub = lunarMonth
    subKind = 'month'
  }
  const holiday = holidayOf(solar.getYear(), solar.getMonth(), solar.getDay())
  const prev = lunar.getPrevJieQi(true)
  return {
    key: solar.toYmd(),
    year: solar.getYear(),
    month: solar.getMonth(),
    day: solar.getDay(),
    week: `周${solar.getWeekInChinese()}`,
    lunarMonth,
    lunarDay,
    lunarText: `${lunarMonth}${lunarDay}`,
    jieqi,
    termName: prev ? prev.getName() : '',
    festivals,
    sub,
    subKind,
    holiday: holiday.name,
    mark: holiday.mark
  }
}

function today() {
  return describe(new Date())
}

function monthGrid(year, month) {
  const first = new Date(year, month - 1, 1)
  const lead = first.getDay()
  const count = new Date(year, month, 0).getDate()
  const cells = []
  for (let i = 0; i < lead; i += 1) {
    const date = new Date(year, month - 1, 1 - (lead - i))
    cells.push(Object.assign({ inMonth: false }, describe(date)))
  }
  for (let day = 1; day <= count; day += 1) {
    cells.push(Object.assign({ inMonth: true }, describe(new Date(year, month - 1, day))))
  }
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1]
    const date = parseYmd(last.key)
    date.setDate(date.getDate() + 1)
    cells.push(Object.assign({ inMonth: false }, describe(date)))
  }
  return cells
}

function daysUntil(value) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = parseYmd(value)
  target.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function upcomingHolidays(count) {
  const { HolidayUtil } = require('./lunar.js')
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const seen = {}
  const list = []
  for (let i = 0; i < 420 && list.length < count; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    const holiday = HolidayUtil.getHoliday(date.getFullYear(), date.getMonth() + 1, date.getDate())
    if (!holiday || holiday.isWork()) continue
    const target = holiday.getTarget()
    if (!target || seen[target]) continue
    const targetDate = parseYmd(target)
    targetDate.setHours(0, 0, 0, 0)
    if (targetDate < start) continue
    seen[target] = true
    const days = Math.round((targetDate.getTime() - start.getTime()) / 86400000)
    list.push({
      id: `holiday_${target}`,
      title: holiday.getName(),
      date: target,
      days,
      kind: 'holiday'
    })
  }
  return list
}

function abbreviate(text) {
  const line = String(text || '').split('\n').map((part) => part.trim()).filter(Boolean)[0] || '待办'
  const chars = Array.from(line)
  return chars.length > 8 ? `${chars.slice(0, 8).join('')}…` : line
}

function minuteRemain(remindAt) {
  const target = new Date(String(remindAt).replace(/-/g, '/')).getTime()
  const diff = target - Date.now()
  const total = Math.floor(Math.abs(diff) / 60000)
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total % 1440) / 60)
  const mins = total % 60
  const parts = []
  if (days) parts.push(`${days}天`)
  if (hours) parts.push(`${hours}时`)
  parts.push(`${mins}分`)
  return {
    label: diff >= 0 ? '还有' : '已经',
    value: parts.join(''),
    unit: '',
    past: diff < 0,
    sort: target
  }
}

const COUNTDOWN_KEEP_MS = 8 * 60 * 60 * 1000

function memoCountdowns(notes) {
  const now = Date.now()
  const holidays = upcomingHolidays(2).map((item) => ({
    id: item.id,
    title: item.title,
    kind: 'holiday',
    label: item.days > 0 ? '还有' : '就是今天',
    value: String(Math.abs(item.days)),
    unit: '天',
    past: false,
    sort: parseYmd(item.date).getTime()
  }))
  const tasks = []
  notes.forEach((note) => {
    ;(note.items || []).forEach((row) => {
      if (!row.remindAt || row.done || row.countOff) return
      const remain = minuteRemain(row.remindAt)
      if (now - remain.sort > COUNTDOWN_KEEP_MS) return
      tasks.push({
        id: `${note.id}_${row.id}`,
        noteId: note.id,
        itemId: row.id,
        title: abbreviate(row.text),
        kind: 'memo',
        label: remain.label,
        value: remain.value,
        unit: remain.unit,
        past: remain.past,
        sort: remain.sort
      })
    })
  })
  return holidays.concat(tasks).sort((a, b) => {
    if (a.past !== b.past) return a.past ? 1 : -1
    return a.past ? b.sort - a.sort : a.sort - b.sort
  })
}

function shiftMonth(year, month, delta) {
  const date = new Date(year, month - 1 + delta, 1)
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

module.exports = {
  ymd,
  parseYmd,
  describe,
  today,
  monthGrid,
  shiftMonth,
  daysUntil,
  upcomingHolidays,
  memoCountdowns
}
