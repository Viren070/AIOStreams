package io.github.viren070.aiostreams.exoplayer.extractor

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.DataReader
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.ParsableByteArray
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.Ac3Util
import androidx.media3.extractor.DtsUtil
import androidx.media3.extractor.TrackOutput
import java.nio.ByteBuffer

/**
 * Cuts AC-3 and DTS samples that hold several frames, or parts of them, into one sample per frame.
 * Passthrough counts each sample as one frame, and decoders take whole frames only.
 */
@OptIn(UnstableApi::class)
internal class AudioFrames(track: TrackOutput) : FilteringTrackOutput(track) {
    private var frameType: FrameType? = null
    private var sampleRate = 0
    private val bytes = SampleBytes(minimum = 1 shl 16)
    private val header = ByteArray(FrameType.entries.maxOf { it.headerSize })
    private val frame = ParsableByteArray()

    /** Where the sample holding the first held byte starts in [bytes], at or before 0, and its time. */
    private var heldSampleAt = 0
    private var heldSampleUs = 0L

    override fun format(format: Format) {
        frameType = FrameType.of(format.sampleMimeType)?.takeIf { format.sampleRate > 0 }
        sampleRate = format.sampleRate
        val largest = frameType?.maxSize ?: return track.format(format)
        // A frame can be larger than the container's largest sample.
        track.format(if (format.maxInputSize < largest) format.buildUpon().setMaxInputSize(largest).build() else format)
    }

    fun reset() = bytes.keepLast(0)

    override fun sampleData(input: DataReader, length: Int, allowEndOfInput: Boolean, sampleDataPart: Int): Int {
        if (frameType == null) return track.sampleData(input, length, allowEndOfInput, sampleDataPart)
        return bytes.read(input, length, allowEndOfInput)
    }

    override fun sampleData(data: ParsableByteArray, length: Int, sampleDataPart: Int) {
        if (frameType == null) return track.sampleData(data, length, sampleDataPart)
        bytes.add(data.data, data.position, length)
        data.skipBytes(length)
    }

    override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) {
        val type = frameType ?: return track.sampleMetadata(timeUs, flags, size, offset, cryptoData)
        val data = bytes.data
        val end = bytes.size - offset
        val sampleAt = end - size
        var at = 0
        while (at + type.headerSize <= end) {
            System.arraycopy(data, at, header, 0, type.headerSize)
            val frameSize = if (type.isSync(header)) type.size(header) else 0
            if (frameSize < type.headerSize) {
                at++
                continue
            }
            if (at + frameSize > end) break
            // The frames are constant bitrate, so the bytes before one in its sample give its offset.
            val (fromAt, fromUs) = if (at >= sampleAt) sampleAt to timeUs else heldSampleAt to heldSampleUs
            val frameUs = fromUs + (at - fromAt).toLong() * type.samples(header) * C.MICROS_PER_SECOND /
                (sampleRate.toLong() * frameSize)
            frame.reset(data, at + frameSize)
            frame.position = at
            track.sampleData(frame, frameSize)
            track.sampleMetadata(frameUs, flags, frameSize, 0, null)
            at += frameSize
        }
        if (at >= sampleAt) {
            heldSampleAt = sampleAt - at
            heldSampleUs = timeUs
        } else {
            heldSampleAt -= at
        }
        bytes.keepLast(bytes.size - at)
    }

    private enum class FrameType(val headerSize: Int, val maxSize: Int) {
        AC3(headerSize = 6, maxSize = 4096) {
            override fun isSync(header: ByteArray) = header[0] == 0x0B.toByte() && header[1] == 0x77.toByte()
            override fun size(header: ByteArray) = Ac3Util.parseAc3SyncframeSize(header)
            override fun samples(header: ByteArray) = Ac3Util.parseAc3SyncframeAudioSampleCount(ByteBuffer.wrap(header))
        },
        DTS(headerSize = 10, maxSize = 16384 * 16 / 14) {
            override fun isSync(header: ByteArray) =
                DtsUtil.getFrameType(ByteBuffer.wrap(header).int) == DtsUtil.FRAME_TYPE_CORE
            override fun size(header: ByteArray) = DtsUtil.getDtsFrameSize(header)
            override fun samples(header: ByteArray) = DtsUtil.parseDtsAudioSampleCount(header)
        };

        abstract fun isSync(header: ByteArray): Boolean

        abstract fun size(header: ByteArray): Int

        abstract fun samples(header: ByteArray): Int

        companion object {
            fun of(mimeType: String?) = when (mimeType) {
                MimeTypes.AUDIO_AC3 -> AC3
                MimeTypes.AUDIO_DTS -> DTS
                else -> null
            }
        }
    }
}
