import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, GripVertical, ImagePlus, RotateCw, Star, Trash2, X } from 'lucide-react'
import type { Photo } from '../types'
import { request } from './api'
import { Field, useFlash } from './ui'

type Task = { file: File; id: number; progress: number; preview?: string; error?: string }

function Upload({
  multiple,
  onFile,
  setBusy,
}: {
  multiple?: boolean
  onFile: (p: Photo) => void
  setBusy: (busy: boolean) => void
}) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [drag, setDrag] = useState(false)
  const running = useRef(new Map<number, XMLHttpRequest>())
  const previews = useRef(new Set<string>())
  const counter = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const flash = useFlash()
  const fileDone = useRef(onFile)
  useEffect(() => {
    fileDone.current = onFile
  }, [onFile])
  useEffect(() => {
    const uploads = running.current
    const urls = previews.current
    return () => {
      uploads.forEach((xhr) => xhr.abort())
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])
  const remove = (task: Task) => {
    if (task.preview) {
      URL.revokeObjectURL(task.preview)
      previews.current.delete(task.preview)
    }
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
  }
  const upload = (task: Task) => {
    const update = (patch: Partial<Task>) =>
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...patch } : t)))
    const { file, id } = task
    const data = new FormData()
    data.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/upload')
    xhr.responseType = 'json'
    xhr.timeout = 120000
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) update({ progress: Math.round((e.loaded / e.total) * 100) })
    }
    xhr.onerror = xhr.ontimeout = () => update({ error: 'Ошибка соединения' })
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.id) {
        remove(task)
        fileDone.current(xhr.response)
      } else update({ error: xhr.response?.error || 'Загрузка не удалась' })
    }
    xhr.onloadend = () => {
      running.current.delete(id)
      setBusy(running.current.size > 0)
    }
    running.current.set(id, xhr)
    setBusy(true)
    update({ progress: 0, error: undefined })
    xhr.send(data)
  }
  const add = (files: FileList | null) => {
    if (!files || (!multiple && running.current.size)) return
    for (const file of Array.from(files).slice(0, multiple ? files.length : 1)) {
      if (
        !/\.(jpe?g|png|webp)$/i.test(file.name) ||
        !['image/jpeg', 'image/webp', 'image/png'].includes(file.type)
      ) {
        flash('Поддерживаются только файлы JPEG, WebP и PNG.', true)
        continue
      }
      const preview = URL.createObjectURL(file)
      previews.current.add(preview)
      const task = { id: ++counter.current, file, progress: 0, preview }
      setTasks((prev) => [...prev, task])
      upload(task)
    }
  }
  return (
    <div className="ca-stack">
      <input
        type="file"
        accept="image/jpeg,image/webp,image/png"
        hidden
        ref={input}
        multiple={multiple}
        onChange={(e) => {
          add(e.target.files)
          e.target.value = ''
        }}
      />
      <button
        className={'ca-drop' + (drag ? ' ca-drag' : '')}
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          add(e.dataTransfer.files)
        }}
      >
        <ImagePlus />
        <strong>{multiple ? 'Добавить фотографии' : 'Выбрать изображение'}</strong>
        <small>Нажмите или перетащите {multiple ? 'файлы' : 'файл'}. JPEG, PNG или WebP</small>
      </button>
      {tasks.map((task) => (
        <div key={task.id} className="ca-task">
          <img alt="" src={task.preview} />
          <div>
            {task.file.name}
            {task.error ? (
              <small role="alert" className="ca-invalid">
                {task.error}
              </small>
            ) : (
              <progress max={100} value={task.progress} />
            )}
          </div>
          {task.error && (
            <>
              <button
                type="button"
                className="ca-icon"
                aria-label="Загрузить повторно"
                onClick={() => upload(task)}
              >
                <RotateCw />
              </button>
              <button
                type="button"
                className="ca-icon"
                aria-label="Скрыть ошибку"
                onClick={() => remove(task)}
              >
                <X />
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
export function ImagesEditor({
  images,
  cover,
  multiple,
  onChange,
  onFile,
  setBusy,
}: {
  images: Photo[]
  cover?: string | null
  multiple?: boolean
  onChange: (images: Photo[], cover: string | null) => void
  onFile: (p: Photo) => void
  setBusy: (busy: boolean) => void
}) {
  const dragging = useRef<number | null>(null)
  const update = (group: Photo[], main?: string | null) => {
    const id = main ?? cover
    onChange(
      group.map((p, i) => ({ ...p, sort_order: i + 1 })),
      group.some((p) => p.id === id) ? id! : (group[0]?.id ?? null),
    )
  }
  const reorder = (from: number, to: number) => {
    const next = [...images]
    next.splice(to, 0, next.splice(from, 1)[0])
    update(next)
  }
  const modify = (index: number, patch: Partial<Photo>) =>
    update(images.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  return (
    <div className="ca-stack">
      {images.map((p, i) => (
        <div
          key={p.id}
          className="ca-photo"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (dragging.current !== null) reorder(dragging.current, i)
            dragging.current = null
          }}
        >
          <a href={p.url} target="_blank" rel="noreferrer">
            <img src={p.thumb || p.url} alt={p.alt} />
          </a>
          <div className="ca-stack">
            <Field label="Подпись">
              <input
                value={p.caption}
                maxLength={400}
                onChange={(e) =>
                  modify(i, { caption: e.target.value, alt: p.alt === p.caption ? e.target.value : p.alt })
                }
              />
            </Field>
            <div className="ca-tools">
              {multiple && images.length > 1 && (
                <>
                  <span
                    className="ca-grip"
                    title="Перетащите для сортировки"
                    draggable
                    onDragStart={(e) => {
                      dragging.current = i
                      e.dataTransfer.setData('text/plain', p.id)
                    }}
                    onDragEnd={() => {
                      dragging.current = null
                    }}
                  >
                    <GripVertical />
                  </span>
                  <button
                    type="button"
                    className="ca-icon"
                    disabled={!i}
                    aria-label="Выше"
                    onClick={() => reorder(i, i - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    type="button"
                    className="ca-icon"
                    disabled={i === images.length - 1}
                    aria-label="Ниже"
                    onClick={() => reorder(i, i + 1)}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    type="button"
                    className="ca-link"
                    aria-pressed={p.id === cover}
                    onClick={() => update(images, p.id)}
                  >
                    <Star fill={p.id === cover ? 'currentColor' : 'none'} />
                    {p.id === cover ? 'Обложка' : 'На обложку'}
                  </button>
                </>
              )}
              <button
                type="button"
                className="ca-icon ca-danger"
                aria-label="Убрать фото"
                title="Убрать фото"
                onClick={() => {
                  if (window.confirm('Убрать изображение? Изменения вступят в силу после сохранения.'))
                    update(images.filter((x) => x.id !== p.id))
                }}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        </div>
      ))}
      <Upload multiple={multiple} setBusy={setBusy} onFile={onFile} />
    </div>
  )
}

export async function cleanup(removed: Photo[]) {
  const candidates = removed.filter((p) => p.url === '/media/' + p.id + '.webp')
  if (
    !candidates.length ||
    !window.confirm(
      'Удалить из хранилища снятые с публикации файлы (' +
        candidates.length +
        ')? Файлы, которые используются в других разделах, останутся.',
    )
  )
    return ''
  const results = await Promise.allSettled(candidates.map((p) => request('/upload/' + p.id, 'DELETE')))
  const left = results.filter((r) => r.status === 'rejected').length
  return left
    ? 'В хранилище осталось файлов — ' + left + '. Они используются или недоступны для удаления.'
    : ''
}
