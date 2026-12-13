/**
 * 首页「今日券」仅对广州、佛山开放（菜市场发券场景）。
 */
const ALLOWED_CITY = ['广州市', '佛山市']

/** 粗略行政区范围，避免无地图 Key 时无法逆地理 */
const CITY_BOXES = [
  { city: '广州市', minLat: 22.75, maxLat: 23.95, minLng: 112.95, maxLng: 114.05 },
  { city: '佛山市', minLat: 22.70, maxLat: 23.55, minLng: 112.55, maxLng: 113.55 }
]

function cityAllowed(city) {
  const name = String(city || '').trim()
  if (!name) return false
  return ALLOWED_CITY.some((item) => name === item || name.indexOf(item.replace(/市$/, '')) === 0)
}

function cityByCoord(latitude, longitude) {
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (!lat || !lng) return ''
  const hit = CITY_BOXES.find(
    (box) => lat >= box.minLat && lat <= box.maxLat && lng >= box.minLng && lng <= box.maxLng
  )
  return hit ? hit.city : ''
}

function readCachedCity() {
  try {
    return String(wx.getStorageSync('ldd_city') || '')
  } catch (_) {
    return ''
  }
}

function writeCachedCity(city) {
  try {
    if (city) wx.setStorageSync('ldd_city', String(city))
  } catch (_) {}
}

function getLocationOnce() {
  return new Promise((resolve, reject) => {
    wx.getLocation({
      type: 'gcj02',
      isHighAccuracy: false,
      success: resolve,
      fail: reject
    })
  })
}

/**
 * 解析是否在广州/佛山：缓存 → 定位坐标 → 必要时选点。
 */
async function resolveCity({ forcePick = false } = {}) {
  if (!forcePick) {
    const cached = readCachedCity()
    if (cityAllowed(cached)) {
      return { ok: true, city: cached, allowed: true, from: 'cache' }
    }
  }

  try {
    const loc = await getLocationOnce()
    const city = cityByCoord(loc.latitude, loc.longitude)
    if (city) {
      writeCachedCity(city)
      return { ok: true, city, allowed: true, from: 'gps' }
    }
    return {
      ok: true,
      city: '',
      allowed: false,
      from: 'gps',
      message: '当前不在广州/佛山，暂不展示今日券'
    }
  } catch (err) {
    return {
      ok: false,
      city: '',
      allowed: false,
      from: 'deny',
      message: '需要定位权限，用于确认广州/佛山菜市场发券'
    }
  }
}

function pickCity() {
  return new Promise((resolve) => {
    wx.chooseLocation({
      success: (res) => {
        const byCoord = cityByCoord(res.latitude, res.longitude)
        const text = `${res.address || ''}${res.name || ''}`
        let city = byCoord
        if (!city) {
          const m = text.match(/(广州市|佛山市)/)
          if (m) city = m[1]
        }
        if (city) writeCachedCity(city)
        resolve({
          ok: !!city,
          city: city || '',
          allowed: cityAllowed(city),
          address: res.address || '',
          from: 'pick'
        })
      },
      fail: () => resolve({ ok: false, city: '', allowed: false, from: 'pick-fail' })
    })
  })
}

module.exports = {
  cityAllowed,
  cityByCoord,
  resolveCity,
  pickCity,
  readCachedCity,
  writeCachedCity,
  ALLOWED_CITY
}
