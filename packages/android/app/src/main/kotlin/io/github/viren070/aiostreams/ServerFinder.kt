package io.github.viren070.aiostreams

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException

object ServerFinder {
    private const val PORT = 7359
    private const val LISTEN_MS = 2000L
    private val question = "who is JellyfinServer?".toByteArray()

    fun answer(): JsonObject = buildJsonObject {
        put("type", "servers-found")
        put("servers", JsonArray(runCatching(::find).getOrDefault(emptyList())))
    }

    private fun find(): List<JsonObject> = DatagramSocket().use { socket ->
        socket.broadcast = true
        // 255.255.255.255 leaves by only one network on some devices.
        val targets = buildSet {
            add(InetAddress.getByName("255.255.255.255"))
            NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { it.interfaceAddresses }
                .mapNotNullTo(this) { it.broadcast }
        }
        for (target in targets) {
            runCatching { socket.send(DatagramPacket(question, question.size, target, PORT)) }
        }
        val found = LinkedHashMap<String, JsonObject>()
        val deadline = System.currentTimeMillis() + LISTEN_MS
        val buffer = ByteArray(4096)
        while (true) {
            val left = deadline - System.currentTimeMillis()
            if (left <= 0) break
            socket.soTimeout = left.toInt()
            val packet = DatagramPacket(buffer, buffer.size)
            try {
                socket.receive(packet)
            } catch (_: SocketTimeoutException) {
                break
            }
            val server = runCatching {
                Json.parseToJsonElement(String(packet.data, 0, packet.length)).jsonObject
            }.getOrNull() ?: continue
            val address = server["Address"]?.jsonPrimitive?.contentOrNull ?: continue
            val name = server["Name"]?.jsonPrimitive?.contentOrNull ?: continue
            val id = server["Id"]?.jsonPrimitive?.contentOrNull ?: address
            found.getOrPut(id) {
                buildJsonObject {
                    put("id", id)
                    put("name", name)
                    put("address", address)
                }
            }
        }
        found.values.toList()
    }
}
