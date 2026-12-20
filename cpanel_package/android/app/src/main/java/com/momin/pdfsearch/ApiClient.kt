package com.momin.pdfsearch

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Shared REST API Client connecting the Android app to the same
 * MOMIN PDF SEARCH backend (PHP 8.2 cPanel or Node.js Express).
 */
class ApiClient(private val baseUrl: String = BuildConfig.API_BASE_URL) {

    suspend fun search(
        query: String,
        mode: String = "name",
        district: String = "",
        upazila: String = "",
        bearerToken: String? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        val qs = buildString {
            append("?q=").append(URLEncoder.encode(query, "UTF-8"))
            append("&mode=").append(URLEncoder.encode(mode, "UTF-8"))
            if (district.isNotBlank()) append("&district=").append(URLEncoder.encode(district, "UTF-8"))
            if (upazila.isNotBlank()) append("&upazila=").append(URLEncoder.encode(upazila, "UTF-8"))
        }
        val url = URL("${baseUrl.trimEnd('/')}/api/search$qs")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 20000
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
        }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        conn.disconnect()
        JSONObject(text)
    }

    suspend fun fetchGeoTree(): JSONObject = withContext(Dispatchers.IO) {
        val url = URL("${baseUrl.trimEnd('/')}/api/geo")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
        }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        conn.disconnect()
        JSONObject(text)
    }
}
