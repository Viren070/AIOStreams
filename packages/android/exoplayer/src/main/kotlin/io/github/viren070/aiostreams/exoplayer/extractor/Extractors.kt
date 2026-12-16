package io.github.viren070.aiostreams.exoplayer.extractor

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.TrackOutput
import androidx.media3.extractor.avi.AviExtractor
import androidx.media3.extractor.mkv.MatroskaExtractor
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import androidx.media3.extractor.ts.TsExtractor
import io.github.viren070.aiostreams.exoplayer.video.DolbyVisionRouter
import io.github.viren070.aiostreams.exoplayer.video.DolbyVisionTrack

/** What the extractors reading the engine's file ask of it and tell it, on the loader's thread. */
internal interface ExtractorHost : MatroskaHost, DolbyVisionRouter {
    fun seekMap(map: SeekMap)

    fun videoFrame(timeUs: Long)
}

/**
 * Media3's extractors, with Matroska's read by [MatroskaReader], AVI's audio cut into [AudioFrames], and every one's
 * tracks and seek map told to [host].
 */
@OptIn(UnstableApi::class)
internal class Extractors(private val host: ExtractorHost) : ExtractorsFactory {
    private val defaults = DefaultExtractorsFactory()
        .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ENABLE_HDMV_DTS_AUDIO_STREAMS)
        // Far enough into a high-bitrate file to find its first and last timestamps, for its length.
        .setTsExtractorTimestampSearchBytes(1500 * TsExtractor.TS_PACKET_SIZE)

    override fun createExtractors() = tapped(defaults.createExtractors(), null)

    override fun createExtractors(uri: Uri, responseHeaders: Map<String, List<String>>) =
        tapped(defaults.createExtractors(uri, responseHeaders), uri)

    override fun setSubtitleParserFactory(subtitleParserFactory: SubtitleParser.Factory) = apply {
        defaults.setSubtitleParserFactory(subtitleParserFactory)
    }

    @Deprecated("Media3's own, kept as it forwards")
    @Suppress("DEPRECATION")
    override fun experimentalSetTextTrackTranscodingEnabled(textTrackTranscodingEnabled: Boolean) = apply {
        defaults.setTextTrackTranscodingEnabled(textTrackTranscodingEnabled)
    }

    private fun tapped(extractors: Array<Extractor>, uri: Uri?) = Array<Extractor>(extractors.size) { i ->
        val extractor = extractors[i]
        Tapped(if (extractor is MatroskaExtractor) MatroskaReader(host, uri) else extractor, host)
    }
}

@OptIn(UnstableApi::class)
private class Tapped(private val extractor: Extractor, private val host: ExtractorHost) : Extractor by extractor {
    private val audioFrames = ArrayList<AudioFrames>()

    override fun init(output: ExtractorOutput) {
        val told = object : ExtractorOutput by output {
            override fun seekMap(seekMap: SeekMap) {
                host.seekMap(seekMap)
                output.seekMap(seekMap)
            }
        }
        val tracks = told.filterTracks(C.TRACK_TYPE_VIDEO) { _, track -> DolbyVisionTrack(FrameTimes(track), host) }
        extractor.init(
            if (extractor !is AviExtractor) tracks
            else tracks.filterTracks(C.TRACK_TYPE_AUDIO) { _, track -> AudioFrames(track).also(audioFrames::add) },
        )
    }

    override fun seek(position: Long, timeUs: Long) {
        audioFrames.forEach(AudioFrames::reset)
        extractor.seek(position, timeUs)
    }

    override fun getUnderlyingImplementation(): Extractor = extractor.underlyingImplementation

    private inner class FrameTimes(private val track: TrackOutput) : TrackOutput by track {
        override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) {
            host.videoFrame(timeUs)
            track.sampleMetadata(timeUs, flags, size, offset, cryptoData)
        }
    }
}
