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
      const theme = window.matchMedia('(prefers-color-scheme: dark)')
      observer.observe(canvas)
      theme.addEventListener('change', redraw)
      redraw()

      return () => {
        observer.disconnect()
        theme.removeEventListener('change', redraw)
      }
    },
    [channels],
  )

  return <canvas ref={canvasRef} role="img" aria-label={label} />
}
