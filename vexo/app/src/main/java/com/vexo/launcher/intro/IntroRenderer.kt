package com.vexo.launcher.intro

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.GLUtils
import android.opengl.Matrix
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.min

/**
 * The Vexo 3D intro. "Vexo Made ts" is rasterised to a texture, then drawn as an
 * extruded 3D slab: many textured quads stacked along -Z, each slightly darker, so
 * the word has real depth. The slab orbits, swings in on an eased curve, holds, then
 * fades — then onFinished() fires. GLES 2.0, vsync-locked, 60 fps smooth.
 */
class IntroRenderer(
    private val density: Float,
    private val onFinished: () -> Unit,
) : GLSurfaceView.Renderer {

    private val projection = FloatArray(16)
    private val view = FloatArray(16)
    private val model = FloatArray(16)
    private val mvp = FloatArray(16)
    private val tmp = FloatArray(16)

    private var program = 0
    private var aPos = 0
    private var aTex = 0
    private var uMvp = 0
    private var uTex = 0
    private var uTint = 0
    private var uAlpha = 0

    private var texId = 0
    private var quad: FloatBuffer? = null
    private var aspectOfText = 4f

    private var startNs = 0L
    private var finished = false

    // extrusion depth (number of slices) — the 3D thickness of the letters
    private val slices = 24
    private val sliceGap = 0.016f

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0.02f, 0.02f, 0.04f, 1f)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)

        program = buildProgram(VERT, FRAG)
        aPos = GLES20.glGetAttribLocation(program, "aPos")
        aTex = GLES20.glGetAttribLocation(program, "aTex")
        uMvp = GLES20.glGetUniformLocation(program, "uMvp")
        uTex = GLES20.glGetUniformLocation(program, "uTex")
        uTint = GLES20.glGetUniformLocation(program, "uTint")
        uAlpha = GLES20.glGetUniformLocation(program, "uAlpha")

        val bmp = renderTextBitmap("Vexo Made ts")
        aspectOfText = bmp.width.toFloat() / bmp.height.toFloat()
        texId = uploadTexture(bmp)
        bmp.recycle()

        quad = makeQuad(aspectOfText)
        startNs = System.nanoTime()
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        val aspect = width.toFloat() / height.toFloat()
        Matrix.perspectiveM(projection, 0, 42f, aspect, 0.1f, 100f)
        Matrix.setLookAtM(view, 0, 0f, 0f, 6f, 0f, 0f, 0f, 0f, 1f, 0f)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

        val t = (System.nanoTime() - startNs) / 1_000_000_000f
        val total = 5.2f
        if (t >= total && !finished) {
            finished = true
            onFinished()
            return
        }

        // timeline: swing-in (0..1.4s), orbit+hold (..3.8s), fade-out (..5.2s)
        val swing = easeOutBack(min(t / 1.4f, 1f))
        val orbit = (t * 18f) * (Math.PI.toFloat() / 180f)
        val alpha = when {
            t < 0.4f -> t / 0.4f
            t > 4.2f -> ((total - t) / 1.0f).coerceIn(0f, 1f)
            else -> 1f
        }

        GLES20.glUseProgram(program)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glUniform1i(uTex, 0)

        val q = quad ?: return
        q.position(0)
        GLES20.glEnableVertexAttribArray(aPos)
        GLES20.glVertexAttribPointer(aPos, 3, GLES20.GL_FLOAT, false, 20, q)
        q.position(3)
        GLES20.glEnableVertexAttribArray(aTex)
        GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 20, q)

        // draw back-to-front so blending + depth look right
        for (i in slices - 1 downTo 0) {
            Matrix.setIdentityM(model, 0)
            val yaw = (-20f + swing * 20f) + Math.toDegrees(orbit.toDouble()).toFloat() * 0.25f
            Matrix.translateM(model, 0, 0f, (1f - swing) * -1.2f, -i * sliceGap)
            Matrix.rotateM(model, 0, yaw, 0f, 1f, 0f)
            Matrix.rotateM(model, 0, -6f, 1f, 0f, 0f)
            val scale = 2.4f
            Matrix.scaleM(model, 0, scale, scale, scale)

            Matrix.multiplyMM(tmp, 0, view, 0, model, 0)
            Matrix.multiplyMM(mvp, 0, projection, 0, tmp, 0)
            GLES20.glUniformMatrix4fv(uMvp, 1, false, mvp, 0)

            val depth = i.toFloat() / slices
            if (i == 0) {
                GLES20.glUniform3f(uTint, 1f, 1f, 1f)        // bright front face
            } else {
                val g = 0.28f + 0.35f * (1f - depth)          // darker toward the back
                GLES20.glUniform3f(uTint, g * 0.55f, g * 0.75f, g)
            }
            GLES20.glUniform1f(uAlpha, alpha)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        }

        GLES20.glDisableVertexAttribArray(aPos)
        GLES20.glDisableVertexAttribArray(aTex)
    }

    // --- helpers ---------------------------------------------------------------

    private fun renderTextBitmap(text: String): Bitmap {
        val h = 256
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = h * 0.62f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        val w = (paint.measureText(text) + h * 0.3f).toInt()
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val fm = paint.fontMetrics
        val baseline = h / 2f - (fm.ascent + fm.descent) / 2f
        // soft glow then crisp fill
        paint.setShadowLayer(h * 0.08f, 0f, 0f, Color.parseColor("#6E8BFF"))
        c.drawText(text, h * 0.15f, baseline, paint)
        paint.clearShadowLayer()
        c.drawText(text, h * 0.15f, baseline, paint)
        return bmp
    }

    private fun makeQuad(aspect: Float): FloatBuffer {
        val hx = aspect * 0.5f
        val hy = 0.5f
        // x, y, z, u, v  (triangle strip)
        val v = floatArrayOf(
            -hx, -hy, 0f, 0f, 1f,
             hx, -hy, 0f, 1f, 1f,
            -hx,  hy, 0f, 0f, 0f,
             hx,  hy, 0f, 1f, 0f,
        )
        return ByteBuffer.allocateDirect(v.size * 4).order(ByteOrder.nativeOrder())
            .asFloatBuffer().apply { put(v); position(0) }
    }

    private fun uploadTexture(bmp: Bitmap): Int {
        val ids = IntArray(1)
        GLES20.glGenTextures(1, ids, 0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, ids[0])
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
        return ids[0]
    }

    private fun buildProgram(vs: String, fs: String): Int {
        val v = compile(GLES20.GL_VERTEX_SHADER, vs)
        val f = compile(GLES20.GL_FRAGMENT_SHADER, fs)
        return GLES20.glCreateProgram().also {
            GLES20.glAttachShader(it, v)
            GLES20.glAttachShader(it, f)
            GLES20.glLinkProgram(it)
        }
    }

    private fun compile(type: Int, src: String): Int =
        GLES20.glCreateShader(type).also {
            GLES20.glShaderSource(it, src)
            GLES20.glCompileShader(it)
        }

    private fun easeOutBack(x: Float): Float {
        val c1 = 1.70158f; val c3 = c1 + 1f
        val p = x - 1f
        return 1f + c3 * p * p * p + c1 * p * p
    }

    companion object {
        private const val VERT = """
            uniform mat4 uMvp;
            attribute vec4 aPos;
            attribute vec2 aTex;
            varying vec2 vTex;
            void main() {
                vTex = aTex;
                gl_Position = uMvp * aPos;
            }
        """
        private const val FRAG = """
            precision mediump float;
            uniform sampler2D uTex;
            uniform vec3 uTint;
            uniform float uAlpha;
            varying vec2 vTex;
            void main() {
                vec4 c = texture2D(uTex, vTex);
                gl_FragColor = vec4(c.rgb * uTint, c.a * uAlpha);
            }
        """
    }
}
