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
  shiftMonth
}
