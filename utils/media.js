const remote = require('./remote')

function persist(tempPath) {
  return new Promise((resolve) => {
    if (!tempPath) {
      resolve('')
      return
    }
    wx.getFileSystemManager().saveFile({
      tempFilePath: tempPath,
      success: (res) => resolve(res.savedFilePath),
      fail: () => resolve(tempPath)
    })
  })
}

function readAsBase64(filePath) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: (res) => resolve(res.data),
      fail: reject
    })
  })
}

function guessMime(path) {
  const lower = String(path || '').toLowerCase()
  if (lower.indexOf('.png') >= 0) return 'image/png'
  if (lower.indexOf('.webp') >= 0) return 'image/webp'
  if (lower.indexOf('.gif') >= 0) return 'image/gif'
  return 'image/jpeg'
}

/** 选图并上传到服务端，返回可访问 url；失败时回落本地路径（仅离线） */
async function chooseAndUpload(folder) {
  const tempPath = await new Promise((resolve, reject) => {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file) {
          reject(new Error('empty'))
          return
        }
        resolve(file.tempFilePath)
      },
      fail: reject
    })
  })
  if (!remote.enabled()) return persist(tempPath)
  const base64 = await readAsBase64(tempPath)
  const mime = guessMime(tempPath)
  const up = await remote.uploadImageBase64({
    data: `data:${mime};base64,${base64}`,
    filename: `upload.${mime === 'image/png' ? 'png' : 'jpg'}`,
    mime,
    folder: folder || 'avatars'
  })
  if (!up.ok || !(up.data && up.data.url)) {
    throw new Error(up.message || '上传失败')
  }
  return up.data.url
}

function chooseImage() {
  return chooseAndUpload('misc')
}

async function uploadLocalPath(filePath, folder) {
  if (!filePath) return ''
  if (!remote.enabled()) return persist(filePath)
  if (/^https?:\/\//i.test(filePath) || filePath.indexOf('/api/media') >= 0) return filePath
  const base64 = await readAsBase64(filePath)
  const mime = guessMime(filePath)
  const up = await remote.uploadImageBase64({
    data: `data:${mime};base64,${base64}`,
    filename: `avatar.${mime === 'image/png' ? 'png' : 'jpg'}`,
    mime,
    folder: folder || 'avatars'
  })
  if (!up.ok || !(up.data && up.data.url)) throw new Error(up.message || '上传失败')
  return up.data.url
}

function saveToAlbum(filePath) {
  return new Promise((resolve, reject) => {
    wx.saveImageToPhotosAlbum({
      filePath,
      success: resolve,
      fail: (err) => {
        if (err && /auth deny|authorize/.test(err.errMsg || '')) {
          wx.showModal({
            title: '需要相册权限',
            content: '保存祝福卡片时，要允许写入相册。',
            confirmText: '去设置',
            success: (res) => {
              if (res.confirm) wx.openSetting()
            }
          })
        }
        reject(err)
      }
    })
  })
}

module.exports = { persist, chooseImage, chooseAndUpload, uploadLocalPath, saveToAlbum }
