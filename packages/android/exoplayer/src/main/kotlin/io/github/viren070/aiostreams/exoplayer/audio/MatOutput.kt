package io.github.viren070.aiostreams.exoplayer.audio

import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.Clock
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.AudioOutputProvider.OutputConfig
import androidx.media3.exoplayer.audio.AudioTrackAudioOutput
import androidx.media3.exoplayer.audio.ForwardingAudioOutput
import io.github.viren070.aiostreams.logs.AppLog
import java.nio.ByteBuffer

/**
 * TrueHD passed through already packed for HDMI. Amlogic's audio layer packs
 * TrueHD itself, and its packer breaks at a disc's seamless branches, dropping
 * the sound for a moment. Packed here, it goes out as is.
 *
 * The track carries IEC 61937 bursts, which play as 8 channels of 16-bit words
 * at 192 kHz, so the wrapped output counts it as PCM to keep its position.
 */
@OptIn(UnstableApi::class)
internal class MatOutput private constructor(
    private val output: AudioTrackAudioOutput,
    private val sampleRate: Int,
) : ForwardingAudioOutput(output) {
    private val packer = MatPacker()
    private val unit = ByteArray(MAX_UNIT_SIZE)
    private val pending = ArrayDeque<ByteBuffer>()
    private var branches = 0

    override fun write(buffer: ByteBuffer, encodedAccessUnitCount: Int, presentationTimeUs: Long): Boolean {
        // Take nothing new until what's packed has gone out.
        if (!drain()) return false
        while (buffer.remaining() >= 4) {
            val at = buffer.position()
            // The unit's length, in 16-bit words, is the low 12 bits of its first two bytes.
            val size = (((buffer.get(at).toInt() and 0x0f) shl 8) or (buffer.get(at + 1).toInt() and 0xff)) * 2
            if (size < 4 || size > buffer.remaining()) break
            buffer.get(unit, 0, size)
            packer.pack(unit, size) { pending.addLast(ByteBuffer.wrap(it)) }
        }
        buffer.position(buffer.limit())
        if (packer.branches != branches) {
            branches = packer.branches
            AppLog.i(TAG, "a seamless branch in the TrueHD, packed through ($branches so far)")
        }
        drain()
        return true
    }

    override fun flush() {
        packer.reset()
        branches = 0
        pending.clear()
        super.flush()
    }

    override fun stop() {
        drain()
        super.stop()
    }

    // The sink counts TrueHD's frames at its own rate, not the bursts'.
    override fun getSampleRate(): Int = sampleRate

    // The buffer's size as Android counts a compressed one, in bytes.
    override fun getBufferSizeInFrames(): Long = super.getBufferSizeInFrames() * FRAME_BYTES

    private fun drain(): Boolean {
        while (pending.isNotEmpty()) {
            if (!output.write(pending.first(), 0, C.TIME_UNSET)) return false
            pending.removeFirst()
        }
        return true
    }

    companion object {
        /** Whether TrueHD is packed here: on Amlogic, whose own packer breaks at a branch. */
        val PACKS = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && Build.SOC_MANUFACTURER.equals("Amlogic", ignoreCase = true)

        private const val TAG = "exo"
        private const val SAMPLE_RATE = 192_000
        private const val CHANNEL_MASK = AudioFormat.CHANNEL_OUT_7POINT1_SURROUND
        private const val FRAME_BYTES = 16

        // A unit's length field holds at most 4095 words.
        private const val MAX_UNIT_SIZE = 0xfff * 2

        /** An output for [config]'s TrueHD, or null where the device won't open a track for the bursts. */
        fun create(config: OutputConfig): MatOutput? {
            val format = AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_IEC61937)
                .setSampleRate(SAMPLE_RATE)
                .setChannelMask(CHANNEL_MASK)
                .build()
            val minimum = AudioTrack.getMinBufferSize(SAMPLE_RATE, CHANNEL_MASK, AudioFormat.ENCODING_IEC61937)
            if (minimum <= 0) return null
            // A few bursts, about 160 ms.
            val bufferSize = maxOf(minimum, MatPacker.BURST_SIZE * 8)
            val track = try {
                AudioTrack.Builder()
                    .setAudioAttributes(config.audioAttributes.platformAudioAttributes)
                    .setAudioFormat(format)
                    .setBufferSizeInBytes(bufferSize)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setSessionId(config.audioSessionId)
                    .build()
            } catch (e: Exception) {
                AppLog.w(TAG, "no track for packed TrueHD: ${e.message}")
                return null
            }
            if (track.state != AudioTrack.STATE_INITIALIZED) {
                track.release()
                return null
            }
            val counted = config.buildUpon()
                .setEncoding(C.ENCODING_PCM_16BIT)
                .setSampleRate(SAMPLE_RATE)
                .setChannelMask(CHANNEL_MASK)
                .setBufferSize(bufferSize)
                .setUsePlaybackParameters(false)
                .build()
            AppLog.i(TAG, "TrueHD goes out packed here, as IEC 61937")
            return MatOutput(AudioTrackAudioOutput(track, counted, null, 1f, Clock.DEFAULT), config.sampleRate)
        }
    }
}
