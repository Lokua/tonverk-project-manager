import { useMemo } from 'react'

import Waveform from '../Waveform'
import WaveformCanvas from '../WaveformCanvas'

type Props = {
  wave: Float32Array
}

export default function WaveView({ wave }: Props) {
  const channels = useMemo(() => [wave], [wave])

  return (
    <Waveform>
      <WaveformCanvas channels={channels} label="Wave at the playhead" />
    </Waveform>
  )
}
