package io.github.viren070.aiostreams.exoplayer.subtitles

import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Typeface
import android.text.SpannableStringBuilder
import android.view.View
import androidx.annotation.OptIn
import androidx.media3.common.text.Cue
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.SubtitleView
import io.github.viren070.aiostreams.exoplayer.subtitles.ass.AssStyle
import io.github.viren070.aiostreams.playback.SubtitleLook

/** mpv's `sub-*` options, which the page sets for every subtitle; [hdr] while the video is. */
@OptIn(UnstableApi::class)
internal data class SubtitleStyle(
    private val look: SubtitleLook = DEFAULT,
    val forceMargins: Boolean = false,
    val hdr: Boolean = false,
) {
    val scale get() = look.scale

    private val brightness get() = if (hdr) look.hdrBrightness else 100

    /** Percent of the screen from the top where unplaced lines sit at the bottom. */
    val position get() = look.position

    /** The share of the height the subtitles are raised by. */
    val lift get() = ((100 - position) / 100).toFloat()

    val override get() = if (look.forceStyle) AssStyle.FORCE else AssStyle.SCALE

    private val color get() = colorOf(look.color, Color.WHITE)
    private val outlineColor get() = colorOf(look.outlineColor, Color.BLACK)
    private val backColor get() = colorOf(look.backColor, Color.TRANSPARENT)

    /** The same but for where unplaced lines sit. */
    fun looksLike(other: SubtitleStyle) = copy(look = look.copy(position = other.position)) == other

    fun applyTo(view: SubtitleView) {
        // The view draws one edge, so a shadow takes the outline's place.
        val edge = when {
            look.box -> CaptionStyleCompat.EDGE_TYPE_NONE
            look.shadowSize > 0 -> CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW
            look.outlineSize > 0 -> CaptionStyleCompat.EDGE_TYPE_OUTLINE
            else -> CaptionStyleCompat.EDGE_TYPE_NONE
        }
        val family = look.fontFile?.let { runCatching { Typeface.createFromFile(it.file) }.getOrNull() }
            ?: look.font?.let { Typeface.create(it.id, Typeface.NORMAL) }
            ?: Typeface.DEFAULT
        view.setStyle(
            CaptionStyleCompat(
                color,
                if (look.box) backColor else Color.TRANSPARENT,
                Color.TRANSPARENT,
                edge,
                outlineColor,
                Typeface.create(family, if (look.bold) Typeface.BOLD else Typeface.NORMAL),
            ),
        )
        view.setApplyEmbeddedStyles(!look.forceStyle)
        view.setApplyEmbeddedFontSizes(!look.forceStyle)
        view.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * scale.toFloat())
        if (brightness < 100) {
            val k = brightness / 100f
            val dim = ColorMatrixColorFilter(ColorMatrix().apply { setScale(k, k, k, 1f) })
            view.setLayerType(View.LAYER_TYPE_HARDWARE, Paint().apply { colorFilter = dim })
        } else {
            view.setLayerType(View.LAYER_TYPE_NONE, null)
        }
        place(view)
    }

    fun place(view: SubtitleView) {
        view.setBottomPaddingFraction(BOTTOM_PADDING + lift)
    }

    /** WebVTT's automatic lines arrive numbered up from the last, which the view's bottom padding never moves. */
    fun placed(cues: List<Cue>): List<Cue> {
        val numbered = cues.filter {
            it.text != null && it.verticalType == Cue.TYPE_UNSET && it.lineType == Cue.LINE_TYPE_NUMBER
        }
        val automatic = generateSequence(-1f) { it - 1 }
            .map { line -> numbered.filter { it.line == line } }
            .takeWhile { it.isNotEmpty() }
            .flatten()
            .toList()
        val others = cues - automatic.toSet()
        return others.map { if (it.bitmap != null && it.lineType == Cue.LINE_TYPE_FRACTION) placedPicture(it) else it } +
            listOfNotNull(stacked(automatic))
    }

    private fun stacked(cues: List<Cue>): Cue? {
        val first = cues.firstOrNull() ?: return null
        // Some files write every cue twice.
        val texts = cues.mapNotNull { it.text }.distinctBy { it.toString() }.asReversed()
        return first.buildUpon()
            .setText(texts.joinTo(SpannableStringBuilder(), "\n"))
            .setLine(Cue.DIMEN_UNSET, Cue.TYPE_UNSET)
            .build()
    }

    private fun placedPicture(cue: Cue): Cue {
        val raise = if (lift > 0 && cue.line >= 0.5f) lift else 0f
        val sized = cue.size != Cue.DIMEN_UNSET && cue.bitmapHeight != Cue.DIMEN_UNSET && cue.position != Cue.DIMEN_UNSET
        val shrink = if (sized) minOf(scale, 1.0).toFloat() else 1f
        if (raise == 0f && shrink == 1f) return cue
        // Picture cues anchor at their top left.
        val cut = (1 - shrink) / 2
        return cue.buildUpon()
            .setLine(maxOf(0f, cue.line + cue.bitmapHeight * cut - raise), Cue.LINE_TYPE_FRACTION)
            .setPosition(cue.position + cue.size * cut)
            .setSize(cue.size * shrink)
            .setBitmapHeight(cue.bitmapHeight * shrink)
            .build()
    }

    fun assStyle() = AssStyle(
        override = override,
        color = assColor(color),
        outlineColor = assColor(outlineColor),
        // Outside a box, ASS draws the shadow in its back colour.
        backColor = assColor(if (look.box) backColor else outlineColor),
        outlineSize = look.outlineSize,
        // mpv's numbers for outline-and-shadow and background-box.
        borderStyle = if (look.box) 4 else 1,
        bold = look.bold,
        shadowSize = look.shadowSize,
        fontFile = (look.fontFile?.file ?: look.font?.file)?.takeIf { it.canRead() }?.path,
        brightness = brightness,
    )

    private companion object {
        /** mpv's `sub-margin-y`, as a share of the screen. */
        const val BOTTOM_PADDING = 0.03f

        val DEFAULT = SubtitleLook(
            scale = 1.0,
            bold = false,
            color = "#FFFFFFFF",
            outlineColor = "#FF000000",
            outlineSize = 1.65,
            shadowSize = 0.0,
            font = null,
            fontFile = null,
            backColor = "#00000000",
            box = false,
            forceStyle = false,
            position = 100.0,
            hdrBrightness = 100,
        )

        /** mpv writes `#AARRGGBB`, as Android reads it. */
        fun colorOf(value: String, default: Int) = runCatching { Color.parseColor(value) }.getOrDefault(default)

        /** ASS keeps alpha last, and counts it as transparency. */
        fun assColor(argb: Int) =
            (Color.red(argb) shl 24) or (Color.green(argb) shl 16) or (Color.blue(argb) shl 8) or (255 - Color.alpha(argb))
    }
}
