/**
 * 文章富文本：对齐星河后台 Quill + HTML 源码双模式。
 * - 普通排版走可视化
 * - 完整 H5 / 复杂 HTML 走源码，避免 Quill 拆坏结构、避免 HTML 被二次转义
 */
(() => {
  const richEditors = {}
  const richEditorMeta = {}

  function toast(msg) {
    const el = document.getElementById('appErr')
    if (el) el.textContent = String(msg || '')
  }

  function isFullHtmlDocument(html) {
    const v = String(html || '').trim()
    if (!v) return false
    if (/<!DOCTYPE\s+html/i.test(v) || /<html[\s>]/i.test(v)) return true
    if (/<style[\s>]/i.test(v) && /<\/style>/i.test(v) && v.length > 600) return true
    if (/<head[\s>]/i.test(v) && /<body[\s>]/i.test(v)) return true
    return false
  }

  function isVisualRichContent(html) {
    const raw = String(html || '').trim()
    if (!raw) return true
    if (isFullHtmlDocument(raw)) return false
    if (/<\/?(style|script|link|meta|html|head|body)[\s>]/i.test(raw)) return false
    const leftover = raw
      .replace(
        /<\/?(?:p|div|br|img|span|strong|em|b|i|u|s|a|ul|ol|li|h[1-6]|blockquote|font|sub|sup)(?:\s[^>]*)?\/?>/gi,
        ' '
      )
      .replace(/&[a-z#0-9]+;/gi, ' ')
      .trim()
    return !/<[a-z][\s\S]*>/i.test(leftover)
  }

  function shouldOpenRichEditorInSource(html) {
    const raw = String(html || '').trim()
    if (!raw) return false
    if (isFullHtmlDocument(raw)) return true
    if (/<\/?(style|script|link|meta|html|head|body)[\s>]/i.test(raw)) return true
    if (isVisualRichContent(raw)) return false
    return true
  }

  function extractEditableHtmlFromSource(raw) {
    let html = String(raw || '').trim()
    if (!html) return ''
    if (isFullHtmlDocument(html)) {
      const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
      if (bodyMatch && bodyMatch[1]) html = bodyMatch[1].trim()
      else {
        html = html
          .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
          .replace(/<\/?html[^>]*>/gi, '')
          .replace(/<head[\s\S]*?<\/head>/gi, '')
          .replace(/<\/?body[^>]*>/gi, '')
          .trim()
      }
    }
    html = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(`<div id="ldd-rich-root">${html}</div>`, 'text/html')
        const root = doc.getElementById('ldd-rich-root')
        if (root) {
          root.querySelectorAll('script, style, link, meta, iframe, object, embed').forEach((node) => node.remove())
          html = root.innerHTML.trim()
        }
      } catch (_) {}
    }
    if (!html || html === '<br>') return '<p><br></p>'
    return html
  }

  function ensureRichSourceWrap(editorId, host) {
    let meta = richEditorMeta[editorId]
    if (meta && meta.sourceWrap && meta.sourceEl) return meta
    const wrap = document.createElement('div')
    wrap.className = 'rich-source-wrap'
    wrap.style.display = 'none'
    const ta = document.createElement('textarea')
    ta.spellcheck = false
    ta.placeholder = '在此粘贴或编辑 HTML 源码（支持完整 H5）。小程序 web-view 将按源码渲染，不转义。'
    const hint = document.createElement('div')
    hint.className = 'rich-source-hint'
    hint.textContent = 'HTML 源码模式：可粘贴完整页面。需要改文字/图片时点「可视化」（完整 H5 切换会提取正文）。'
    const actions = document.createElement('div')
    actions.className = 'rich-source-actions'
    const visualBtn = document.createElement('button')
    visualBtn.type = 'button'
    visualBtn.className = 'rich-source-visual-btn'
    visualBtn.textContent = '切换到可视化编辑'
    visualBtn.addEventListener('click', () => switchRichEditorToVisual(editorId, { confirmFullHtml: true }))
    actions.appendChild(visualBtn)
    wrap.appendChild(ta)
    wrap.appendChild(actions)
    wrap.appendChild(hint)
    host.insertAdjacentElement('afterend', wrap)
    meta = {
      sourceMode: false,
      sourceWrap: wrap,
      sourceEl: ta,
      rawPreferred: false,
      modeBar: (meta && meta.modeBar) || null
    }
    richEditorMeta[editorId] = meta
    return meta
  }

  function ensureRichModeBar(editorId, host) {
    let meta = richEditorMeta[editorId] || (richEditorMeta[editorId] = {})
    if (meta.modeBar && document.body.contains(meta.modeBar)) return meta.modeBar
    const bar = document.createElement('div')
    bar.className = 'rich-mode-bar'
    bar.innerHTML = `
      <div class="rich-mode-toggle" role="tablist">
        <button type="button" class="rich-mode-btn" data-mode="visual">可视化</button>
        <button type="button" class="rich-mode-btn" data-mode="source">HTML 源码</button>
      </div>
      <button type="button" class="rich-mode-copy">复制 HTML</button>`
    bar.querySelector('[data-mode="visual"]').addEventListener('click', (ev) => {
      ev.preventDefault()
      switchRichEditorToVisual(editorId, { confirmFullHtml: true })
    })
    bar.querySelector('[data-mode="source"]').addEventListener('click', (ev) => {
      ev.preventDefault()
      setRichEditorSourceMode(editorId, true)
    })
    bar.querySelector('.rich-mode-copy').addEventListener('click', (ev) => {
      ev.preventDefault()
      const html = getRichEditorHtml(editorId)
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(html).then(() => toast('HTML 已复制')).catch(() => toast('复制失败'))
      } else toast('请手动复制源码')
    })
    const toolbar = host.previousElementSibling && host.previousElementSibling.classList.contains('ql-toolbar')
      ? host.previousElementSibling
      : null
    if (toolbar) toolbar.insertAdjacentElement('afterend', bar)
    else host.insertAdjacentElement('beforebegin', bar)
    meta.modeBar = bar
    richEditorMeta[editorId] = meta
    return bar
  }

  function syncRichEditorModeButtons(editorId) {
    const meta = richEditorMeta[editorId]
    const inSource = !!(meta && meta.sourceMode)
    const bar = meta && meta.modeBar
    if (!bar) return
    bar.querySelectorAll('.rich-mode-btn').forEach((btn) => {
      const mode = btn.getAttribute('data-mode')
      btn.classList.toggle('is-active', inSource ? mode === 'source' : mode === 'visual')
    })
  }

  function switchRichEditorToVisual(editorId, options = {}) {
    const host = document.getElementById(editorId)
    const quill = richEditors[editorId]
    if (!host || !quill) return
    const meta = ensureRichSourceWrap(editorId, host)
    const raw = String((meta.sourceEl && meta.sourceEl.value) || '').trim()
    if (!meta.sourceMode) {
      syncRichEditorModeButtons(editorId)
      return
    }
    if (isFullHtmlDocument(raw) && options.confirmFullHtml !== false) {
      const ok = window.confirm(
        '当前为完整 HTML 页面源码。切换到可视化会提取正文文字与图片，复杂版式可能丢失。\n\n确定切换吗？'
      )
      if (!ok) {
        syncRichEditorModeButtons(editorId)
        return
      }
    }
    const fragment = extractEditableHtmlFromSource(raw)
    meta.rawPreferred = false
    meta.sourceMode = false
    meta.sourceWrap.style.display = 'none'
    host.classList.remove('rich-host-hidden')
    host.style.display = ''
    syncRichEditorModeButtons(editorId)
    meta.sourceEl.value = fragment
    quill.setText('')
    quill.clipboard.dangerouslyPasteHTML(0, fragment || '<p><br></p>')
  }

  function setRichEditorSourceMode(editorId, enabled) {
    const host = document.getElementById(editorId)
    const quill = richEditors[editorId]
    if (!host || !quill) return
    const meta = ensureRichSourceWrap(editorId, host)
    if (!enabled) {
      switchRichEditorToVisual(editorId, { confirmFullHtml: isFullHtmlDocument(meta.sourceEl.value || '') })
      return
    }
    if (meta.sourceMode) {
      syncRichEditorModeButtons(editorId)
      try { meta.sourceEl.focus() } catch (_) {}
      return
    }
    const existing = String(meta.sourceEl.value || '').trim()
    const keepExisting = (meta.rawPreferred && existing) || isFullHtmlDocument(existing)
    if (!keepExisting) {
      const fromQuill = quill.root.innerHTML || ''
      meta.sourceEl.value = fromQuill.includes('【已保存完整 HTML 源码】')
        ? existing
        : fromQuill === '<p><br></p>'
          ? ''
          : fromQuill
    }
    meta.sourceMode = true
    if (isFullHtmlDocument(meta.sourceEl.value)) meta.rawPreferred = true
    host.classList.add('rich-host-hidden')
    host.style.display = 'none'
    meta.sourceWrap.style.display = 'block'
    syncRichEditorModeButtons(editorId)
    try {
      meta.sourceEl.focus()
      const len = meta.sourceEl.value.length
      meta.sourceEl.setSelectionRange(len, len)
    } catch (_) {}
  }

  function getRichEditorHtml(editorId) {
    const meta = richEditorMeta[editorId]
    const rawFromSource = String((meta && meta.sourceEl && meta.sourceEl.value) || '').trim()
    if (rawFromSource && (meta.sourceMode || meta.rawPreferred || isFullHtmlDocument(rawFromSource))) {
      return rawFromSource
    }
    const editor = richEditors[editorId]
    if (!editor) return rawFromSource || ''
    const html = editor.root.innerHTML || ''
    if (html.includes('【已保存完整 HTML 源码】') && rawFromSource) return rawFromSource
    return html === '<p><br></p>' ? '' : html
  }

  function destroyRichEditor(editorId) {
    const host = document.getElementById(editorId)
    const meta = richEditorMeta[editorId]
    if (meta && meta.modeBar) meta.modeBar.remove()
    if (meta && meta.sourceWrap) meta.sourceWrap.remove()
    delete richEditorMeta[editorId]
    if (!host) {
      delete richEditors[editorId]
      return
    }
    let prev = host.previousElementSibling
    while (prev && (prev.classList.contains('ql-toolbar') || prev.classList.contains('rich-mode-bar'))) {
      const remove = prev
      prev = prev.previousElementSibling
      remove.remove()
    }
    host.className = ''
    host.removeAttribute('style')
    host.innerHTML = ''
    delete richEditors[editorId]
  }

  async function uploadImageViaAdmin() {
    const api = window.lddAdminApi
    if (!api || !api.uploadImage) throw new Error('上传不可用')
    return api.uploadImage('articles')
  }

  function initRichEditor(editorId, html, options = {}) {
    const host = document.getElementById(editorId)
    if (!host) return null
    if (typeof Quill === 'undefined') {
      toast('富文本组件未加载，请刷新页面')
      return null
    }
    destroyRichEditor(editorId)
    const quill = new Quill(host, {
      theme: 'snow',
      placeholder: options.placeholder || '输入正文，或切换到 HTML 源码粘贴完整页面',
      modules: {
        toolbar: {
          container: [
            [{ header: [1, 2, 3, false] }],
            ['bold', 'italic', 'underline', 'strike'],
            [{ color: [] }],
            [{ list: 'ordered' }, { list: 'bullet' }],
            [{ align: [] }],
            ['link', 'image'],
            ['clean']
          ],
          handlers: {
            image() {
              uploadImageViaAdmin()
                .then((res) => {
                  const src = (res && (res.url || res.path)) || ''
                  if (!src) throw new Error('没有图片地址')
                  const meta = richEditorMeta[editorId]
                  const display =
                    window.lddAdminApi && window.lddAdminApi.displayImage
                      ? window.lddAdminApi.displayImage(src)
                      : src
                  if (meta && meta.sourceMode && meta.sourceEl) {
                    const start = Number(meta.sourceEl.selectionStart || 0)
                    const end = Number(meta.sourceEl.selectionEnd || 0)
                    const val = String(meta.sourceEl.value || '')
                    const snip = `<img src="${display}" alt="" style="max-width:100%;height:auto;" />`
                    meta.sourceEl.value = val.slice(0, start) + snip + val.slice(end)
                    return
                  }
                  const range = quill.getSelection(true) || { index: quill.getLength() }
                  quill.insertEmbed(range.index, 'image', display, 'user')
                  quill.setSelection(range.index + 1)
                })
                .catch((err) => toast((err && err.message) || '上传失败'))
            }
          }
        }
      }
    })

    richEditors[editorId] = quill
    ensureRichSourceWrap(editorId, host)
    ensureRichModeBar(editorId, host)

    const initialHtml = String(html || '')
    const meta = richEditorMeta[editorId]
    const openSource = shouldOpenRichEditorInSource(initialHtml)
    if (initialHtml) {
      if (openSource) {
        meta.sourceEl.value = initialHtml
        meta.rawPreferred = isFullHtmlDocument(initialHtml)
        meta.sourceMode = true
        host.classList.add('rich-host-hidden')
        host.style.display = 'none'
        meta.sourceWrap.style.display = 'block'
        quill.setText('')
        quill.clipboard.dangerouslyPasteHTML(
          0,
          '<p>【已保存完整 HTML 源码】请用「HTML 源码」编辑；勿在可视化中改写整页。</p>'
        )
      } else {
        quill.setText('')
        quill.clipboard.dangerouslyPasteHTML(0, extractEditableHtmlFromSource(initialHtml) || '<p><br></p>')
        meta.sourceEl.value = initialHtml
        meta.sourceMode = false
        meta.rawPreferred = false
      }
    }
    syncRichEditorModeButtons(editorId)

    if (meta.sourceEl && !meta._pasteBound) {
      meta._pasteBound = true
      meta.sourceEl.addEventListener('input', () => {
        const raw = String(meta.sourceEl.value || '').trim()
        if (isFullHtmlDocument(raw)) meta.rawPreferred = true
      })
    }
    return quill
  }

  window.LddRichEditor = {
    init: initRichEditor,
    getHtml: getRichEditorHtml,
    destroy: destroyRichEditor,
    isFullHtmlDocument
  }
})()
