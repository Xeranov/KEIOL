package com.keiol.mobile;

import android.util.Log;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;

/**
 * Local Media Server & DNS-over-HTTPS Direct Edge Proxy for KEIOL Mobile
 * Runs a lightweight embedded HTTP proxy on 127.0.0.1:9876 inside the Android process.
 * 
 * Safety & Resilience:
 * 1. Startup and socket operations run strictly in background daemon threads,
 *    guaranteeing ZERO NetworkOnMainThreadException on Android UI thread.
 * 2. Catches all Throwable exceptions in each connection handler to guarantee
 *    no worker thread crashes can ever compromise the host application process.
 * 3. Bypasses Indonesian ISP DNS hijacking/poisoning by routing streaming API
 *    and comic catalog requests directly to Cloudflare and Sucuri edge IPs via TLS SNI sockets,
 *    completely circumventing Android's system DNS.
 * 4. Proxies HLS master playlists, variant playlists, and video segments (.ts/fMP4)
 *    injecting required Referer and Origin headers to avoid CDN 403 Forbidden.
 * 5. Provides HTTP 206 Partial Content / Range request streaming to the WebView HTML5 video player.
 */
public class LocalMediaServer {
    private static final String TAG = "LocalMediaServer";
    private static final LocalMediaServer INSTANCE = new LocalMediaServer();

    private static final int DEFAULT_PORT = 9876;
    private static final String FILM_HOST = "z3.idlixku.com";
    private static final String FILM_REFERER = "https://z3.idlixku.com/";
    private static final String KOMIKTAP_HOST = "komiktap.info";
    private static final String KOMIKTAP_REFERER = "https://komiktap.info/";

    private static final String USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
    private static final String BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8";

    // Direct Cloudflare Anycast IPs for the streaming API host (immune to ISP DNS poisoning)
    private static final String[] STATIC_CLOUDFLARE_IPS = new String[] {
        "104.26.4.185",
        "104.26.5.185",
        "172.67.73.54"
    };

    // Direct Sucuri Edge IPs for mature comics host (immune to ISP DNS poisoning)
    private static final String[] STATIC_KOMIKTAP_IPS = new String[] {
        "192.124.249.160",
        "192.124.249.10"
    };

    private final List<String> resolvedFilmIps = new CopyOnWriteArrayList<>(Arrays.asList(STATIC_CLOUDFLARE_IPS));
    private final List<String> resolvedKomiktapIps = new CopyOnWriteArrayList<>(Arrays.asList(STATIC_KOMIKTAP_IPS));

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
                        clientSocket.setSoTimeout(35000);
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
        resolveDohHost(FILM_HOST, resolvedFilmIps);
        resolveDohHost(KOMIKTAP_HOST, resolvedKomiktapIps);
    }

    private void resolveDohHost(String host, List<String> targetList) {
        try {
            URL url = new URL("https://dns.google/resolve?name=" + host + "&type=A");
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/dns-json");
            conn.setRequestProperty("User-Agent", USER_AGENT);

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
                    targetList.clear();
                    targetList.addAll(newIps);
                    Log.i(TAG, "DoH resolved " + host + " to: " + newIps);
                }
            }
        } catch (Throwable e) {
            Log.w(TAG, "DoH resolution skipped for " + host + ": " + e.getMessage());
        }
    }

    private void handleClient(Socket socket) {
        try (
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream()
        ) {
            ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
            String requestLine = readLine(in, lineBuf);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.ROOT);
            String rawUri = parts[1];

            // Parse headers
            Map<String, String> headers = new HashMap<>();
            String hLine;
            int contentLength = 0;
            while ((hLine = readLine(in, lineBuf)) != null && !hLine.isEmpty()) {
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
                forwardDirectSsl(FILM_HOST, resolvedFilmIps, rawUri, method, headers, bodyBytes, FILM_REFERER, "application/json, text/plain, */*", out);
            } else if (rawUri.startsWith("/proxy-film")) {
                String sub = rawUri.substring("/proxy-film".length());
                if (sub.isEmpty()) sub = "/";
                forwardDirectSsl(FILM_HOST, resolvedFilmIps, sub, method, headers, bodyBytes, FILM_REFERER, "application/json, text/plain, */*", out);
            } else if (rawUri.startsWith("/proxy-komiktap")) {
                String sub = rawUri.substring("/proxy-komiktap".length());
                if (sub.isEmpty()) sub = "/";
                forwardDirectSsl(KOMIKTAP_HOST, resolvedKomiktapIps, sub, method, headers, bodyBytes, KOMIKTAP_REFERER, BROWSER_ACCEPT, out);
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
        String statusText = status == 200 ? "OK" : (status == 404 ? "Not Found" : (status == 502 ? "Bad Gateway" : "Error"));
        String resp = "HTTP/1.1 " + status + " " + statusText + "\r\n" +
            "Content-Type: " + contentType + "\r\n" +
            "Content-Length: " + (data != null ? data.length : 0) + "\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Access-Control-Allow-Headers: *\r\n" +
            "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, HEAD\r\n" +
            "Connection: close\r\n\r\n";
        out.write(resp.getBytes(StandardCharsets.UTF_8));
        if (data != null && data.length > 0) {
            out.write(data);
        }
        out.flush();
    }

    /**
     * Direct TLS Edge Forwarder:
     * Connects raw TCP socket directly to edge IPs without calling system DNS.
     * Sets TLS SNI hostname, conducts secure handshake, relays HTTP/1.1 stream,
     * and streams response with CORS headers directly back to client.
     */
    private void forwardDirectSsl(
        String host,
        List<String> targetIps,
        String pathAndQuery,
        String method,
        Map<String, String> clientHeaders,
        byte[] requestBody,
        String defaultReferer,
        String defaultAccept,
        OutputStream clientOut
    ) {
        Socket rawSocket = null;
        SSLSocket sslSocket = null;
        Throwable lastEx = null;

        List<String> candidateIps = new ArrayList<>(targetIps);
        try {
            InetAddress[] sysAddrs = InetAddress.getAllByName(host);
            for (InetAddress a : sysAddrs) {
                String ip = a.getHostAddress();
                if (ip != null && !ip.equals("36.86.63.185") && !ip.startsWith("202.") && !candidateIps.contains(ip)) {
                    candidateIps.add(0, ip);
                }
            }
        } catch (Throwable ignored) {}

        if (candidateIps.isEmpty()) {
            candidateIps.addAll(host.contains("idlix") ? Arrays.asList(STATIC_CLOUDFLARE_IPS) : Arrays.asList(STATIC_KOMIKTAP_IPS));
        }

        for (String ip : candidateIps) {
            try {
                rawSocket = new Socket();
                rawSocket.setTcpNoDelay(true);
                rawSocket.setSoTimeout(30000);
                rawSocket.connect(new InetSocketAddress(ip, 443), 8000);

                SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
                sslSocket = (SSLSocket) factory.createSocket(rawSocket, host, 443, true);

                SSLParameters params = sslSocket.getSSLParameters();
                if (params == null) params = new SSLParameters();
                params.setServerNames(Collections.singletonList(new SNIHostName(host)));
                sslSocket.setSSLParameters(params);
                sslSocket.startHandshake();

                lastEx = null;
                break;
            } catch (Throwable e) {
                lastEx = e;
                if (sslSocket != null) {
                    try { sslSocket.close(); } catch (Throwable ignored) {}
                    sslSocket = null;
                } else if (rawSocket != null) {
                    try { rawSocket.close(); } catch (Throwable ignored) {}
                    rawSocket = null;
                }
            }
        }

        if (sslSocket == null) {
            Log.e(TAG, "Direct SSL connection failed to " + host + ": " + (lastEx != null ? lastEx.getMessage() : "unknown"));
            try {
                byte[] errBytes = ("{\"error\":\"Edge SSL connection failed: " + (lastEx != null ? lastEx.getMessage() : "All edge IPs unreachable") + "\"}").getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(clientOut, 502, "application/json", errBytes);
            } catch (Throwable ignored) {}
            return;
        }

        try {
            OutputStream upOut = sslSocket.getOutputStream();
            InputStream upIn = sslSocket.getInputStream();

            // Build HTTP/1.1 Request
            StringBuilder sb = new StringBuilder();
            sb.append(method).append(" ").append(pathAndQuery).append(" HTTP/1.1\r\n");
            sb.append("Host: ").append(host).append("\r\n");
            sb.append("User-Agent: ").append(USER_AGENT).append("\r\n");

            String ref = clientHeaders.get("referer");
            sb.append("Referer: ").append(ref != null && !ref.isEmpty() ? ref : defaultReferer).append("\r\n");

            String origin = clientHeaders.get("origin");
            sb.append("Origin: ").append(origin != null && !origin.isEmpty() ? origin : "https://" + host).append("\r\n");

            String acc = clientHeaders.get("accept");
            sb.append("Accept: ").append(acc != null && !acc.isEmpty() ? acc : defaultAccept).append("\r\n");
            sb.append("Accept-Language: id,en-US;q=0.9,en;q=0.8\r\n");
            sb.append("Accept-Encoding: identity\r\n");

            for (Map.Entry<String, String> entry : clientHeaders.entrySet()) {
                String k = entry.getKey().toLowerCase(Locale.ROOT);
                if (k.equals("cookie") || k.equals("content-type") || k.equals("range") || k.equals("authorization")) {
                    sb.append(entry.getKey()).append(": ").append(entry.getValue()).append("\r\n");
                }
            }

            if (requestBody != null && requestBody.length > 0) {
                sb.append("Content-Length: ").append(requestBody.length).append("\r\n");
            }
            sb.append("Connection: close\r\n\r\n");

            upOut.write(sb.toString().getBytes(StandardCharsets.UTF_8));
            if (requestBody != null && requestBody.length > 0) {
                upOut.write(requestBody);
            }
            upOut.flush();

            ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
            String statusLine = readLine(upIn, lineBuf);
            if (statusLine == null || statusLine.isEmpty()) {
                statusLine = "HTTP/1.1 502 Bad Gateway";
            }

            // Write status line and CORS to client
            clientOut.write((statusLine + "\r\n").getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Origin: *\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Headers: *\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, HEAD\r\n".getBytes(StandardCharsets.UTF_8));

            // Relay upstream headers
            String hLine;
            while ((hLine = readLine(upIn, lineBuf)) != null && !hLine.isEmpty()) {
                String hLow = hLine.toLowerCase(Locale.ROOT);
                if (!hLow.startsWith("access-control-") && !hLow.startsWith("connection:")) {
                    clientOut.write((hLine + "\r\n").getBytes(StandardCharsets.UTF_8));
                }
            }
            clientOut.write("Connection: close\r\n\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.flush();

            // Stream body bytes
            byte[] buf = new byte[32768];
            int r;
            while ((r = upIn.read(buf)) != -1) {
                clientOut.write(buf, 0, r);
            }
            clientOut.flush();
        } catch (Throwable e) {
            Log.w(TAG, "Stream relay notice for " + host + ": " + e.getMessage());
        } finally {
            try {
                sslSocket.close();
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Fetches text content from target URL with direct TLS edge bypass if needed.
     */
    private String fetchUpstreamText(String targetUrl, String referer) throws IOException {
        byte[] bytes = fetchUpstreamBytes(targetUrl, referer);
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private byte[] fetchUpstreamBytes(String targetUrl, String referer) throws IOException {
        URL url = new URL(targetUrl);
        String host = url.getHost();
        String path = url.getFile();
        if (path == null || path.isEmpty()) path = "/";

        boolean isFilm = host.contains("idlix") || host.equalsIgnoreCase(FILM_HOST);
        boolean isKomik = host.contains("komiktap") || host.equalsIgnoreCase(KOMIKTAP_HOST);

        if (isFilm || isKomik) {
            String targetHost = isFilm ? FILM_HOST : KOMIKTAP_HOST;
            List<String> ips = isFilm ? resolvedFilmIps : resolvedKomiktapIps;

            Socket raw = null;
            SSLSocket ssl = null;
            IOException lastEx = null;

            for (String ip : ips) {
                try {
                    raw = new Socket();
                    raw.setTcpNoDelay(true);
                    raw.setSoTimeout(25000);
                    raw.connect(new InetSocketAddress(ip, 443), 8000);

                    SSLSocketFactory f = (SSLSocketFactory) SSLSocketFactory.getDefault();
                    ssl = (SSLSocket) f.createSocket(raw, targetHost, 443, true);

                    SSLParameters p = ssl.getSSLParameters();
                    if (p == null) p = new SSLParameters();
                    p.setServerNames(Collections.singletonList(new SNIHostName(targetHost)));
                    ssl.setSSLParameters(p);
                    ssl.startHandshake();

                    lastEx = null;
                    break;
                } catch (IOException e) {
                    lastEx = e;
                    if (ssl != null) {
                        try { ssl.close(); } catch (Throwable ignored) {}
                        ssl = null;
                    } else if (raw != null) {
                        try { raw.close(); } catch (Throwable ignored) {}
                        raw = null;
                    }
                }
            }

            if (ssl == null) throw lastEx != null ? lastEx : new IOException("Could not connect to edge IPs for " + targetHost);

            try {
                OutputStream out = ssl.getOutputStream();
                InputStream in = ssl.getInputStream();

                String req = "GET " + path + " HTTP/1.1\r\n" +
                    "Host: " + targetHost + "\r\n" +
                    "User-Agent: " + USER_AGENT + "\r\n" +
                    "Referer: " + (referer != null && !referer.isEmpty() ? referer : (isFilm ? FILM_REFERER : KOMIKTAP_REFERER)) + "\r\n" +
                    "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8\r\n" +
                    "Accept-Language: id,en-US;q=0.9,en;q=0.8\r\n" +
                    "Connection: close\r\n\r\n";
                out.write(req.getBytes(StandardCharsets.UTF_8));
                out.flush();

                ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
                readLine(in, lineBuf); // status line

                boolean isChunked = false;
                int contentLength = -1;
                String h;
                while ((h = readLine(in, lineBuf)) != null && !h.isEmpty()) {
                    String hLow = h.toLowerCase(Locale.ROOT);
                    if (hLow.contains("transfer-encoding: chunked")) {
                        isChunked = true;
                    } else if (hLow.startsWith("content-length:")) {
                        try {
                            contentLength = Integer.parseInt(h.split(":")[1].trim());
                        } catch (Throwable ignored) {}
                    }
                }

                ByteArrayOutputStream bodyBaos = new ByteArrayOutputStream();
                if (isChunked) {
                    while (true) {
                        String sizeLine = readLine(in, lineBuf);
                        if (sizeLine == null) break;
                        sizeLine = sizeLine.trim();
                        if (sizeLine.isEmpty()) continue;
                        int semi = sizeLine.indexOf(';');
                        if (semi != -1) sizeLine = sizeLine.substring(0, semi);
                        int size = 0;
                        try {
                            size = Integer.parseInt(sizeLine, 16);
                        } catch (Throwable ignored) {}
                        if (size == 0) break;

                        byte[] chunk = new byte[size];
                        int total = 0;
                        while (total < size) {
                            int r = in.read(chunk, total, size - total);
                            if (r == -1) break;
                            total += r;
                        }
                        bodyBaos.write(chunk, 0, total);
                        in.read(); // \r
                        in.read(); // \n
                    }
                } else {
                    byte[] buf = new byte[32768];
                    int r;
                    while ((r = in.read(buf)) != -1) {
                        bodyBaos.write(buf, 0, r);
                    }
                }
                return bodyBaos.toByteArray();
            } finally {
                try { ssl.close(); } catch (Throwable ignored) {}
            }
        }

        // Standard HTTP / HTTPS for non-poisoned CDNs
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestProperty("User-Agent", USER_AGENT);
        conn.setRequestProperty("Referer", referer != null && !referer.isEmpty() ? referer : FILM_REFERER);
        conn.setRequestProperty("Origin", "https://" + FILM_HOST);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);

        int respCode = conn.getResponseCode();
        if (respCode >= 300 && respCode < 400) {
            String loc = conn.getHeaderField("Location");
            if (loc != null && !loc.isEmpty()) {
                return fetchUpstreamBytes(resolveRelativeUrl(targetUrl, loc), referer);
            }
        }
        if (respCode >= 400) {
            InputStream err = conn.getErrorStream();
            byte[] errBytes = err != null ? readAllBytes(err) : new byte[0];
            throw new IOException("HTTP " + respCode + " from " + host + ": " + new String(errBytes, StandardCharsets.UTF_8));
        }

        InputStream is = conn.getInputStream();
        return is != null ? readAllBytes(is) : new byte[0];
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

            String manifestText = fetchUpstreamText(targetUrl, FILM_REFERER);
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
                    String proxyLine = "http://127.0.0.1:" + activePort + "/hls/playlist.m3u8?url=" + URLEncoder.encode(abs, "UTF-8") +
                        (tok.isEmpty() ? "" : "&token=" + URLEncoder.encode(tok, "UTF-8"));
                    rewritten.append(proxyLine).append("\n");
                } else {
                    rewritten.append(line).append("\n");
                }
            }

            byte[] data = rewritten.toString().getBytes(StandardCharsets.UTF_8);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl; charset=utf-8", data);
        } catch (Throwable e) {
            Log.e(TAG, "HLS master proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("HLS master proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Proxy HLS Variant Playlist: Rewrites media segment URIs to /hls/segment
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
            if (token != null && !token.isEmpty() && !targetUrl.contains(token)) {
                targetUrl += (targetUrl.contains("?") ? "&" : "?") + token;
            }

            String playlistText = fetchUpstreamText(targetUrl, FILM_REFERER);
            final String base = targetUrl;
            final String tok = token != null ? token : "";
            String[] lines = playlistText.split("\\r?\\n");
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
                            "http://127.0.0.1:" + activePort + "/hls/segment?url=" + URLEncoder.encode(abs, "UTF-8") +
                            (tok.isEmpty() ? "" : "&token=" + URLEncoder.encode(tok, "UTF-8")) +
                            trimmed.substring(end);
                        rewritten.append(proxyLine).append("\n");
                        continue;
                    }
                }

                if (!trimmed.isEmpty() && !trimmed.startsWith("#")) {
                    String abs = resolveRelativeUrl(base, trimmed);
                    String proxyLine = "http://127.0.0.1:" + activePort + "/hls/segment?url=" + URLEncoder.encode(abs, "UTF-8") +
                        (tok.isEmpty() ? "" : "&token=" + URLEncoder.encode(tok, "UTF-8"));
                    rewritten.append(proxyLine).append("\n");
                } else {
                    rewritten.append(line).append("\n");
                }
            }

            byte[] data = rewritten.toString().getBytes(StandardCharsets.UTF_8);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl; charset=utf-8", data);
        } catch (Throwable e) {
            Log.e(TAG, "HLS playlist proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("HLS playlist proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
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
            String token = query.get("token");
            if (targetUrl == null || targetUrl.isEmpty()) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Missing url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (token != null && !token.isEmpty() && !targetUrl.contains(token)) {
                targetUrl += (targetUrl.contains("?") ? "&" : "?") + token;
            }

            URL url = new URL(targetUrl);
            String host = url.getHost();
            if (host.contains("idlix") || host.equalsIgnoreCase(FILM_HOST)) {
                String path = url.getFile();
                if (path == null || path.isEmpty()) path = "/";
                forwardDirectSsl(FILM_HOST, resolvedFilmIps, path, "GET", headers, null, FILM_REFERER, "*/*", clientOut);
                return;
            }

            // Fallback for external CDN segments
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", FILM_REFERER);
            conn.setRequestProperty("Origin", "https://" + FILM_HOST);
            conn.setRequestProperty("Accept", "*/*");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);

            if (headers.containsKey("range")) {
                conn.setRequestProperty("Range", headers.get("range"));
            }

            int statusCode = conn.getResponseCode();
            if (statusCode >= 300 && statusCode < 400) {
                String loc = conn.getHeaderField("Location");
                if (loc != null && !loc.isEmpty()) {
                    String redUrl = resolveRelativeUrl(targetUrl, loc);
                    URL rUrl = new URL(redUrl);
                    conn = (HttpURLConnection) rUrl.openConnection();
                    conn.setRequestProperty("User-Agent", USER_AGENT);
                    conn.setRequestProperty("Referer", FILM_REFERER);
                    conn.setRequestProperty("Origin", "https://" + FILM_HOST);
                    conn.setRequestProperty("Accept", "*/*");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    if (headers.containsKey("range")) {
                        conn.setRequestProperty("Range", headers.get("range"));
                    }
                    statusCode = conn.getResponseCode();
                }
            }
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
            String host = url.getHost();
            if (host.contains("idlix") || host.equalsIgnoreCase(FILM_HOST)) {
                String path = url.getFile();
                if (path == null || path.isEmpty()) path = "/";
                forwardDirectSsl(FILM_HOST, resolvedFilmIps, path, "GET", headers, null, FILM_REFERER, "*/*", clientOut);
                return;
            }
            if (host.contains("komiktap") || host.equalsIgnoreCase(KOMIKTAP_HOST)) {
                String path = url.getFile();
                if (path == null || path.isEmpty()) path = "/";
                forwardDirectSsl(KOMIKTAP_HOST, resolvedKomiktapIps, path, "GET", headers, null, KOMIKTAP_REFERER, BROWSER_ACCEPT, clientOut);
                return;
            }

            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Referer", referer != null && !referer.isEmpty() ? referer : FILM_REFERER);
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

    private static String readLine(InputStream in, ByteArrayOutputStream baos) throws IOException {
        baos.reset();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') baos.write(b);
        }
        if (b == -1 && baos.size() == 0) return null;
        return baos.toString("UTF-8");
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
}
