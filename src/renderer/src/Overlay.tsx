import { useEffect, useState } from 'react'

type Pt = { x: number; y: number }

/** Full-screen snipping layer: shows a frozen screenshot and lets you drag a box. */
export function Overlay() {
  const [src, setSrc] = useState<string | null>(null)
  const [start, setStart] = useState<Pt | null>(null)
  const [end, setEnd] = useState<Pt | null>(null)
  const [shot, setShot] = useState(0)

  useEffect(() => {
    const offShow = window.wini.overlay.onShow((url) => {
      setStart(null)
      setEnd(null)
      setSrc(url)
      setShot((n) => n + 1) // remount the <img> so onLoad always fires
    })
    const offReset = window.wini.overlay.onReset(() => {
      setStart(null)
      setEnd(null)
      setSrc(null)
    })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.wini.overlay.cancel()
    }
    window.addEventListener('keydown', key)
    return () => {
      offShow()
      offReset()
      window.removeEventListener('keydown', key)
    }
  }, [])

  const onLoad = () => {
    // Wait for the screenshot to paint before the window appears, so there is no flash.
    requestAnimationFrame(() => requestAnimationFrame(() => window.wini.overlay.ready()))
  }

  const rect =
    start && end
      ? {
          x: Math.min(start.x, end.x),
          y: Math.min(start.y, end.y),
          width: Math.abs(end.x - start.x),
          height: Math.abs(end.y - start.y)
        }
      : null

  return (
    <div
      className="overlay"
      onContextMenu={(e) => {
        e.preventDefault()
        window.wini.overlay.cancel()
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        setStart({ x: e.clientX, y: e.clientY })
        setEnd({ x: e.clientX, y: e.clientY })
      }}
      onMouseMove={(e) => {
        if (start) setEnd({ x: e.clientX, y: e.clientY })
      }}
      onMouseUp={() => {
        if (rect && rect.width >= 8 && rect.height >= 8) window.wini.overlay.select(rect)
        else {
          setStart(null)
          setEnd(null)
        }
      }}
    >
      {src && <img key={shot} src={src} onLoad={onLoad} alt="" draggable={false} />}
      {rect && rect.width > 0 ? (
        <>
          <div className="sel" style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }} />
          <div
            className="size"
            style={{ left: rect.x, top: rect.y > 28 ? rect.y - 26 : rect.y + rect.height + 6 }}
          >
            {Math.round(rect.width)} × {Math.round(rect.height)}
          </div>
        </>
      ) : (
        <div className="tint" />
      )}
      {!start && src && (
        <div className="hint">
          Drag over anything you want explained <span className="kbd">Esc</span> to cancel
        </div>
      )}
    </div>
  )
}
