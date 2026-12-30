package com.ekrani.iptv

import android.content.Context
import android.util.Log
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

/* An APK downloaded from the subscriber's own address on ontv.ge carries a one-time key: an extra entry in the
   "APK Signing Block", which the signature does not cover (PersonalApk.php on the site puts it there).
   With it the TV connects to the account without the QR code. The usual APK has none. */
object InstallKey {
    private const val ID = 0x4F6E5476

    fun read(c: Context): String = try {
        find(c.applicationInfo.sourceDir)
    } catch (e: Exception) {
        Log.w("OnTV", "install key", e)
        ""
    }

    private fun find(path: String): String = RandomAccessFile(path, "r").use { f ->
        fun part(at: Long, n: Int): ByteBuffer {
            val b = ByteArray(n)
            f.seek(at)
            f.readFully(b)
            return ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
        }
        // the end record of the ZIP; a comment after it is possible but ours has none
        val n = minOf(f.length(), 4096L).toInt()
        val tail = part(f.length() - n, n)
        val end = (n - 22 downTo 0).firstOrNull { tail.getInt(it) == 0x06054B50 } ?: return ""
        val dir = tail.getInt(end + 16).toLong() and 0xFFFFFFFFL
        val foot = part(dir - 24, 24)
        val size = foot.getLong(0)
        if (String(foot.array(), 8, 16, Charsets.US_ASCII) != "APK Sig Block 42" || size !in 24..1_000_000 || size > dir - 8) return ""
        val pairs = part(dir - size, (size - 24).toInt())
        var p = 0
        while (p + 12 <= pairs.capacity()) {
            val len = pairs.getLong(p)
            if (len < 4 || len > pairs.capacity() - p - 8) return ""
            if (pairs.getInt(p + 8) == ID) return String(pairs.array(), p + 12, len.toInt() - 4, Charsets.US_ASCII)
            p += 8 + len.toInt()
        }
        ""
    }
}
