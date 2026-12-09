package com.keiol.mobile;

import android.content.Context;
import android.os.Build;
import android.util.Log;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.GZIPInputStream;
import java.util.zip.InflaterInputStream;
import javax.net.ssl.*;

/**
 * Local Media Server & DNS-over-HTTPS Direct Edge Proxy for KEIOL Mobile.
 * Runs a lightweight embedded HTTP proxy on 127.0.0.1:9876 inside the Android process.
 *
 * Capabilities:
 * 1. General Cloudflare (1.1.1.1 / 1.0.0.1) & Google DNS-over-HTTPS (DoH) resolver with TTL cache
 *    and SSRF private/reserved IP blocking.
 * 2. Direct TLS SNI socket connections bypassing ISP DNS hijacking/poisoning.
 * 3. Universal HLS master & variant playlist rewriter (/hls/master.m3u8, /hls/playlist.m3u8, /hls/segment)
 *    preserving dynamic Referer, Origin, and token query parameters across Idlix, LK21, and Anime CDNs.
 * 4. SSRF-safe /image-proxy, /proxy-media, /doh-proxy, /proxy-embed, and /offline-file (HTTP 206 Range).
 */
public class LocalMediaServer {
    private static final String TAG = "LocalMediaServer";

    private static final int DEFAULT_PORT = 9876;
    private static final String FILM_HOST = "z3.idlixku.com";
    private static final String FILM_REFERER = "https://z3.idlixku.com/";
    private static final String KOMIKTAP_HOST = "komiktap.info";
    private static final String KOMIKTAP_REFERER = "https://komiktap.info/";

    private static final String USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
    private static final String BROWSER_ACCEPT =
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8";

    private static final String[] DOH_ENDPOINTS = new String[] {
        "https://1.1.1.1/dns-query",
        "https://1.0.0.1/dns-query",
        "https://dns.google/resolve"
    };

    private static final String[] STATIC_CLOUDFLARE_IPS = new String[] {
        "104.26.4.185",
        "104.26.5.185",
        "172.67.73.54"
    };

    private static final String[] STATIC_KOMIKTAP_IPS = new String[] {
        "192.124.249.160",
        "192.124.249.10"
    };

    // Must be declared AFTER all static constants so arrays are initialized before <init>
    private static final LocalMediaServer INSTANCE = new LocalMediaServer();

    private static class CachedDnsEntry {
        final List<String> ips;
        final long expiresAt;
        CachedDnsEntry(List<String> ips, long expiresAt) {
            this.ips = ips;
            this.expiresAt = expiresAt;
        }
    }

    public static class HttpFetchResult {
        public final int status;
        public final Map<String, String> headers;
        public final byte[] body;
        public final String finalUrl;

        public HttpFetchResult(int status, Map<String, String> headers, byte[] body, String finalUrl) {
            this.status = status;
            this.headers = headers;
            this.body = body;
            this.finalUrl = finalUrl;
        }
    }

    private final Map<String, CachedDnsEntry> dnsCache = new ConcurrentHashMap<>();
    private final List<String> resolvedFilmIps = new CopyOnWriteArrayList<>(Arrays.asList(STATIC_CLOUDFLARE_IPS));
    private final List<String> resolvedKomiktapIps = new CopyOnWriteArrayList<>(Arrays.asList(STATIC_KOMIKTAP_IPS));

    private Context appContext;
    private ServerSocket serverSocket;
    private ExecutorService threadPool;
    private volatile boolean isRunning = false;
    private int activePort = DEFAULT_PORT;

    private LocalMediaServer() {}

    public static LocalMediaServer getInstance() {
        return INSTANCE;
    }

    public void setContext(Context context) {
        if (context != null) {
            this.appContext = context.getApplicationContext();
        }
    }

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
                threadPool.execute(this::warmUpDohAsync);

                while (isRunning && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket clientSocket = serverSocket.accept();
                        clientSocket.setSoTimeout(40000);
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

    public void clearDnsCache() {
        dnsCache.clear();
    }

    private void warmUpDohAsync() {
        try {
            List<String> film = resolveHostIps(FILM_HOST);
            if (!film.isEmpty()) {
                resolvedFilmIps.clear();
                resolvedFilmIps.addAll(film);
            }
        } catch (Throwable ignored) {}
        try {
            List<String> kt = resolveHostIps(KOMIKTAP_HOST);
            if (!kt.isEmpty()) {
                resolvedKomiktapIps.clear();
                resolvedKomiktapIps.addAll(kt);
            }
        } catch (Throwable ignored) {}
    }

    // -------------------------------------------------------------------------
    // SSRF & DoH Resolver
    // -------------------------------------------------------------------------

    public static boolean isPrivateOrReservedIp(String ip) {
        if (ip == null || ip.trim().isEmpty()) return true;
        String clean = ip.trim().toLowerCase(Locale.ROOT);
        if (clean.startsWith("::ffff:")) {
            clean = clean.substring(7);
        }
        if (clean.contains(":")) {
            return clean.equals("::") || clean.equals("::1") ||
                   clean.startsWith("fc") || clean.startsWith("fd") ||
                   clean.startsWith("fe80:") || clean.startsWith("fe9") ||
                   clean.startsWith("fea") || clean.startsWith("feb") ||
                   clean.startsWith("ff");
        }
        String[] parts = clean.split("\\.");
        if (parts.length != 4) return true;
        int[] octets = new int[4];
        try {
            for (int i = 0; i < 4; i++) {
                octets[i] = Integer.parseInt(parts[i]);
                if (octets[i] < 0 || octets[i] > 255) return true;
            }
        } catch (NumberFormatException e) {
            return true;
        }
        int a = octets[0];
        int b = octets[1];
        if (a == 0 || a == 10 || a == 127) return true;
        if (a == 100 && b >= 64 && b <= 127) return true;
        if (a == 169 && b == 254) return true;
        if (a == 172 && b >= 16 && b <= 31) return true;
        if (a == 192 && b == 0 && (octets[2] == 0 || octets[2] == 2)) return true;
        if (a == 192 && b == 168) return true;
        if (a == 198 && (b == 18 || b == 19)) return true;
        if (a >= 224) return true;
        // Known Indonesian ISP transparent block sinkhole IPs
        if (clean.equals("36.86.63.185") || clean.equals("114.127.208.84")) return true;
        return false;
    }

    private static URL validatePublicHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return null;
        try {
            URL url = new URL(rawUrl.trim());
            String proto = url.getProtocol().toLowerCase(Locale.ROOT);
            if (!proto.equals("http") && !proto.equals("https")) return null;
            String host = url.getHost();
            if (host == null || host.isEmpty()) return null;
            String low = host.toLowerCase(Locale.ROOT);
            if (low.equals("localhost") || low.equals("127.0.0.1") || low.equals("::1") || low.equals("0.0.0.0")) {
                return null;
            }
            if (low.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$") && isPrivateOrReservedIp(low)) {
                return null;
            }
            return url;
        } catch (Throwable e) {
            return null;
        }
    }

    public List<String> resolveHostIps(String host) {
        if (host == null || host.trim().isEmpty()) return Collections.emptyList();
        String cleanHost = host.trim().toLowerCase(Locale.ROOT);
        if (cleanHost.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$")) {
            return isPrivateOrReservedIp(cleanHost) ? Collections.emptyList() : Collections.singletonList(cleanHost);
        }

        CachedDnsEntry cached = dnsCache.get(cleanHost);
        if (cached != null && cached.expiresAt > System.currentTimeMillis()) {
            return cached.ips;
        }

        List<String> found = new ArrayList<>();
        boolean dohResponded = false;
        for (String endpoint : DOH_ENDPOINTS) {
            HttpURLConnection conn = null;
            try {
                URL dohUrl = new URL(endpoint + "?name=" + URLEncoder.encode(cleanHost, "UTF-8") + "&type=A");
                conn = (HttpURLConnection) dohUrl.openConnection();
                conn.setConnectTimeout(4500);
                conn.setReadTimeout(4500);
                conn.setRequestProperty("Accept", "application/dns-json");
                conn.setRequestProperty("User-Agent", "KEIOL-DoH/1.0");

                if (conn.getResponseCode() == 200) {
                    dohResponded = true;
                    byte[] raw = readAllBytes(conn.getInputStream());
                    String json = new String(raw, StandardCharsets.UTF_8);
                    int idx = 0;
                    while ((idx = json.indexOf("\"data\"", idx)) != -1) {
                        int colon = json.indexOf(':', idx + 6);
                        if (colon == -1) break;
                        int q1 = json.indexOf('"', colon + 1);
                        if (q1 == -1) break;
                        int q2 = json.indexOf('"', q1 + 1);
                        if (q2 == -1) break;
                        String ip = json.substring(q1 + 1, q2).trim();
                        if (ip.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$") && !isPrivateOrReservedIp(ip) && !found.contains(ip)) {
                            found.add(ip);
                        }
                        idx = q2 + 1;
                    }
                    if (!found.isEmpty()) {
                        dnsCache.put(cleanHost, new CachedDnsEntry(Collections.unmodifiableList(found), System.currentTimeMillis() + 300_000L));
                        return found;
                    }
                }
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        // System DNS fallback (filtered against sinkhole & private IPs)
        try {
            InetAddress[] addrs = InetAddress.getAllByName(cleanHost);
            for (InetAddress a : addrs) {
                String ip = a.getHostAddress();
                if (ip != null && ip.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$") && !isPrivateOrReservedIp(ip) && !found.contains(ip)) {
                    found.add(ip);
                }
            }
            if (!found.isEmpty()) {
                dnsCache.put(cleanHost, new CachedDnsEntry(Collections.unmodifiableList(found), System.currentTimeMillis() + 120_000L));
            }
        } catch (Throwable ignored) {}

        if (found.isEmpty()) {
            if (cleanHost.contains("idlix")) return resolvedFilmIps;
            if (cleanHost.contains("komiktap")) return resolvedKomiktapIps;
            if (dohResponded) {
                dnsCache.put(cleanHost, new CachedDnsEntry(Collections.emptyList(), System.currentTimeMillis() + 15_000L));
            }
        }
        return found;
    }

    // -------------------------------------------------------------------------
    // HTTP Server Dispatch
    // -------------------------------------------------------------------------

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

            if (method.equals("OPTIONS")) {
                sendCorsOptionsResponse(out);
                return;
            }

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

            if (rawUri.startsWith("/api/")) {
                forwardDirectSsl(FILM_HOST, resolveHostIps(FILM_HOST), rawUri, method, headers, bodyBytes, FILM_REFERER, "application/json, text/plain, */*", out);
            } else if (rawUri.startsWith("/proxy-film")) {
                String sub = rawUri.substring("/proxy-film".length());
                if (sub.isEmpty()) sub = "/";
                forwardDirectSsl(FILM_HOST, resolveHostIps(FILM_HOST), sub, method, headers, bodyBytes, FILM_REFERER, "application/json, text/plain, */*", out);
            } else if (rawUri.startsWith("/proxy-komiktap")) {
                String sub = rawUri.substring("/proxy-komiktap".length());
                if (sub.isEmpty()) sub = "/";
                forwardDirectSsl(KOMIKTAP_HOST, resolveHostIps(KOMIKTAP_HOST), sub, method, headers, bodyBytes, KOMIKTAP_REFERER, BROWSER_ACCEPT, out);
            } else if (rawUri.startsWith("/doh-proxy")) {
                handleDohProxy(rawUri, method, headers, bodyBytes, out);
            } else if (rawUri.startsWith("/hls/master.m3u8")) {
                proxyHlsMaster(rawUri, out);
            } else if (rawUri.startsWith("/hls/playlist.m3u8")) {
                proxyHlsPlaylist(rawUri, out);
            } else if (rawUri.startsWith("/hls/segment")) {
                proxyHlsSegment(rawUri, headers, out);
            } else if (rawUri.startsWith("/image-proxy")) {
                proxyImage(rawUri, out);
            } else if (rawUri.startsWith("/proxy-media")) {
                proxyGenericMedia(rawUri, headers, out);
            } else if (rawUri.startsWith("/proxy-embed")) {
                handleProxyEmbed(rawUri, out);
            } else if (rawUri.startsWith("/offline-file")) {
                handleOfflineFile(rawUri, method, headers, out);
            } else {
                sendSimpleResponse(out, 404, "text/plain", "Not Found\n".getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable e) {
            Log.w(TAG, "Client handle notice: " + e.getMessage());
        } finally {
            try { socket.close(); } catch (Throwable ignored) {}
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
        String statusText = status == 200 ? "OK" : (status == 400 ? "Bad Request" : (status == 403 ? "Forbidden" : (status == 404 ? "Not Found" : (status == 502 ? "Bad Gateway" : "Error"))));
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

    // -------------------------------------------------------------------------
    // Direct DoH + TLS SNI Request Engine (Public API for KeiolBridgePlugin)
    // -------------------------------------------------------------------------

    public HttpFetchResult executeDohRequest(
        String rawUrl,
        String method,
        Map<String, String> customHeaders,
        byte[] bodyBytes,
        int timeoutMs
    ) throws IOException {
        return executeDohRequestInternal(rawUrl, method, customHeaders, bodyBytes, timeoutMs, 0);
    }

    private HttpFetchResult executeDohRequestInternal(
        String rawUrl,
        String method,
        Map<String, String> customHeaders,
        byte[] bodyBytes,
        int timeoutMs,
        int redirectCount
    ) throws IOException {
        if (redirectCount > 5) {
            throw new IOException("Too many redirects");
        }
        URL url = validatePublicHttpUrl(rawUrl);
        if (url == null) {
            throw new IOException("Invalid or forbidden URL: " + rawUrl);
        }

        String host = url.getHost();
        int port = url.getPort() > 0 ? url.getPort() : (url.getProtocol().equalsIgnoreCase("https") ? 443 : 80);
        boolean isHttps = url.getProtocol().equalsIgnoreCase("https");
        String path = url.getFile();
        if (path == null || path.isEmpty()) path = "/";

        List<String> candidateIps = resolveHostIps(host);
        if (candidateIps.isEmpty()) {
            throw new IOException("DoH & DNS failed to resolve " + host);
        }

        Socket sock = null;
        IOException lastEx = null;
        int effTimeout = timeoutMs > 0 ? timeoutMs : 15000;

        for (String ip : candidateIps) {
            Socket raw = null;
            try {
                raw = new Socket();
                raw.setTcpNoDelay(true);
                raw.setSoTimeout(effTimeout);
                raw.connect(new InetSocketAddress(ip, port), Math.min(effTimeout, 8000));

                if (isHttps) {
                    SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
                    SSLSocket ssl = (SSLSocket) factory.createSocket(raw, host, port, true);
                    configureSslSocket(ssl, host);
                    ssl.startHandshake();
                    sock = ssl;
                } else {
                    sock = raw;
                }
                lastEx = null;
                break;
            } catch (IOException e) {
                lastEx = e;
                if (sock != null) {
                    try { sock.close(); } catch (Throwable ignored) {}
                    sock = null;
                } else if (raw != null) {
                    try { raw.close(); } catch (Throwable ignored) {}
                }
            }
        }

        if (sock == null) {
            throw lastEx != null ? lastEx : new IOException("Could not connect to " + host);
        }

        try {
            OutputStream upOut = sock.getOutputStream();
            InputStream upIn = sock.getInputStream();

            String verb = (method == null || method.isEmpty()) ? "GET" : method.toUpperCase(Locale.ROOT);
            StringBuilder sb = new StringBuilder();
            sb.append(verb).append(" ").append(path).append(" HTTP/1.1\r\n");
            sb.append("Host: ").append(url.getAuthority()).append("\r\n");

            boolean hasUa = false;
            boolean hasAccept = false;
            boolean hasAcceptEnc = false;
            if (customHeaders != null) {
                for (Map.Entry<String, String> e : customHeaders.entrySet()) {
                    String k = e.getKey();
                    if (k == null || e.getValue() == null) continue;
                    String kLow = k.toLowerCase(Locale.ROOT);
                    if (kLow.equals("host") || kLow.equals("connection") || kLow.equals("content-length")) continue;
                    if (kLow.equals("user-agent")) hasUa = true;
                    if (kLow.equals("accept")) hasAccept = true;
                    if (kLow.equals("accept-encoding")) hasAcceptEnc = true;
                    sb.append(k).append(": ").append(e.getValue()).append("\r\n");
                }
            }
            if (!hasUa) sb.append("User-Agent: ").append(USER_AGENT).append("\r\n");
            if (!hasAccept) sb.append("Accept: */*\r\n");
            if (!hasAcceptEnc) sb.append("Accept-Encoding: gzip, deflate\r\n");
            sb.append("Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7\r\n");
            if (bodyBytes != null && bodyBytes.length > 0) {
                sb.append("Content-Length: ").append(bodyBytes.length).append("\r\n");
            }
            sb.append("Connection: close\r\n\r\n");

            upOut.write(sb.toString().getBytes(StandardCharsets.UTF_8));
            if (bodyBytes != null && bodyBytes.length > 0) {
                upOut.write(bodyBytes);
            }
            upOut.flush();

            ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
            String statusLine = readLine(upIn, lineBuf);
            int status = 502;
            if (statusLine != null) {
                String[] sp = statusLine.split(" ");
                if (sp.length >= 2) {
                    try { status = Integer.parseInt(sp[1].trim()); } catch (NumberFormatException ignored) {}
                }
            }

            Map<String, String> respHeaders = new LinkedHashMap<>();
            List<String> setCookies = new ArrayList<>();
            boolean isChunked = false;
            int expectedContentLength = -1;
            String contentEncoding = "";
            String location = null;
            String h;
            while ((h = readLine(upIn, lineBuf)) != null && !h.isEmpty()) {
                int c = h.indexOf(':');
                if (c > 0) {
                    String k = h.substring(0, c).trim().toLowerCase(Locale.ROOT);
                    String v = h.substring(c + 1).trim();
                    if (k.equals("set-cookie")) {
                        setCookies.add(v);
                        respHeaders.put(k, joinLines(setCookies));
                    } else {
                        respHeaders.put(k, v);
                    }
                    if (k.equals("transfer-encoding") && v.toLowerCase(Locale.ROOT).contains("chunked")) {
                        isChunked = true;
                    } else if (k.equals("content-length")) {
                        try {
                            expectedContentLength = Integer.parseInt(v.trim());
                        } catch (NumberFormatException ignored) {}
                    } else if (k.equals("content-encoding")) {
                        contentEncoding = v.toLowerCase(Locale.ROOT);
                    } else if (k.equals("location")) {
                        location = v;
                    }
                }
            }

            if ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308) && location != null && !location.isEmpty()) {
                String nextUrl = resolveRelativeUrl(rawUrl, location);
                String nextVerb = status == 303 ? "GET" : verb;
                byte[] nextBody = status == 303 ? null : bodyBytes;
                return executeDohRequestInternal(nextUrl, nextVerb, customHeaders, nextBody, timeoutMs, redirectCount + 1);
            }

            byte[] rawBody = readHttpBody(upIn, lineBuf, isChunked, expectedContentLength);
            byte[] decodedBody = decompressBody(rawBody, contentEncoding);
            return new HttpFetchResult(status, respHeaders, decodedBody, rawUrl);
        } finally {
            try { sock.close(); } catch (Throwable ignored) {}
        }
    }

    private byte[] readHttpBody(InputStream in, ByteArrayOutputStream lineBuf, boolean isChunked, int expectedLength) throws IOException {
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
                readLine(in, lineBuf);
            }
        } else if (expectedLength >= 0) {
            byte[] buf = new byte[32768];
            int totalRead = 0;
            while (totalRead < expectedLength) {
                int toRead = Math.min(buf.length, expectedLength - totalRead);
                int r = in.read(buf, 0, toRead);
                if (r == -1) break;
                bodyBaos.write(buf, 0, r);
                totalRead += r;
            }
        } else {
            byte[] buf = new byte[32768];
            int r;
            while ((r = in.read(buf)) != -1) {
                bodyBaos.write(buf, 0, r);
            }
        }
        return bodyBaos.toByteArray();
    }

    private byte[] decompressBody(byte[] raw, String contentEncoding) {
        if (raw == null || raw.length == 0 || contentEncoding == null || contentEncoding.isEmpty()) {
            return raw;
        }
        try {
            if (contentEncoding.contains("gzip")) {
                try (GZIPInputStream gis = new GZIPInputStream(new ByteArrayInputStream(raw))) {
                    return readAllBytes(gis);
                }
            } else if (contentEncoding.contains("deflate")) {
                try (InflaterInputStream iis = new InflaterInputStream(new ByteArrayInputStream(raw))) {
                    return readAllBytes(iis);
                }
            }
        } catch (Throwable e) {
            Log.w(TAG, "Decompress fallback to raw: " + e.getMessage());
        }
        return raw;
    }

    // -------------------------------------------------------------------------
    // Direct TLS Forwarder (/api, /proxy-film, /proxy-komiktap)
    // -------------------------------------------------------------------------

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

                configureSslSocket(sslSocket, host);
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
            try {
                byte[] errBytes = ("{\"error\":\"Edge SSL connection failed: " + (lastEx != null ? lastEx.getMessage() : "All edge IPs unreachable") + "\"}").getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(clientOut, 502, "application/json", errBytes);
            } catch (Throwable ignored) {}
            return;
        }

        try {
            OutputStream upOut = sslSocket.getOutputStream();
            InputStream upIn = sslSocket.getInputStream();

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
                if (k.equals("cookie") || k.equals("content-type") || k.equals("range") || k.equals("authorization") ||
                    k.equals("x-web-delivery-viewer") || k.equals("x-client-version")) {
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

            clientOut.write((statusLine + "\r\n").getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Origin: *\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Headers: *\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.write("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, HEAD\r\n".getBytes(StandardCharsets.UTF_8));

            String hLine;
            while ((hLine = readLine(upIn, lineBuf)) != null && !hLine.isEmpty()) {
                String hLow = hLine.toLowerCase(Locale.ROOT);
                if (!hLow.startsWith("access-control-") && !hLow.startsWith("connection:")) {
                    clientOut.write((hLine + "\r\n").getBytes(StandardCharsets.UTF_8));
                }
            }
            clientOut.write("Connection: close\r\n\r\n".getBytes(StandardCharsets.UTF_8));
            clientOut.flush();

            byte[] buf = new byte[32768];
            int r;
            while ((r = upIn.read(buf)) != -1) {
                clientOut.write(buf, 0, r);
            }
            clientOut.flush();
        } catch (Throwable e) {
            Log.w(TAG, "Stream relay notice for " + host + ": " + e.getMessage());
        } finally {
            try { sslSocket.close(); } catch (Throwable ignored) {}
        }
    }

    // -------------------------------------------------------------------------
    // /doh-proxy
    // -------------------------------------------------------------------------

    private void handleDohProxy(String rawUri, String method, Map<String, String> headers, byte[] bodyBytes, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            if (validatePublicHttpUrl(targetUrl) == null) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Invalid or forbidden URL\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            Map<String, String> reqHeaders = new LinkedHashMap<>();
            if (query.get("ref") != null) reqHeaders.put("Referer", query.get("ref"));
            if (query.get("org") != null) reqHeaders.put("Origin", query.get("org"));
            if (headers.containsKey("cookie")) reqHeaders.put("Cookie", headers.get("cookie"));
            if (headers.containsKey("content-type")) reqHeaders.put("Content-Type", headers.get("content-type"));
            if (headers.containsKey("accept")) reqHeaders.put("Accept", headers.get("accept"));

            HttpFetchResult res = executeDohRequest(targetUrl, method, reqHeaders, bodyBytes, 18000);
            String cType = res.headers.get("content-type");
            sendSimpleResponse(clientOut, res.status, cType != null ? cType : "text/plain; charset=utf-8", res.body);
        } catch (Throwable e) {
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("DoH proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    // -------------------------------------------------------------------------
    // Dynamic HLS Master / Playlist / Segment Proxies
    // -------------------------------------------------------------------------

    private String resolveDefaultReferer(String targetUrl, String explicitRef) {
        if (explicitRef != null && !explicitRef.isEmpty()) return explicitRef;
        try {
            String host = new URL(targetUrl).getHost().toLowerCase(Locale.ROOT);
            if (host.contains("playcdn.de")) return "https://playcdn.de/";
            if (host.contains("videonode.de")) return "https://videonode.de/";
            if (host.contains("vkuser.net") || host.contains("okcdn.ru") || host.contains("mycdn.me") || host.equals("ok.ru")) {
                return "https://ok.ru/";
            }
            if (host.contains("idlix") || host.contains("majorplay")) return FILM_REFERER;
            return "https://" + host + "/";
        } catch (Throwable e) {
            return FILM_REFERER;
        }
    }

    private String resolveDefaultOrigin(String targetUrl, String explicitOrg, String referer) {
        if (explicitOrg != null && !explicitOrg.isEmpty()) return explicitOrg;
        try {
            URL u = new URL(referer);
            return u.getProtocol() + "://" + u.getAuthority();
        } catch (Throwable e) {
            try {
                URL u = new URL(targetUrl);
                return u.getProtocol() + "://" + u.getAuthority();
            } catch (Throwable ignored) {
                return "https://" + FILM_HOST;
            }
        }
    }

    private void proxyHlsMaster(String rawUri, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            if (validatePublicHttpUrl(targetUrl) == null) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Invalid url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            String ref = resolveDefaultReferer(targetUrl, query.get("ref"));
            String org = resolveDefaultOrigin(targetUrl, query.get("org"), ref);
            String ck = query.get("cookie");

            Map<String, String> reqH = new LinkedHashMap<>();
            reqH.put("Referer", ref);
            reqH.put("Origin", org);
            if (ck != null && !ck.isEmpty()) reqH.put("Cookie", ck);

            HttpFetchResult res = executeDohRequest(targetUrl, "GET", reqH, null, 18000);
            if (res.status >= 400) {
                sendSimpleResponse(clientOut, res.status, "text/plain", res.body);
                return;
            }

            String manifestText = new String(res.body, StandardCharsets.UTF_8);
            String token = "";
            int qIdx = targetUrl.indexOf('?');
            if (qIdx != -1) {
                token = targetUrl.substring(qIdx + 1);
            }

            boolean isMaster = manifestText.contains("#EXT-X-STREAM-INF") || manifestText.contains("#EXT-X-MEDIA:");
            String rewritten = rewriteM3u8Manifest(manifestText, targetUrl, isMaster, ref, org, token, ck);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl; charset=utf-8", rewritten.getBytes(StandardCharsets.UTF_8));
        } catch (Throwable e) {
            Log.e(TAG, "HLS master proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("HLS master proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    private void proxyHlsPlaylist(String rawUri, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            String token = query.get("token");
            String ck = query.get("cookie");
            if (validatePublicHttpUrl(targetUrl) == null) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Invalid url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (token != null && !token.isEmpty() && !targetUrl.contains("?") &&
                (targetUrl.contains("idlix") || targetUrl.contains("majorplay"))) {
                targetUrl += "?" + token;
            }

            String ref = resolveDefaultReferer(targetUrl, query.get("ref"));
            String org = resolveDefaultOrigin(targetUrl, query.get("org"), ref);
            Map<String, String> reqH = new LinkedHashMap<>();
            reqH.put("Referer", ref);
            reqH.put("Origin", org);
            if (ck != null && !ck.isEmpty()) reqH.put("Cookie", ck);

            HttpFetchResult res = executeDohRequest(targetUrl, "GET", reqH, null, 18000);
            if (res.status >= 400) {
                sendSimpleResponse(clientOut, res.status, "text/plain", res.body);
                return;
            }

            String playlistText = new String(res.body, StandardCharsets.UTF_8);
            boolean isMaster = playlistText.contains("#EXT-X-STREAM-INF") || playlistText.contains("#EXT-X-MEDIA:");
            String rewritten = rewriteM3u8Manifest(playlistText, targetUrl, isMaster, ref, org, token != null ? token : "", ck);
            sendSimpleResponse(clientOut, 200, "application/vnd.apple.mpegurl; charset=utf-8", rewritten.getBytes(StandardCharsets.UTF_8));
        } catch (Throwable e) {
            Log.e(TAG, "HLS playlist proxy notice: " + e.getMessage());
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("HLS playlist proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    private String rewriteM3u8Manifest(String text, String baseUrl, boolean isMaster, String ref, String org, String token, String cookie) throws UnsupportedEncodingException {
        String[] lines = text.split("\\r?\\n");
        StringBuilder rewritten = new StringBuilder();
        boolean shouldCarryToken = token != null && !token.isEmpty() &&
            (baseUrl.contains("idlix") || baseUrl.contains("majorplay"));
        String refSuffix = "&ref=" + URLEncoder.encode(ref, "UTF-8") +
            "&org=" + URLEncoder.encode(org, "UTF-8") +
            (shouldCarryToken ? "&token=" + URLEncoder.encode(token, "UTF-8") : "") +
            (cookie != null && !cookie.isEmpty() ? "&cookie=" + URLEncoder.encode(cookie, "UTF-8") : "");

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.contains("URI=\"")) {
                int start = trimmed.indexOf("URI=\"") + 5;
                int end = trimmed.indexOf("\"", start);
                if (start > 4 && end > start) {
                    String rel = trimmed.substring(start, end);
                    String abs = resolveRelativeUrl(baseUrl, rel);
                    if (shouldCarryToken && !abs.contains("?")) {
                        abs += "?" + token;
                    }
                    boolean isPlaylistTag = trimmed.startsWith("#EXT-X-MEDIA:") || trimmed.startsWith("#EXT-X-I-FRAME-STREAM-INF:");
                    String route = (isPlaylistTag || abs.contains(".m3u8")) ? "/hls/playlist.m3u8" : "/hls/segment";
                    String proxyUri = "http://127.0.0.1:" + activePort + route + "?url=" + URLEncoder.encode(abs, "UTF-8") + refSuffix;
                    rewritten.append(trimmed.substring(0, start)).append(proxyUri).append(trimmed.substring(end)).append("\n");
                    continue;
                }
            }

            if (!trimmed.isEmpty() && !trimmed.startsWith("#")) {
                String abs = resolveRelativeUrl(baseUrl, trimmed);
                if (shouldCarryToken && !abs.contains("?")) {
                    abs += "?" + token;
                }
                String route = (isMaster || abs.contains(".m3u8")) ? "/hls/playlist.m3u8" : "/hls/segment";
                rewritten.append("http://127.0.0.1:").append(activePort).append(route)
                    .append("?url=").append(URLEncoder.encode(abs, "UTF-8")).append(refSuffix).append("\n");
            } else {
                rewritten.append(line).append("\n");
            }
        }
        return rewritten.toString();
    }

    private void proxyHlsSegment(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            String token = query.get("token");
            String ck = query.get("cookie");
            if (validatePublicHttpUrl(targetUrl) == null) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Invalid url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (token != null && !token.isEmpty() && !targetUrl.contains("?") &&
                (targetUrl.contains("idlix") || targetUrl.contains("majorplay"))) {
                targetUrl += "?" + token;
            }

            String ref = resolveDefaultReferer(targetUrl, query.get("ref"));
            String org = resolveDefaultOrigin(targetUrl, query.get("org"), ref);

            Map<String, String> reqH = new LinkedHashMap<>();
            reqH.put("Referer", ref);
            reqH.put("Origin", org);
            reqH.put("Accept", "*/*");
            reqH.put("Accept-Encoding", "identity");
            if (ck != null && !ck.isEmpty()) reqH.put("Cookie", ck);
            if (headers.containsKey("range")) {
                reqH.put("Range", headers.get("range"));
            }

            HttpFetchResult res = executeDohRequest(targetUrl, "GET", reqH, null, 25000);
            StringBuilder respHeaders = new StringBuilder();
            respHeaders.append("HTTP/1.1 ").append(res.status).append(res.status == 206 ? " Partial Content" : " OK").append("\r\n");
            respHeaders.append("Access-Control-Allow-Origin: *\r\n");
            respHeaders.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            respHeaders.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");

            String rawCt = res.headers.get("content-type");
            boolean isPictOrTs = targetUrl.toLowerCase(Locale.ROOT).contains(".pict") || targetUrl.toLowerCase(Locale.ROOT).contains(".ts");
            String outCt = (isPictOrTs || (rawCt != null && rawCt.toLowerCase(Locale.ROOT).startsWith("image/")) || rawCt == null)
                ? "video/mp2t" : rawCt;
            respHeaders.append("Content-Type: ").append(outCt).append("\r\n");
            respHeaders.append("Content-Length: ").append(res.body.length).append("\r\n");
            if (res.headers.containsKey("content-range")) {
                respHeaders.append("Content-Range: ").append(res.headers.get("content-range")).append("\r\n");
            }
            respHeaders.append("Accept-Ranges: bytes\r\nConnection: close\r\n\r\n");

            clientOut.write(respHeaders.toString().getBytes(StandardCharsets.UTF_8));
            clientOut.write(res.body);
            clientOut.flush();
        } catch (Throwable e) {
            Log.w(TAG, "Segment stream notice: " + e.getMessage());
        }
    }

    // -------------------------------------------------------------------------
    // Image Proxy, Generic Media Proxy, Isolated Embed Proxy & Offline Files
    // -------------------------------------------------------------------------

    private void proxyImage(String rawUri, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            URL valid = validatePublicHttpUrl(targetUrl);
            if (valid == null) {
                sendSimpleResponse(clientOut, 403, "text/plain", "Forbidden URL\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            String host = valid.getHost().toLowerCase(Locale.ROOT);
            boolean noRef = "1".equals(query.get("noref"));
            String referer = query.get("referer");
            if (!noRef && (referer == null || referer.isEmpty())) {
                if (host.contains("desu.pics") || host.contains("desu.xxx") || host.contains("doujindesu")) {
                    referer = "https://doujin.desu.xxx/";
                } else if (host.contains("komiktap")) {
                    referer = KOMIKTAP_REFERER;
                } else if (host.contains("bacakomik")) {
                    referer = "https://bacakomik.my/";
                } else if (host.contains("nhentai") || host.contains("comix")) {
                    referer = "";
                } else {
                    referer = "https://" + host + "/";
                }
            }

            Map<String, String> reqH = new LinkedHashMap<>();
            reqH.put("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
            if (!noRef && referer != null && !referer.isEmpty()) {
                reqH.put("Referer", referer);
            }

            HttpFetchResult res = executeDohRequest(targetUrl, "GET", reqH, null, 18000);
            String cType = res.headers.get("content-type");
            if (cType == null || cType.isEmpty()) cType = "image/jpeg";

            String resp = "HTTP/1.1 " + res.status + " OK\r\n" +
                "Content-Type: " + cType + "\r\n" +
                "Content-Length: " + res.body.length + "\r\n" +
                "Cache-Control: public, max-age=3600\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Connection: close\r\n\r\n";
            clientOut.write(resp.getBytes(StandardCharsets.UTF_8));
            clientOut.write(res.body);
            clientOut.flush();
        } catch (Throwable e) {
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("Image proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    private void proxyGenericMedia(String rawUri, Map<String, String> headers, OutputStream clientOut) {
        try {
            Map<String, String> query = parseQueryParams(rawUri);
            String targetUrl = query.get("url");
            String referer = query.get("referer");
            if (validatePublicHttpUrl(targetUrl) == null) {
                sendSimpleResponse(clientOut, 400, "text/plain", "Invalid url parameter\n".getBytes(StandardCharsets.UTF_8));
                return;
            }
            Map<String, String> reqH = new LinkedHashMap<>();
            if (referer != null && !referer.isEmpty()) reqH.put("Referer", referer);
            if (headers.containsKey("range")) reqH.put("Range", headers.get("range"));
            reqH.put("Accept-Encoding", "identity");

            HttpFetchResult res = executeDohRequest(targetUrl, "GET", reqH, null, 20000);
            String cType = res.headers.get("content-type");
            StringBuilder resp = new StringBuilder();
            resp.append("HTTP/1.1 ").append(res.status).append(res.status == 206 ? " Partial Content" : " OK").append("\r\n");
            resp.append("Content-Type: ").append(cType != null ? cType : "application/octet-stream").append("\r\n");
            resp.append("Content-Length: ").append(res.body.length).append("\r\n");
            if (res.headers.containsKey("content-range")) {
                resp.append("Content-Range: ").append(res.headers.get("content-range")).append("\r\n");
            }
            resp.append("Accept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n");
            clientOut.write(resp.toString().getBytes(StandardCharsets.UTF_8));
            clientOut.write(res.body);
            clientOut.flush();
        } catch (Throwable e) {
            try {
                sendSimpleResponse(clientOut, 502, "text/plain", ("Media proxy error: " + e.getMessage()).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {}
        }
    }

    private void handleProxyEmbed(String rawUri, OutputStream clientOut) throws IOException {
        Map<String, String> query = parseQueryParams(rawUri);
        String rawUrl = query.get("url");
        URL valid = validatePublicHttpUrl(rawUrl);
        if (valid == null) {
            sendSimpleResponse(clientOut, 400, "text/plain", "Invalid or forbidden embed URL\n".getBytes(StandardCharsets.UTF_8));
            return;
        }
        String escaped = valid.toString()
            .replace("&", "&amp;")
            .replace("\"", "&quot;")
            .replace("<", "&lt;")
            .replace(">", "&gt;");

        String html = "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
            "<style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}" +
            "iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#000}</style>" +
            "<script>window.open=function(){return null;};</script>" +
            "</head><body>" +
            "<iframe src=\"" + escaped + "\" sandbox=\"allow-scripts allow-same-origin allow-forms allow-presentation\" " +
            "allow=\"autoplay; fullscreen; encrypted-media\" allowfullscreen></iframe>" +
            "</body></html>";

        sendSimpleResponse(clientOut, 200, "text/html; charset=utf-8", html.getBytes(StandardCharsets.UTF_8));
    }

    private void handleOfflineFile(String rawUri, String method, Map<String, String> headers, OutputStream clientOut) throws IOException {
        if (appContext == null) {
            sendSimpleResponse(clientOut, 500, "text/plain", "Server context missing\n".getBytes(StandardCharsets.UTF_8));
            return;
        }
        Map<String, String> query = parseQueryParams(rawUri);
        String relPath = query.get("path");
        if (relPath == null || relPath.isEmpty()) {
            sendSimpleResponse(clientOut, 400, "text/plain", "Missing path\n".getBytes(StandardCharsets.UTF_8));
            return;
        }
        File baseDir = new File(appContext.getFilesDir(), "keiol_downloads").getCanonicalFile();
        String cleanRel = relPath.replace("\\", "/").replaceAll("^/+", "");
        if (cleanRel.startsWith("keiol_downloads/")) {
            cleanRel = cleanRel.substring("keiol_downloads/".length());
        }
        File target = new File(baseDir, cleanRel).getCanonicalFile();
        if (!target.getPath().startsWith(baseDir.getPath() + File.separator) || !target.exists() || !target.isFile()) {
            sendSimpleResponse(clientOut, 404, "text/plain", "Offline file not found\n".getBytes(StandardCharsets.UTF_8));
            return;
        }

        String nameLow = target.getName().toLowerCase(Locale.ROOT);
        String mime = "application/octet-stream";
        if (nameLow.endsWith(".m3u8")) mime = "application/vnd.apple.mpegurl; charset=utf-8";
        else if (nameLow.endsWith(".ts") || nameLow.endsWith(".pict")) mime = "video/mp2t";
        else if (nameLow.endsWith(".mp4")) mime = "video/mp4";
        else if (nameLow.endsWith(".webm")) mime = "video/webm";
        else if (nameLow.endsWith(".mkv")) mime = "video/x-matroska";
        else if (nameLow.endsWith(".jpg") || nameLow.endsWith(".jpeg")) mime = "image/jpeg";
        else if (nameLow.endsWith(".png")) mime = "image/png";
        else if (nameLow.endsWith(".webp")) mime = "image/webp";

        long totalLen = target.length();
        long start = 0;
        long end = totalLen - 1;
        boolean hasRange = false;

        String rangeHeader = headers.get("range");
        if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
            hasRange = true;
            String spec = rangeHeader.substring(6).trim();
            int dash = spec.indexOf('-');
            if (dash >= 0) {
                String sPart = spec.substring(0, dash).trim();
                String ePart = spec.substring(dash + 1).trim();
                try {
                    if (!sPart.isEmpty()) start = Long.parseLong(sPart);
                    if (!ePart.isEmpty()) end = Math.min(totalLen - 1, Long.parseLong(ePart));
                    else if (sPart.isEmpty() && !ePart.isEmpty()) {
                        long suffix = Long.parseLong(ePart);
                        start = Math.max(0, totalLen - suffix);
                    }
                } catch (NumberFormatException ignored) {}
            }
        }

        if (start > end || start < 0 || start >= totalLen) {
            start = 0;
            end = Math.max(0, totalLen - 1);
            hasRange = false;
        }

        long contentLen = totalLen == 0 ? 0 : (end - start + 1);
        StringBuilder resp = new StringBuilder();
        resp.append(hasRange ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
        resp.append("Content-Type: ").append(mime).append("\r\n");
        resp.append("Content-Length: ").append(contentLen).append("\r\n");
        resp.append("Accept-Ranges: bytes\r\n");
        if (hasRange) {
            resp.append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(totalLen).append("\r\n");
        }
        resp.append("Access-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n");
        clientOut.write(resp.toString().getBytes(StandardCharsets.UTF_8));

        if (!method.equals("HEAD") && contentLen > 0) {
            try (RandomAccessFile raf = new RandomAccessFile(target, "r")) {
                raf.seek(start);
                byte[] buf = new byte[32768];
                long remaining = contentLen;
                while (remaining > 0) {
                    int toRead = (int) Math.min(buf.length, remaining);
                    int r = raf.read(buf, 0, toRead);
                    if (r == -1) break;
                    clientOut.write(buf, 0, r);
                    remaining -= r;
                }
            }
        }
        clientOut.flush();
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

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

    public static String resolveRelativeUrl(String baseUrl, String relUrl) {
        try {
            return new URL(new URL(baseUrl), relUrl).toString();
        } catch (Throwable e) {
            return relUrl;
        }
    }

    private static void configureSslSocket(SSLSocket ssl, String host) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                SSLParameters params = ssl.getSSLParameters();
                if (params == null) params = new SSLParameters();
                params.setServerNames(Collections.singletonList(new SNIHostName(host)));
                params.setEndpointIdentificationAlgorithm("HTTPS");
                ssl.setSSLParameters(params);
            } catch (Throwable ignored) {}
        }
    }

    private static String joinLines(List<String> lines) {
        if (lines == null || lines.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) sb.append('\n');
            sb.append(lines.get(i));
        }
        return sb.toString();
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
