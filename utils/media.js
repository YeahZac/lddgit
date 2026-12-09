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

function chooseImage() {
  return new Promise((resolve, reject) => {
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
        persist(file.tempFilePath).then(resolve)
      },
      fail: reject
    })
  })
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

module.exports = { persist, chooseImage, saveToAlbum }
