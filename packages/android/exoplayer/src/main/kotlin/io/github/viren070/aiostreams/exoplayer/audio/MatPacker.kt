package io.github.viren070.aiostreams.exoplayer.audio

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Packs TrueHD into MAT frames, each in an IEC 61937 burst for HDMI: 24 access
 * units to a 20 ms frame, each padded to its share of that time. Where a disc's
 * sound branches and restarts early, the padding carries over to the next frame
 * instead of breaking it, which Amlogic's own packer fails at.
 *
 * Ported from Kodi's CPackerMAT (GPL-2.0-or-later), whose branch handling comes
 * from LAV Filters' BitstreamMAT by Hendrik Leppkes.
 */
internal class MatPacker {
    /** Branch points met since the last reset. */
    var branches = 0
        private set

    private val buffer = ByteArray(BURST_SIZE)
    private var count = 0

    private var ratebits = 0
    private var prevFrameTime = 0
    private var prevFrameTimeValid = false
    private var outputTiming = 0
    private var outputTimingValid = false
    private var outputTimeOffset = 0
    private var padding = 0
    private var matFrameSize = 0
    private var prevMatFrameSize = 0
    private var started = false

    fun reset() {
        count = 0
        ratebits = 0
        prevFrameTime = 0
        prevFrameTimeValid = false
        outputTiming = 0
        outputTimingValid = false
        outputTimeOffset = 0
        padding = 0
        matFrameSize = 0
        prevMatFrameSize = 0
        started = false
        branches = 0
    }

    /** Packs one access unit, handing each finished burst to [emit]. */
    fun pack(unit: ByteArray, size: Int, emit: (ByteArray) -> Unit) {
        if (size < 10) return
        var sync: MajorSync? = null
        if (int32(unit, 4) == FORMAT_MAJOR_SYNC) {
            sync = MajorSync.parse(unit, size)
            ratebits = sync?.ratebits ?: ((unit[8].toInt() and 0xff) shr 4)
        } else if (!prevFrameTimeValid) {
            // Only start on a major sync.
            return
        }

        val frameTime = uint16(unit, 2)
        val frameSamples = 40 shl (ratebits and 7)
        val bytesPerSample = 64 shr (ratebits and 7)
        var spaceSize = 0

        outputTiming = (outputTiming + frameSamples) and 0xffff
        if (sync?.outputTiming != null) {
            if (outputTimingValid && sync.outputTiming != outputTiming) {
                // A branch: restart the frame timing and carry the padding over.
                branches++
                prevFrameTimeValid = false
                spaceSize = frameSamples * bytesPerSample
                val offset = outputOffset(sync.outputTiming, frameSamples, frameTime)
                if (outputTimeOffset >= offset) padding += (outputTimeOffset - offset) * bytesPerSample
            }
            outputTiming = sync.outputTiming
            outputTimingValid = true
        }

        if (prevFrameTimeValid) spaceSize = ((frameTime - prevFrameTime) and 0xffff) * bytesPerSample
        if (spaceSize < prevMatFrameSize) spaceSize = align(prevMatFrameSize, bytesPerSample)
        padding += spaceSize - prevMatFrameSize

        // A wild jump, from a hard seek or a broken stream, starts over.
        if (padding > BURST_SIZE * 5) {
            reset()
            started = true
            return
        }

        if (outputTimingValid) outputTimeOffset = outputOffset(outputTiming, frameSamples, frameTime)
        prevFrameTime = frameTime
        prevFrameTimeValid = true

        if (count == 0) {
            writeHeader()
            // The first frame holds the start code but not the burst header.
            if (!started) {
                started = true
                matFrameSize = START_CODE.size
            }
        }

        while (padding > 0) {
            writePadding()
            if (count == BURST_SIZE) {
                finish(emit)
                writeHeader()
            }
        }

        var remaining = fill(unit, 0, size, false)
        if (remaining > 0 || count == BURST_SIZE) {
            finish(emit)
            if (remaining > 0) {
                writeHeader()
                remaining = fill(unit, size - remaining, remaining, false)
            }
        }

        prevMatFrameSize = matFrameSize
        matFrameSize = 0
    }

    /** How far output time runs ahead of this frame's time, one frame back for buffering. */
    private fun outputOffset(timing: Int, frameSamples: Int, frameTime: Int): Int {
        var previous = (timing - frameSamples) and 0xffff
        if (previous < frameTime) previous += 0x10000
        return previous - frameTime
    }

    private fun writeHeader() {
        buffer.fill(0)
        START_CODE.copyInto(buffer, IEC_HEADER_SIZE)
        val size = IEC_HEADER_SIZE + START_CODE.size
        count = size
        // Unless it falls in the padding, the start code counts towards the current frame.
        matFrameSize += size
        if (padding > 0) {
            if (padding > size) {
                padding -= size
                matFrameSize = 0
            } else {
                matFrameSize = size - padding
                padding = 0
            }
        }
    }

    private fun writePadding() {
        val remaining = fill(null, 0, padding, true)
        if (remaining >= 0) {
            padding = remaining
            matFrameSize = 0
        } else {
            // A marker overran the padding.
            padding = 0
            matFrameSize = -remaining
        }
    }

    /** Writes [size] bytes, or as much as fits, with the markers in place; returns what is left. */
    private fun fill(data: ByteArray?, offset: Int, size: Int, isPadding: Boolean): Int {
        if (count >= LIMIT) return size
        var remaining = size

        // The middle code sits at a fixed spot, splitting whatever crosses it.
        if (count <= MIDDLE && count + size > MIDDLE) {
            val before = MIDDLE - count
            append(data, offset, before, isPadding)
            remaining -= before
            append(MIDDLE_CODE, 0, MIDDLE_CODE.size, false)
            if (isPadding) remaining -= MIDDLE_CODE.size
            if (remaining > 0) remaining = fill(data, offset + before, remaining, isPadding)
            return remaining
        }

        if (count + size >= LIMIT) {
            val before = LIMIT - count
            append(data, offset, before, isPadding)
            remaining -= before
            append(END_CODE, 0, END_CODE.size, false)
            if (isPadding) remaining -= END_CODE.size
            return remaining
        }

        append(data, offset, size, isPadding)
        return 0
    }

    private fun append(data: ByteArray?, offset: Int, size: Int, isPadding: Boolean) {
        // Padding is the zeros already there.
        if (!isPadding && data != null) data.copyInto(buffer, count, offset, offset + size)
        matFrameSize += size
        count += size
    }

    /** Hands the full frame over as a burst: the IEC 61937 header, then the frame in 16-bit little-endian words. */
    private fun finish(emit: (ByteArray) -> Unit) {
        if (count == 0) return
        val burst = ByteArray(BURST_SIZE)
        ByteBuffer.wrap(burst).order(ByteOrder.LITTLE_ENDIAN)
            .putShort(PREAMBLE_A.toShort())
            .putShort(PREAMBLE_B.toShort())
            .putShort(DATA_TYPE_TRUEHD.toShort())
            .putShort(MAT_FRAME_SIZE.toShort())
        var i = IEC_HEADER_SIZE
        while (i < BURST_SIZE) {
            burst[i] = buffer[i + 1]
            burst[i + 1] = buffer[i]
            i += 2
        }
        emit(burst)
        count = 0
    }

    /** What a TrueHD major sync says about the sample rate and, when it restarts, the output time. */
    private class MajorSync(val ratebits: Int, val outputTiming: Int?) {
        companion object {
            fun parse(unit: ByteArray, size: Int): MajorSync? {
                if (size < 32) return null
                var syncSize = 28
                if (unit[29].toInt() and 1 != 0) syncSize += 2 + ((unit[30].toInt() and 0xff) shr 4) * 2
                if (syncSize > size) return null

                val bits = Bits(unit, 4, size)
                bits.skip(32) // format_sync
                val ratebits = bits.read(4)
                // Channel layouts, signature, flags, variable rate and peak data rate.
                bits.skip(1 + 1 + 2 + 2 + 2 + 5 + 2 + 13 + 16 + 16 + 16 + 1 + 15)
                val substreams = bits.read(4)
                bits.skip(4 + (syncSize - 17) * 8)
                repeat(substreams) {
                    val extraWord = bits.read(1)
                    bits.skip(15)
                    if (extraWord == 1) bits.skip(16)
                }
                // The first substream's restart header holds the output time.
                if (substreams > 0 && bits.read(1) == 1 && bits.read(1) == 1) {
                    bits.skip(14) // restart_sync_word
                    return MajorSync(ratebits, bits.read(16))
                }
                return MajorSync(ratebits, null)
            }
        }
    }

    /** Reads bits most significant first, as zeros past the end. */
    private class Bits(private val data: ByteArray, start: Int, private val end: Int) {
        private var bit = start * 8

        fun skip(count: Int) {
            bit += count
        }

        fun read(count: Int): Int {
            var value = 0
            repeat(count) {
                val byte = bit shr 3
                val set = byte < end && (data[byte].toInt() shr (7 - (bit and 7))) and 1 == 1
                value = (value shl 1) or (if (set) 1 else 0)
                bit++
            }
            return value
        }
    }

    companion object {
        /** One burst: 20 ms of 8 channels of 16-bit words at 192 kHz. */
        const val BURST_SIZE = 61440

        private const val IEC_HEADER_SIZE = 8
        private const val MAT_FRAME_SIZE = 61424
        private const val LIMIT = BURST_SIZE - 24
        private const val MIDDLE = 30708 + IEC_HEADER_SIZE
        private const val FORMAT_MAJOR_SYNC = 0xf8726fba.toInt()
        private const val PREAMBLE_A = 0xF872
        private const val PREAMBLE_B = 0x4E1F
        private const val DATA_TYPE_TRUEHD = 0x16

        // The MAT markers, whose meaning isn't published.
        private val START_CODE = bytes(
            0x07, 0x9E, 0x00, 0x03, 0x84, 0x01, 0x01, 0x01, 0x80, 0x00,
            0x56, 0xA5, 0x3B, 0xF4, 0x81, 0x83, 0x49, 0x80, 0x77, 0xE0,
        )
        private val MIDDLE_CODE = bytes(0xC3, 0xC1, 0x42, 0x49, 0x3B, 0xFA, 0x82, 0x83, 0x49, 0x80, 0x77, 0xE0)
        private val END_CODE = bytes(
            0xC3, 0xC2, 0xC0, 0xC4, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x97, 0x11, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        )

        private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }

        private fun uint16(data: ByteArray, at: Int) = ((data[at].toInt() and 0xff) shl 8) or (data[at + 1].toInt() and 0xff)

        private fun int32(data: ByteArray, at: Int) = (uint16(data, at) shl 16) or uint16(data, at + 2)

        private fun align(value: Int, to: Int) = (value + to - 1) / to * to
    }
}
