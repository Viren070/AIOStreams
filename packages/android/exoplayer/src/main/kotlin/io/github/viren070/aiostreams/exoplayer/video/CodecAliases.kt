package io.github.viren070.aiostreams.exoplayer.video

import androidx.annotation.OptIn
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector

@OptIn(UnstableApi::class)
internal object CodecAliases : MediaCodecSelector {
    private val ALIASES = mapOf(MimeTypes.VIDEO_VC1 to "video/vc1")

    override fun getDecoderInfos(mime: String, secure: Boolean, tunneling: Boolean): List<MediaCodecInfo> {
        val found = MediaCodecSelector.DEFAULT.getDecoderInfos(mime, secure, tunneling)
        val alias = ALIASES[mime]
        if (found.isNotEmpty() || alias == null) return found
        return MediaCodecSelector.DEFAULT.getDecoderInfos(alias, secure, tunneling).map { it.decoding(mime) }
    }

    private fun MediaCodecInfo.decoding(mime: String) = MediaCodecInfo.newInstance(
        name,
        mime,
        codecMimeType,
        capabilities,
        hardwareAccelerated,
        softwareOnly,
        vendor,
        !adaptive,
        secure,
    )
}
