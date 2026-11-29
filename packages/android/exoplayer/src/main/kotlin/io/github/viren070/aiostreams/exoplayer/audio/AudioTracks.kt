package io.github.viren070.aiostreams.exoplayer.audio

import android.content.Context
import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider.OutputConfig
import androidx.media3.exoplayer.audio.AudioTrackAudioOutput
import androidx.media3.exoplayer.audio.AudioTrackAudioOutputProvider
import androidx.media3.exoplayer.audio.ForwardingAudioOutputProvider

/**
 * The sink's audio tracks. A passthrough track starts on its first frames, as Android otherwise
 * waits for a full buffer, which a seek can't always fill for DTS-HD.
 */
@OptIn(UnstableApi::class)
internal class AudioTracks(context: Context) :
    ForwardingAudioOutputProvider(AudioTrackAudioOutputProvider.Builder(context).build()) {
    override fun getAudioOutput(config: OutputConfig): AudioOutput {
        // Amlogic's packer breaks TrueHD at a disc's seamless branches, so it's packed here.
        // A tunnel keeps the device's own packing, as its sync needs the plain stream.
        if (AMLOGIC && config.encoding == C.ENCODING_DOLBY_TRUEHD && !config.isTunneling) {
            MatOutput.create(config)?.let { return it }
        }
        val output = super.getAudioOutput(config)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || Util.isEncodingLinearPcm(config.encoding)) return output
        val track = (output as? AudioTrackAudioOutput)?.audioTrack ?: return output
        // A compressed track's frame is a byte.
        track.setStartThresholdInFrames(minOf(track.bufferSizeInFrames, START_BYTES))
        return output
    }

    private companion object {
        const val START_BYTES = 64 shl 10
        val AMLOGIC = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && Build.SOC_MANUFACTURER.equals("Amlogic", ignoreCase = true)
    }
}
