const fadeSeconds = 0.008
// Schedule slightly ahead so that no change starts late.
const leadSeconds = 0.005
// A steady tone sounds much louder than a sample with the same peak.
const level = 0.5

export type Oscillator = {
  setWave: (wave: Float32Array) => void
  setFrequency: (frequency: number) => void
  stop: () => void
}

type Voice = {
  source: AudioBufferSourceNode
  gain: GainNode
}

// Loop one wave. Changing it crossfades to the new wave at the same phase.
export function startOscillator(
  audio: BaseAudioContext,
  initialWave: Float32Array,
  initialFrequency: number,
): Oscillator {
  let wave = initialWave
  let frequency = initialFrequency
  let phase = 0
  let phaseTime = audio.currentTime
  let fadeEnd = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let voice = startVoice(audio.currentTime + leadSeconds)

  function phaseAt(time: number) {
    return (phase + (time - phaseTime) * frequency) % 1
  }

  function getPlaybackRate(waveSize: number) {
    return (frequency * waveSize) / audio.sampleRate
  }

  function startVoice(time: number): Voice {
    const buffer = audio.createBuffer(1, wave.length, audio.sampleRate)
    buffer.getChannelData(0).set(wave)
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = getPlaybackRate(wave.length)
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(level, time + fadeSeconds)
    source.connect(gain).connect(audio.destination)
    source.start(time, (phaseAt(time) * wave.length) / audio.sampleRate)
    fadeEnd = time + fadeSeconds

    return {
      source,
      gain,
    }
  }

  function endVoice({ source, gain }: Voice, time: number) {
    gain.gain.setValueAtTime(level, time)
    gain.gain.linearRampToValueAtTime(0, time + fadeSeconds)
    source.stop(time + fadeSeconds)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
    }
  }

  // Finish one crossfade before starting the next, which uses the latest wave.
  function crossfade() {
    timer = undefined
    const time = audio.currentTime + leadSeconds
    const remaining = fadeEnd - time

    if (remaining > 0) {
      timer = setTimeout(crossfade, remaining * 1000 + 1)
      return
    }

    endVoice(voice, time)
    voice = startVoice(time)
  }

  return {
    setWave(next) {
      if (next === wave) {
        return
      }

      wave = next

      if (timer === undefined) {
        crossfade()
      }
    },
    setFrequency(next) {
      const time = audio.currentTime + leadSeconds
      phase = phaseAt(time)
      phaseTime = time
      frequency = next
      const { buffer, playbackRate } = voice.source
      playbackRate.setValueAtTime(getPlaybackRate(buffer!.length), time)
    },
    stop() {
      clearTimeout(timer)
      endVoice(voice, Math.max(fadeEnd, audio.currentTime + leadSeconds))
    },
  }
}
