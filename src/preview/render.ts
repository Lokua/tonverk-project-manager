// Full-file adaptation of Wave Pimp's WaveEditor/render.ts.
export function drawWaveform(canvas: HTMLCanvasElement, buffer: AudioBuffer) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const context = canvas.getContext('2d')

  if (!context || !width || !height) {
    return
  }

  const scale = window.devicePixelRatio
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  context.scale(canvas.width / width, canvas.height / height)

  const colors = getComputedStyle(canvas)
  // Custom properties keep light-dark() unresolved, which a canvas rejects.
  const separator = colors.borderTopColor
  const waveform = colors.color
  const channelHeight = height / buffer.numberOfChannels

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const top = channelHeight * channel
    const center = top + channelHeight / 2
    context.fillStyle = separator
    context.fillRect(0, center, width, 1)

    if (channel > 0) {
      context.fillRect(0, top, width, 1)
    }

    context.save()
    context.beginPath()
    context.rect(0, top, width, channelHeight)
    context.clip()
    context.fillStyle = waveform
    context.strokeStyle = waveform
    drawChannel(
      context,
      buffer.getChannelData(channel),
      width,
      center,
      channelHeight / 2,
    )
    context.restore()
  }
}

function drawChannel(
  context: CanvasRenderingContext2D,
  samples: Float32Array,
  width: number,
  center: number,
  amplitude: number,
) {
  const top = new Float32Array(width)
  const bottom = new Float32Array(width)

  for (let x = 0; x < width; x++) {
    const start = Math.floor((x * samples.length) / width)
    const end = Math.max(
      start + 1,
      Math.floor(((x + 1) * samples.length) / width),
    )
    let min = samples[start]
    let max = min

    for (let sample = start + 1; sample < end; sample++) {
      const value = samples[sample]
      min = Math.min(min, value)
      max = Math.max(max, value)
    }

    const midpoint = center - ((max + min) / 2) * amplitude
    const halfThickness = Math.max(((max - min) / 2) * amplitude, 0.5)
    top[x] = midpoint - halfThickness
    bottom[x] = midpoint + halfThickness
  }

  // Wave Pimp fills the area between the forward upper and reverse lower edges.
  context.beginPath()
  context.moveTo(0, top[0])

  for (let x = 0; x < width; x++) {
    context.lineTo(x + 0.5, top[x])
  }

  context.lineTo(width, top[width - 1])
  context.lineTo(width, bottom[width - 1])

  for (let x = width - 1; x >= 0; x--) {
    context.lineTo(x + 0.5, bottom[x])
  }

  context.lineTo(0, bottom[0])
  context.closePath()
  context.fill()

  // Connect adjacent peaks when there is a gap between their vertical spans.
  context.beginPath()

  for (let x = 1; x < width; x++) {
    const previous = x - 1

    if (bottom[previous] + 1 < top[x]) {
      context.moveTo(x, bottom[previous])
      context.lineTo(x, top[x])
    } else if (bottom[x] + 1 < top[previous]) {
      context.moveTo(x, top[previous])
      context.lineTo(x, bottom[x])
    }
  }

  context.stroke()
}
