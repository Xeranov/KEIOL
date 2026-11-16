package com.keiol.mobile;

import android.util.Log;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;

/**
 * Local Media Server & DNS-over-HTTPS Proxy for KEIOL Mobile
 * Runs a lightweight embedded HTTP proxy on 127.0.0.1:9876 inside the Android process.
 * 
 * Safety & Resilience:
 * 1. Startup and socket operations run strictly in background daemon threads,
 *    guaranteeing ZERO NetworkOnMainThreadException on Android UI thread.
 * 2. Catches all Throwable exceptions in each connection handler to guarantee
 *    no worker thread crashes can ever compromise the host application process.
 * 3. Bypasses Indonesian ISP DNS hijacking/poisoning by routing streaming API requests
 *    directly to Cloudflare edge IPs with valid TLS SNI and certificate verification.
 * 4. Proxies HLS master playlists, variant playlists, and video segments (.ts/fMP4)
 *    injecting required Referer and Origin headers to avoid CDN 403 Forbidden.
 * 5. Provides HTTP 206 Partial Content / Range request streaming to the WebView HTML5 video player.
 */
public class LocalMediaServer {
    private static final String TAG = "LocalMediaServer";
    private static final LocalMediaServer INSTANCE = new LocalMediaServer();

    private static final int DEFAULT_PORT = 9876;
    private static final String TARGET_HOST = "z2.idlixku.com";
    private static final String DEFAULT_REFERER = "https://z2.idlixku.com/";
    private static final String USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

    // Direct Cloudflare Anycast IPs for the streaming API host (immune to ISP DNS poisoning)
    private static final String[] STATIC_CLOUDFLARE_IPS = new String[] {
        "104.26.4.185",
        "104.26.5.185",
        "172.67.73.54"
    };

    private final List<String> resolvedIps = new CopyOnWriteArrayList<>(Arrays.asList(STATIC_CLOUDFLARE_IPS));
    private int ipIndex = 0;

    private ServerSocket serverSocket;
    private ExecutorService threadPool;
    private volatile boolean isRunning = false;
    private int activePort = DEFAULT_PORT;

    private LocalMediaServer() {}

    public static LocalMediaServer getInstance() {
        return INSTANCE;
    }

    /**
     * Start the server asynchronously on a dedicated background thread.
     * Guaranteed safe to call from Activity.onCreate() on Main Thread.
     */
    public synchronized void start(final int preferredPort) {
        if (isRunning) return;
        isRunning = true;
        activePort = preferredPort > 0 ? preferredPort : DEFAULT_PORT;

        new Thread(() -> {
            try {
                threadPool = Executors.newCachedThreadPool();
                int port = activePort;

                try {
                    serverSocket = new ServerSocket();
                    serverSocket.setReuseAddress(true);
                    serverSocket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 100);
                    activePort = port;
                } catch (Throwable e) {
                    Log.w(TAG, "Port " + port + " unavailable, falling back to dynamic port: " + e.getMessage());
                    try {
                        serverSocket = new ServerSocket(0, 100, InetAddress.getByName("127.0.0.1"));
                        activePort = serverSocket.getLocalPort();
                    } catch (Throwable ex) {
                        Log.e(TAG, "Failed to bind LocalMediaServer socket", ex);
                        isRunning = false;
                        return;
                    }
                }

                Log.i(TAG, "LocalMediaServer running on 127.0.0.1:" + activePort);

                // Background dynamic DoH resolver
                threadPool.execute(this::resolveDohAsync);

                // Main accept loop
                while (isRunning && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket clientSocket = serverSocket.accept();
                        clientSocket.setSoTimeout(30000);
                        clientSocket.setTcpNoDelay(true);
                        threadPool.execute(() -> handleClient(clientSocket));
                    } catch (Throwable e) {
                        if (!isRunning) break;
                        Log.w(TAG, "Accept error: " + e.getMessage());
                    }
                }
            } catch (Throwable t) {
                Log.e(TAG, "Fatal error in LocalMediaServer startup", t);
                isRunning = false;
            }
        }, "LocalMediaServer-Thread").start();
    }

    public synchronized void stop() {
        isRunning = false;
        try {
            if (serverSocket != null) {
                serverSocket.close();
                serverSocket = null;
            }
        } catch (Throwable ignored) {}
        try {
            if (threadPool != null) {
                threadPool.shutdownNow();
                threadPool = null;
            }
        } catch (Throwable ignored) {}
        Log.i(TAG, "LocalMediaServer stopped");
    }

    public int getPort() {
        return activePort;
    }

    /**
     * Resolves host via Google DoH in background and prepends healthy IPs
     */
    private void resolveDohAsync() {
        try {
            URL url = new URL("https://dns.google/resolve?name=" + TARGET_HOST + "&type=A");
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/dns-json");
            if (conn.getResponseCode() == 200) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                reader.close();

                String json = sb.toString();
                List<String> newIps = new ArrayList<>();
                int idx = 0;
                while ((idx = json.indexOf("\"data\":\"", idx)) != -1) {
                    idx += 8;
                    int end = json.indexOf("\"", idx);
                    if (end != -1) {
                        String ip = json.substring(idx, end);
                        if (ip.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$") && !ip.equals("36.86.63.185") && !ip.startsWith("202.")) {
                            newIps.add(ip);
                        }
                        idx = end;
                    }
                }
                if (!newIps.isEmpty()) {
                    resolvedIps.clear();
                    resolvedIps.addAll(newIps);
                    Log.i(TAG, "DoH resolved " + TARGET_HOST + " to: " + newIps);
                }
            }
        } catch (Throwable e) {
            Log.w(TAG, "DoH resolution skipped, using static Cloudflare IPs: " + e.getMessage());
        }
    }

    private void handleClient(Socket socket) {
        try (
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream()
        ) {
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.ROOT);
            String rawUri = parts[1];

            // Parse headers
            Map<String, String> headers = new HashMap<>();
            String hLine;
            int contentLength = 0;
            while ((hLine = reader.readLine()) != null && !hLine.isEmpty()) {
                int colon = hLine.indexOf(':');
                if (colon > 0) {
                    String name = hLine.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    String val = hLine.substring(colon + 1).trim();
                    headers.put(name, val);
                    if (name.equals("content-length")) {
                        try {
                            contentLength = Integer.parseInt(val);
                        } catch (NumberFormatException ignored) {}
                    }
                }
            }

            // Handle CORS preflight OPTIONS
            if (method.equals("OPTIONS")) {
                sendCorsOptionsResponse(out);
                return;
            }

            // Read POST/PUT request body if present
            byte[] bodyBytes = null;
            if (contentLength > 0) {
                bodyBytes = new byte[contentLength];
                int totalRead = 0;
                while (totalRead < contentLength) {
                    int r = in.read(bodyBytes, totalRead, contentLength - totalRead);
                    if (r == -1) break;
                    totalRead += r;
                }
            }

            // Route request
            if (rawUri.startsWith("/api/")) {
                proxyApiRequest(method, rawUri, headers, bodyBytes, out);
            } else if (rawUri.startsWith("/hls/master.m3u8")) {
                proxyHlsMaster(rawUri, headers, out);
            } else if (rawUri.startsWith("/hls/playlist.m3u8")) {
                proxyHlsPlaylist(rawUri, headers, out);
            } else if (rawUri.startsWith("/hls/segment")) {
                proxyHlsSegment(rawUri, headers, out);
            } else if (rawUri.startsWith("/proxy-media")) {
                proxyGenericMedia(rawUri, headers, out);
            } else {
                sendSimpleResponse(out, 404, "text/plain", "Not Found\n".getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable e) {
            Log.w(TAG, "Client handle notice: " + e.getMessage());
        } finally {
            try {
                socket.close();
            } catch (Throwable ignored) {}
        }
    }

    private void sendCorsOptionsResponse(OutputStream out) throws IOException {
        String resp = "HTTP/1.1 204 No Content\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, HEAD\r\n" +
            "Access-Control-Allow-Headers: *\r\n" +
            "Access-Control-Max-Age: 86400\r\n" +
            "Content-Length: 0\r\n" +
            "Connection: close\r\n\r\n";
        out.write(resp.getBytes(StandardCharsets.UTF_8));
        out.flush();
    }

    private void sendSimpleResponse(OutputStream out, int status, String contentType, byte[] data) throws IOException {
        String statusText = status == 200 ? "OK" : (status == 404 ? "Not Found" : "Error");
        String resp = "HTTP/1.1 " + status + " " + statusText + "\r\n" +
            "Content-Type: " + contentType + "\r\n" +
            "Content-Length: " + (data != null ? data.length : 0) + "\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Connection: close\r\n\r\n";
        out.write(resp.getBytes(StandardCharsets.UTF_8));
        if (data != null && data.length > 0) {
            out.write(data);
        }
        out.flush();
    }

    /**
     * Proxy streaming REST API directly to Cloudflare edge IPs using custom SSLSocketFactory
     */
    private void proxyApiRequest(String method, String rawUri, Map<String, String> headers, byte[] bodyBytes, OutputStream clientOut) {
        try {
            String targetUrl = "https://" + TARGET_HOST + rawUri;
            URL url = new URL(targetUrl);
            HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
            conn.setSSLSocketFactory(new DnsBypassSocketFactory(TARGET_HOST, resolvedIps));
            conn.setRequestMethod(method);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);
            conn.setInstanceFollowRedirects(true);

            // Forward headers
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", DEFAULT_REFERER);
            conn.setRequestProperty("Origin", "https://" + TARGET_HOST);
            conn.setRequestProperty("Accept", "application/json, text/plain, */*");
            conn.setRequestProperty("Accept-Language", "id,en-US;q=0.9,en;q=0.8");

            if (headers.containsKey("cookie")) {
                conn.setRequestProperty("Cookie", headers.get("cookie"));
            }
            if (headers.containsKey("content-type")) {
                conn.setRequestProperty("Content-Type", headers.get("content-type"));
            }

            if (bodyBytes != null && bodyBytes.length > 0) {
                conn.setDoOutput(true);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bodyBytes);
                }
            }

            int statusCode = conn.getResponseCode();
            InputStream is = statusCode >= 400 ? conn.getErrorStream() : conn.getInputStream();
            byte[] responseData = is != null ? readAllBytes(is) : new byte[0];

            StringBuilder headerBuilder = new StringBuilder();
            headerBuilder.append("HTTP/1.1 ").append(statusCode).append(" ").append(conn.getResponseMessage() != null ? conn.getResponseMessage() : "OK").append("\r\n");
            headerBuilder.append("Access-Control-Allow-Origin: *\r\n");
            headerBuilder.append("Access-Control-Allow-Headers: *\r\n");
            headerBuilder.append("Content-Length: ").append(responseData.length).append("\r\n");

            String cType = conn.getContentType();
            headerBuilder.append("Content-Type: ").append(cType != null ? cType : "application/json; charset=utf-8").append("\r\n");

            // Forward Set-Cookie headers
            Map<String, List<String>> resHeaders = conn.getHeaderFields();
            if (resHeaders != null) {
                for (Map.Entry<String, List<String>> entry : resHeaders.entrySet()) {
                    if ("set-cookie".equalsIgnoreCase(entry.getKey()) && entry.getValue() != null) {
                        for (String sc : entry.getValue()) {
                            headerBuilder.append("Set-Cookie: ").append(sc).append("\r\n");
                        }
                    }
                }
            }
            headerBuilder.append("Connection: close\r\n\r\n");

            clientOut.write(headerBuilder.toString().getBytes(StandardCharsets.UTF_8));
            if (responseData.length > 0) {
                clientOut.write(responseData);
            }
            clientOut.flush();
        } catch (Throwable e) {
            Log.e(TAG, "API proxy notice: " + e.getMessage());
            try {
                byte[] errData = ("{\"error\":\"Proxy error: " + e.getMessage() + "\"}").getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(clientOut, 502, "application/json", errData);
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Proxy HLS Master Playlist: Rewrites sub-playlists to /hls/playlist.m3u8
     */
    private void proxyHlsMaster(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            if (targetUrl == null || targetUrl.isEmpty()) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Missing url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }

            URL url = new URL(targetUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            if (conn instanceof HttpsURLConnection && targetUrl.contains(TARGET_HOST)) {
                ((HttpsURLConnection) conn).setSSLSocketFactory(new DnsBypassSocketFactory(TARGET_HOST, resolvedIps));
            }
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", DEFAULT_REFERER);
            conn.setRequestProperty("Origin", "https://" + TARGET_HOST);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            int status = conn.getResponseCode();
            if (status >= 400) {
                sendSimpleResponse(clientOut, status, "text/plain", ("Upstream returned " + status).getBytes(StandardCharsets.UTF_8));
                return;
            }

            String manifestText = new String(readAllBytes(conn.getInputStream()), StandardCharsets.UTF_8);
            String token = "";
            int qIdx = targetUrl.indexOf('?');
            if (qIdx != -1) {
                token = targetUrl.substring(qIdx + 1);
            }

            final String base = targetUrl;
            final String tok = token;
            String[] lines = manifestText.split("\\r?\\n");
            StringBuilder rewritten = new StringBuilder();

            for (String line : lines) {
                String trimmed = line.trim();
                if (trimmed.contains("URI=\"")) {
                    int start = trimmed.indexOf("URI=\"") + 5;
                    int end = trimmed.indexOf("\"", start);
                    if (start > 4 && end > start) {
                        String rel = trimmed.substring(start, end);
                        String abs = resolveRelativeUrl(base, rel);
                        String proxyLine = trimmed.substring(0, start) +
                            "http://127.0.0.1:" + activePort + "/hls/playlist.m3u8?url=" + URLEncoder.encode(abs, "UTF-8") +
                            (tok.isEmpty() ? "" : "&token=" + URLEncoder.encode(tok, "UTF-8")) +
                            trimmed.substring(end);
                        rewritten.append(proxyLine).append("\n");
                        continue;
                    }
                }
                if (!trimmed.isEmpty() && !trimmed.startsWith("#")) {
                    String abs = resolveRelativeUrl(base, trimmed);
                    String proxySub = "http://127.0.0.1:" + activePort + "/hls/playlist.m3u8?url=" + URLEncoder.encode(abs, "UTF-8") +
                        (tok.isEmpty() ? "" : "&token=" + URLEncoder.encode(tok, "UTF-8"));
                    rewritten.append(proxySub).append("\n");
                    continue;
                }
                rewritten.append(line).append("\n");
            }

            byte[] outBytes = rewritten.toString().getBytes(StandardCharsets.UTF_8);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl", outBytes);
        } catch (Throwable e) {
            Log.e(TAG, "Master proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("Master proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Proxy HLS Variant Playlist: Rewrites segment URIs to /hls/segment
     */
    private void proxyHlsPlaylist(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            String token = query.get("token");
            if (targetUrl == null || targetUrl.isEmpty()) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Missing url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String fullUrl = targetUrl;
            if (token != null && !token.isEmpty() && !targetUrl.contains("t=")) {
                fullUrl = targetUrl + (targetUrl.contains("?") ? "&" : "?") + token;
            }

            URL url = new URL(fullUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            if (conn instanceof HttpsURLConnection && fullUrl.contains(TARGET_HOST)) {
                ((HttpsURLConnection) conn).setSSLSocketFactory(new DnsBypassSocketFactory(TARGET_HOST, resolvedIps));
            }
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", DEFAULT_REFERER);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            int status = conn.getResponseCode();
            if (status >= 400) {
                sendSimpleResponse(clientOut, status, "text/plain", ("Upstream returned " + status).getBytes(StandardCharsets.UTF_8));
                return;
            }

            String playlistText = new String(readAllBytes(conn.getInputStream()), StandardCharsets.UTF_8);
            final String base = fullUrl;
            String[] lines = playlistText.split("\\r?\\n");
            StringBuilder rewritten = new StringBuilder();

            for (String line : lines) {
                String trimmed = line.trim();
                if (trimmed.startsWith("#EXT-X-MAP:URI=\"")) {
                    int start = 16;
                    int end = trimmed.indexOf("\"", start);
                    if (end > start) {
                        String rel = trimmed.substring(start, end);
                        String abs = resolveRelativeUrl(base, rel);
                        if (token != null && !token.isEmpty() && !abs.contains("t=")) {
                            abs += (abs.contains("?") ? "&" : "?") + token;
                        }
                        String segLine = trimmed.substring(0, start) +
                            "http://127.0.0.1:" + activePort + "/hls/segment?url=" + URLEncoder.encode(abs, "UTF-8") +
                            trimmed.substring(end);
                        rewritten.append(segLine).append("\n");
                        continue;
                    }
                }
                if (!trimmed.isEmpty() && !trimmed.startsWith("#")) {
                    String abs = resolveRelativeUrl(base, trimmed);
                    if (token != null && !token.isEmpty() && !abs.contains("t=")) {
                        abs += (abs.contains("?") ? "&" : "?") + token;
                    }
                    String proxySeg = "http://127.0.0.1:" + activePort + "/hls/segment?url=" + URLEncoder.encode(abs, "UTF-8");
                    rewritten.append(proxySeg).append("\n");
                    continue;
                }
                rewritten.append(line).append("\n");
            }

            byte[] outBytes = rewritten.toString().getBytes(StandardCharsets.UTF_8);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl", outBytes);
        } catch (Throwable e) {
            Log.e(TAG, "Playlist proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("Playlist proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Proxy HLS Segment: Streams binary video chunks with Range and Referer support
     */
    private void proxyHlsSegment(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            if (targetUrl == null || targetUrl.isEmpty()) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Missing url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }

            URL url = new URL(targetUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            if (conn instanceof HttpsURLConnection && targetUrl.contains(TARGET_HOST)) {
                ((HttpsURLConnection) conn).setSSLSocketFactory(new DnsBypassSocketFactory(TARGET_HOST, resolvedIps));
            }
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", DEFAULT_REFERER);
            conn.setRequestProperty("Accept", "*/*");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);

            if (headers.containsKey("range")) {
                conn.setRequestProperty("Range", headers.get("range"));
            }

            int statusCode = conn.getResponseCode();
            StringBuilder respHeaders = new StringBuilder();
            respHeaders.append("HTTP/1.1 ").append(statusCode).append(" ")
                .append(conn.getResponseMessage() != null ? conn.getResponseMessage() : (statusCode == 206 ? "Partial Content" : "OK"))
                .append("\r\n");

            respHeaders.append("Access-Control-Allow-Origin: *\r\n");
            respHeaders.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            respHeaders.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");

            String cType = conn.getContentType();
            respHeaders.append("Content-Type: ").append(cType != null ? cType : "video/mp2t").append("\r\n");

            String cLength = conn.getHeaderField("Content-Length");
            if (cLength != null) respHeaders.append("Content-Length: ").append(cLength).append("\r\n");

            String cRange = conn.getHeaderField("Content-Range");
            if (cRange != null) respHeaders.append("Content-Range: ").append(cRange).append("\r\n");

            String acceptRanges = conn.getHeaderField("Accept-Ranges");
            respHeaders.append("Accept-Ranges: ").append(acceptRanges != null ? acceptRanges : "bytes").append("\r\n");
            respHeaders.append("Connection: close\r\n\r\n");

            clientOut.write(respHeaders.toString().getBytes(StandardCharsets.UTF_8));
            clientOut.flush();

            try (InputStream is = statusCode >= 400 ? conn.getErrorStream() : conn.getInputStream()) {
                if (is != null) {
                    byte[] buf = new byte[32768];
                    int r;
                    while ((r = is.read(buf)) != -1) {
                        clientOut.write(buf, 0, r);
                    }
                    clientOut.flush();
                }
            }
        } catch (Throwable e) {
            Log.w(TAG, "Segment stream notice: " + e.getMessage());
        }
    }

    /**
     * Proxy generic media (e.g. WebVTT subtitles, poster images)
     */
    private void proxyGenericMedia(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            String referer = query.get("referer");
            if (targetUrl == null || targetUrl.isEmpty()) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Missing url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }

            URL url = new URL(targetUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            if (conn instanceof HttpsURLConnection && targetUrl.contains(TARGET_HOST)) {
                ((HttpsURLConnection) conn).setSSLSocketFactory(new DnsBypassSocketFactory(TARGET_HOST, resolvedIps));
            }
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", referer != null && !referer.isEmpty() ? referer : DEFAULT_REFERER);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            int status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            byte[] data = is != null ? readAllBytes(is) : new byte[0];
            String cType = conn.getContentType();

            sendSimpleResponse(clientOut, status, cType != null ? cType : "text/plain", data);
        } catch (Throwable e) {
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("Media proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    private static Map<String, String> parseQueryParams(String uri) {
        Map<String, String> map = new HashMap<>();
        int q = uri.indexOf('?');
        if (q == -1 || q == uri.length() - 1) return map;
        String qs = uri.substring(q + 1);
        String[] pairs = qs.split("&");
        for (String pair : pairs) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    map.put(k, v);
                } catch (Throwable ignored) {}
            }
        }
        return map;
    }

    private static String resolveRelativeUrl(String baseUrl, String relUrl) {
        try {
            return new URL(new URL(baseUrl), relUrl).toString();
        } catch (Throwable e) {
            return relUrl;
        }
    }

    private static byte[] readAllBytes(InputStream is) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int r;
        while ((r = is.read(buffer)) != -1) {
            baos.write(buffer, 0, r);
        }
        return baos.toByteArray();
    }

    /**
     * Custom SSLSocketFactory that connects TCP socket directly to Cloudflare edge IPs,
     * while preserving targetHost as SNI and peer identity so TLS certificate verification passes!
     */
    private static class DnsBypassSocketFactory extends SSLSocketFactory {
        private final SSLSocketFactory defaultFactory;
        private final String targetHost;
        private final List<String> targetIps;
        private int ipIndex = 0;

        public DnsBypassSocketFactory(String targetHost, List<String> targetIps) {
            this.defaultFactory = (SSLSocketFactory) SSLSocketFactory.getDefault();
            this.targetHost = targetHost;
            if (targetIps != null && !targetIps.isEmpty()) {
                this.targetIps = targetIps;
            } else {
                this.targetIps = Arrays.asList(STATIC_CLOUDFLARE_IPS);
            }
        }

        private String getNextIp() {
            int size = targetIps.size();
            if (size == 0) return STATIC_CLOUDFLARE_IPS[0];
            int idx = (ipIndex++ & 0x7FFFFFFF) % size;
            return targetIps.get(idx);
        }

        @Override
        public String[] getDefaultCipherSuites() {
            return defaultFactory.getDefaultCipherSuites();
        }

        @Override
        public String[] getSupportedCipherSuites() {
            return defaultFactory.getSupportedCipherSuites();
        }

        @Override
        public Socket createSocket(Socket s, String host, int port, boolean autoClose) throws IOException {
            return defaultFactory.createSocket(s, host, port, autoClose);
        }

        @Override
        public Socket createSocket(String host, int port) throws IOException {
            if (host.equalsIgnoreCase(targetHost) || host.endsWith("." + targetHost)) {
                String ip = getNextIp();
                Socket rawSocket = new Socket();
                rawSocket.connect(new InetSocketAddress(ip, port), 10000);
                return defaultFactory.createSocket(rawSocket, host, port, true);
            }
            return defaultFactory.createSocket(host, port);
        }

        @Override
        public Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
            if (host.equalsIgnoreCase(targetHost) || host.endsWith("." + targetHost)) {
                String ip = getNextIp();
                Socket rawSocket = new Socket();
                rawSocket.bind(new InetSocketAddress(localHost, localPort));
                rawSocket.connect(new InetSocketAddress(ip, port), 10000);
                return defaultFactory.createSocket(rawSocket, host, port, true);
            }
            return defaultFactory.createSocket(host, port, localHost, localPort);
        }

        @Override
        public Socket createSocket(InetAddress host, int port) throws IOException {
            return defaultFactory.createSocket(host, port);
        }

        @Override
        public Socket createSocket(InetAddress address, int port, InetAddress localAddress, int localPort) throws IOException {
            return defaultFactory.createSocket(address, port, localAddress, localPort);
        }
    }
}
