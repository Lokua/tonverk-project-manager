import { useEffect, useRef } from 'react'

import { drawWaveform } from './preview/drawWaveform'

type Props = {
  channels: Float32Array[]
  label: string
}

export default function WaveformCanvas({ channels, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(
    function renderWaveform() {
      const canvas = canvasRef.current

      if (!canvas) {
        return
      }

      function redraw() {
        drawWaveform(canvas!, channels)
      }

      const observer = new ResizeObserver(redraw)
      const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
      const appTheme = new MutationObserver(redraw)
      observer.observe(canvas)
      appTheme.observe(document.documentElement, {
        attributeFilter: ['data-theme'],
      })
      systemTheme.addEventListener('change', redraw)
      redraw()

      return () => {
        observer.disconnect()
        appTheme.disconnect()
        systemTheme.removeEventListener('change', redraw)
      }
    },
    [channels],
  )

  return <canvas ref={canvasRef} role="img" aria-label={label} />
}
