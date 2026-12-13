/**
 * Unified HTTP Client for KEIOL Mobile
 * Utilizes @capacitor/core (CapacitorHttp) on native mobile (Android/iOS)
 * to bypass CORS restrictions and allow custom headers (User-Agent, Referer, Cookies),
 * with robust fallback to standard browser fetch when running in web environments.
 */

import {
  Capacitor,
  CapacitorHttp,
  HttpOptions,
  HttpResponse,
} from "@capacitor/core";
import { keiolBridge, getLocalServerPortSync } from "./keiolBridge";

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "PATCH";
  headers?: Record<string, string>;
  params?: Record<string, string>;
  data?: any;
  timeout?: number;
  responseType?: "text" | "json" | "arraybuffer" | "blob";
  useCookies?: boolean;
  _isRetry?: boolean;
}

export interface ClientResponse<T = any> {
  data: T;
  status: number;
  headers: Record<string, string>;
  url?: string;
}

const DOH_FIRST_HOST_FRAGMENTS = [
  "idlixku.com",
  "lk21official",
  "nontondrama",
  "gudangvape",
  "videonode.de",
  "playcdn.de",
  "comix.ws",
  "komiktap.info",
  "doujindesu",
  "desu.xxx",
  "desu.pics",
  "nhentai.net",
  "bacakomik",
  "otakudesu",
  "desustream",
  "desudrive",
  "odcloud",
  "kusonime.com",
  "anichin",
  "ani-chin",
  "ok.ru",
];

class HttpClient {
  private defaultHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,application/json,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  };

  private cookieJar: Map<string, string> = new Map();
  private dohPreferredHosts: Set<string> = new Set();
  private readonly COOKIE_STORAGE_KEY = "keiol_client_cookies";

  constructor() {
    this.loadPersistedCookies();
  }

  private loadPersistedCookies(): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const stored = window.localStorage.getItem(this.COOKIE_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === "object") {
            Object.entries(parsed).forEach(([k, v]) => {
              if (typeof v === "string" && v.trim().length > 0 && v !== '""') {
                this.cookieJar.set(k, v.trim());
              }
            });
          }
        }
      }
    } catch (_) {}
  }

  private persistCookies(): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const obj: Record<string, string> = {};
        this.cookieJar.forEach((v, k) => {
          if (v && v.trim().length > 0 && v !== '""') {
            obj[k] = v;
          }
        });
        window.localStorage.setItem(
          this.COOKIE_STORAGE_KEY,
          JSON.stringify(obj),
        );
      }
    } catch (_) {}
  }

  public setCookie(name: string, value: string): void {
    if (!name) return;
    if (value && value.trim().length > 0 && value !== '""') {
      this.cookieJar.set(name, value.trim());
      this.persistCookies();
    }
  }

  public setCookieString(cookieString: string): void {
    if (!cookieString) return;
    const ignoredAttributes = new Set([
      "path",
      "domain",
      "expires",
      "max-age",
      "samesite",
      "httponly",
      "secure",
    ]);
    const tokens = cookieString.split(/;|\r?\n/);
    for (const token of tokens) {
      const parts = token.split(",");
      for (const part of parts) {
        const trimmed = part.trim();
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx > 0) {
          const k = trimmed.substring(0, eqIdx).trim();
          const v = trimmed.substring(eqIdx + 1).trim();
          if (
            k &&
            !ignoredAttributes.has(k.toLowerCase()) &&
            !k.toLowerCase().startsWith("expires")
          ) {
            // JANGAN TIMPA cookie valid jika nilai baru kosong (misal header pembersihan path)
            if (v && v.length > 0 && v !== '""') {
              this.cookieJar.set(k, v);
            }
          }
        }
      }
    }
    this.persistCookies();
  }

  public getCookieString(): string {
    const pairs: string[] = [];
    this.cookieJar.forEach((v, k) => {
      if (v && v.trim().length > 0 && v !== '""') {
        pairs.push(`${k}=${v}`);
      }
    });
    return pairs.join("; ");
  }

  public getCookie(name: string): string | undefined {
    return this.cookieJar.get(name);
  }

  public deleteCookie(name: string): void {
    if (this.cookieJar.has(name)) {
      this.cookieJar.delete(name);
      this.persistCookies();
    }
  }

  public clearCookies(): void {
    this.cookieJar.clear();
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(this.COOKIE_STORAGE_KEY);
      }
    } catch (_) {}
  }

  private captureResponseCookies(headers: Record<string, any>): void {
    if (!headers) return;
    // Check all case-insensitive Set-Cookie header variants
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === "set-cookie") {
        if (Array.isArray(value)) {
          value.forEach((c) => this.setCookieString(String(c)));
        } else if (typeof value === "string") {
          this.setCookieString(value);
        }
      }
    }
  }

  public isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Resolves URL with proxy support for native mobile (LocalMediaServer) and browser dev server
   */
  public resolveProxyUrl(rawUrl: string): string {
    if (this.isNative()) {
      // Pada perangkat native mobile Android, CapacitorHttp berjalan di native OS
      // tanpa batasan browser CORS. Hubungkan langsung ke endpoint HTTPS target
      // sehingga pengguna dengan VPN, Cloudflare DNS, atau koneksi normal dapat
      // mengakses data secara instan tanpa terhalang isolasi loopback socket.
      return rawUrl;
    }
    // Browser environment: route third-party origins through Vite dev server proxy
    if (
      rawUrl.startsWith("https://otakudesu.show") ||
      rawUrl.startsWith("https://otakudesu.blog")
    ) {
      return rawUrl.replace(/https:\/\/otakudesu\.(?:show|blog)/, "/proxy-anime");
    }
    if (rawUrl.startsWith("https://anichin.ro")) {
      return rawUrl.replace("https://anichin.ro", "/proxy-donghua");
    }
    if (/^https:\/\/z\d+\.idlixku\.com/.test(rawUrl)) {
      return rawUrl.replace(/https:\/\/z\d+\.idlixku\.com/, "/proxy-film");
    }
    if (rawUrl.startsWith("https://bacakomik.my")) {
      return rawUrl.replace("https://bacakomik.my", "/proxy-komik");
    }
    if (rawUrl.startsWith("https://komiktap.info")) {
      return rawUrl.replace("https://komiktap.info", "/proxy-komiktap");
    }
    return rawUrl;
  }

  public isDohEnabled(): boolean {
    try {
      return localStorage.getItem("keiol_setting_doh") !== "false";
    } catch (_) {
      return true;
    }
  }

  private getHostname(rawUrl: string): string {
    try {
      return new URL(rawUrl).hostname.toLowerCase();
    } catch (_) {
      return "";
    }
  }

  private shouldUseDohFirst(rawUrl: string): boolean {
    if (!this.isDohEnabled()) return false;
    const host = this.getHostname(rawUrl);
    if (!host || host === "127.0.0.1" || host === "localhost") return false;
    if (this.dohPreferredHosts.has(host)) return true;
    return DOH_FIRST_HOST_FRAGMENTS.some((frag) => host.includes(frag));
  }

  private isIspBlockedResponse(data: any, responseType: string): boolean {
    if (typeof data !== "string") return false;
    const low = data.toLowerCase();
    return (
      low.includes("internetbaik") ||
      low.includes("internetpositif") ||
      low.includes("trustpositif") ||
      low.includes("kominfo") ||
      low.includes("komdigi") ||
      low.includes("aduankonten") ||
      low.includes("lamanlabuh") ||
      low.includes("mercusuar") ||
      low.includes("uzone.id") ||
      low.includes("situs diblokir") ||
      low.includes("36.86.63.185") ||
      low.includes("114.127.208.84") ||
      (responseType === "json" && low.includes("<html"))
    );
  }

  /**
   * Resolves video and embed URLs through LocalMediaServer (native) or dev media proxy (browser)
   */
  public resolveMediaUrl(
    rawUrl: string,
    isEmbed = false,
    referer?: string,
    origin?: string,
    cookie?: string,
  ): string {
    if (!rawUrl) return rawUrl;
    const port = getLocalServerPortSync();

    if (
      rawUrl.startsWith("offline://") ||
      rawUrl.startsWith("keiol_downloads/")
    ) {
      const cleanPath = rawUrl.replace(/^offline:\/\//, "");
      if (this.isNative()) {
        return `http://127.0.0.1:${port}/offline-file?path=${encodeURIComponent(cleanPath)}`;
      }
      return rawUrl;
    }

    if (!rawUrl.startsWith("http")) {
      return rawUrl;
    }

    if (this.isNative()) {
      if (isEmbed) {
        if (rawUrl.startsWith("https://")) {
          return rawUrl;
        }
        return `http://127.0.0.1:${port}/proxy-embed?url=${encodeURIComponent(rawUrl)}`;
      }
      if (
        rawUrl.includes(".m3u8") ||
        rawUrl.includes("/hls/") ||
        rawUrl.includes("majorplay") ||
        rawUrl.includes("idlixku") ||
        rawUrl.includes("playcdn.de") ||
        rawUrl.includes("vidhide") ||
        rawUrl.includes("morencius") ||
        rawUrl.includes("vkuser.net") ||
        rawUrl.includes("okcdn.ru") ||
        rawUrl.includes("mycdn.me")
      ) {
        let proxyUrl = `http://127.0.0.1:${port}/hls/master.m3u8?url=${encodeURIComponent(rawUrl)}`;
        if (referer) proxyUrl += `&ref=${encodeURIComponent(referer)}`;
        if (origin) proxyUrl += `&org=${encodeURIComponent(origin)}`;
        if (cookie) proxyUrl += `&cookie=${encodeURIComponent(cookie)}`;
        return proxyUrl;
      }
      return rawUrl;
    }
    const endpoint = isEmbed ? "/proxy-embed" : "/proxy-media";
    return `${endpoint}?url=${encodeURIComponent(rawUrl)}`;
  }

  /**
   * Resolves protected comic/poster images via LocalMediaServer /image-proxy (native)
   */
  public resolveImageProxyUrl(
    rawUrl: string,
    referer?: string,
    noReferer = false,
  ): string {
    if (!rawUrl || !rawUrl.startsWith("http")) return rawUrl;
    if (!this.isNative()) return rawUrl;
    const port = getLocalServerPortSync();
    const low = rawUrl.toLowerCase();
    const needsProxy =
      low.includes("desu.pics") ||
      low.includes("desu.xxx") ||
      low.includes("doujindesu") ||
      low.includes("komiktap") ||
      low.includes("nhentai.net") ||
      low.includes("bacakomik") ||
      low.includes("assetsy.de") ||
      low.includes("comix.ws") ||
      low.includes("wowpic") ||
      low.includes("lk21") ||
      low.includes("nontondrama") ||
      low.includes("idlix") ||
      low.includes("otakudesu") ||
      low.includes("anichin") ||
      low.includes("ani-chin");
    if (!needsProxy && !referer && !noReferer) return rawUrl;
    let out = `http://127.0.0.1:${port}/image-proxy?url=${encodeURIComponent(rawUrl)}`;
    if (noReferer) {
      out += "&noref=1";
    } else if (referer) {
      out += `&referer=${encodeURIComponent(referer)}`;
    }
    return out;
  }

  /**
   * Main request method
   */
  public async request<T = any>(
    url: string,
    options: RequestOptions = {},
  ): Promise<ClientResponse<T>> {
    const isNative = this.isNative();
    const targetUrl = this.resolveProxyUrl(url);
    const method = options.method || "GET";
    const timeoutMs = options.timeout || 15000;
    const responseType =
      options.responseType || (method === "HEAD" ? "text" : "json");

    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...(options.headers || {}),
    };

    // Ensure Content-Type is set for POST/PUT/PATCH with body data
    if (
      (method === "POST" || method === "PUT" || method === "PATCH") &&
      options.data !== undefined
    ) {
      if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
      }
    }

    // Inject cookies if available, not disabled, and not explicitly provided
    if (options.useCookies !== false) {
      if (!headers["Cookie"] && !headers["cookie"] && this.cookieJar.size > 0) {
        const cookieStr = this.getCookieString();
        if (cookieStr) headers["Cookie"] = cookieStr;
      }
    } else {
      delete headers["Cookie"];
      delete headers["cookie"];
    }

    // Native Android: execute via built-in Cloudflare/Google DoH + Direct TLS SNI
    const executeNativeDoh = async (): Promise<ClientResponse<T>> => {
      let finalDohUrl = targetUrl;
      if (options.params) {
        const u = new URL(targetUrl);
        Object.entries(options.params).forEach(([k, v]) =>
          u.searchParams.set(k, v),
        );
        finalDohUrl = u.toString();
      }

      let bodyStr: string | undefined;
      if (method !== "GET" && method !== "HEAD" && options.data !== undefined) {
        bodyStr =
          typeof options.data === "string"
            ? options.data
            : JSON.stringify(options.data);
        if (!headers["Content-Type"] && !headers["content-type"]) {
          headers["Content-Type"] = "application/json";
        }
      }

      const dohRes = await keiolBridge.dohRequest({
        url: finalDohUrl,
        method,
        headers,
        body: bodyStr,
        timeoutMs,
      });
      this.captureResponseCookies(dohRes.headers || {});
      let dData: any = dohRes.data;
      if (responseType === "json" && typeof dData === "string") {
        try {
          dData = JSON.parse(dData);
        } catch (_) {}
      }
      if (
        !this.isIspBlockedResponse(dData, responseType) &&
        (dohRes.status < 400 ||
          (responseType === "json" && dData && typeof dData === "object"))
      ) {
        return {
          data: dData as T,
          status: dohRes.status,
          headers: dohRes.headers || {},
          url: dohRes.url || finalDohUrl,
        };
      }
      throw new Error(`DoH request HTTP ${dohRes.status}`);
    };

    // Try built-in DoH + TLS SNI FIRST for ISP-filtered streaming/comic hosts
    if (isNative && !options._isRetry && targetUrl.startsWith("http") && this.shouldUseDohFirst(targetUrl)) {
      try {
        return await executeNativeDoh();
      } catch (_) {}
    }

    // Try native CapacitorHttp on native devices
    if (isNative) {
      try {
        const capOptions: HttpOptions = {
          url: targetUrl,
          method,
          headers,
          params: options.params,
          data: options.data,
          readTimeout: timeoutMs,
          connectTimeout: timeoutMs,
          responseType:
            responseType === "text"
              ? "text"
              : responseType === "json"
                ? "json"
                : "text",
        };

        const res: HttpResponse = await CapacitorHttp.request(capOptions);
        this.captureResponseCookies(res.headers as Record<string, string>);

        let data = res.data;
        if (responseType === "json" && typeof data === "string") {
          try {
            data = JSON.parse(data);
          } catch (_) {}
        }

        const isHtmlBlock = this.isIspBlockedResponse(data, responseType);
        if (isHtmlBlock) {
          const h = this.getHostname(targetUrl);
          if (h) this.dohPreferredHosts.add(h);
        }

        // Return structured JSON responses (including 401/403/429 API JSON) directly to caller
        if (
          !isHtmlBlock &&
          (res.status < 400 ||
            (responseType === "json" && data && typeof data === "object"))
        ) {
          return {
            data: data as T,
            status: res.status,
            headers: (res.headers || {}) as Record<string, string>,
            url: res.url || targetUrl,
          };
        }

        throw new Error(
          `CapacitorHttp native request failed: HTTP ${res.status}`,
        );
      } catch (capErr: any) {
        const port = getLocalServerPortSync();
        // 1. General native DoH + TLS SNI fallback (bypasses ISP DNS poisoning for ANY host)
        if (!options._isRetry && targetUrl.startsWith("http")) {
          try {
            const recovered = await executeNativeDoh();
            const h = this.getHostname(targetUrl);
            if (h) this.dohPreferredHosts.add(h);
            return recovered;
          } catch (_) {}
        }

        // 2. Fallback ke server lokal 127.0.0.1:<port> untuk proxy host khusus
        if (
          !options._isRetry &&
          (targetUrl.includes("idlixku.com") ||
            targetUrl.includes("komiktap.info"))
        ) {
          const fallbackProxyUrl = targetUrl
            .replace(
              /https:\/\/z\d+\.idlixku\.com\/api/,
              `http://127.0.0.1:${port}/api`,
            )
            .replace(/https:\/\/z\d+\.idlixku\.com/, `http://127.0.0.1:${port}`)
            .replace(
              "https://komiktap.info",
              `http://127.0.0.1:${port}/proxy-komiktap`,
            );

          if (fallbackProxyUrl !== targetUrl) {
            try {
              const fallbackRes = await CapacitorHttp.request({
                url: fallbackProxyUrl,
                method,
                headers,
                params: options.params,
                data: options.data,
                readTimeout: timeoutMs,
                connectTimeout: timeoutMs,
                responseType:
                  responseType === "text"
                    ? "text"
                    : responseType === "json"
                      ? "json"
                      : "text",
              });
              let fbData = fallbackRes.data;
              if (responseType === "json" && typeof fbData === "string") {
                try {
                  fbData = JSON.parse(fbData);
                } catch (_) {}
              }
              if (
                fallbackRes.status < 400 ||
                (responseType === "json" && fbData && typeof fbData === "object")
              ) {
                return {
                  data: fbData as T,
                  status: fallbackRes.status,
                  headers: (fallbackRes.headers || {}) as Record<
                    string,
                    string
                  >,
                  url: fallbackRes.url || fallbackProxyUrl,
                };
              }
            } catch (_) {}
          }
        }
        // Fallback to fetch if CapacitorHttp throws on hybrid
        return await this.fallbackFetch<T>(
          targetUrl,
          method,
          headers,
          options,
          responseType,
          timeoutMs,
        );
      }
    }

    // Web browser environment: use fallbackFetch with resolved proxy URL
    return await this.fallbackFetch<T>(
      targetUrl,
      method,
      headers,
      options,
      responseType,
      timeoutMs,
    );
  }

  private async fallbackFetch<T>(
    url: string,
    method: string,
    headers: Record<string, string>,
    options: RequestOptions,
    responseType: string,
    timeoutMs: number,
  ): Promise<ClientResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let finalUrl = url;
    if (options.params) {
      const base = url.startsWith("http")
        ? url
        : url.startsWith("/")
          ? `http://localhost${url}`
          : `http://localhost/${url}`;
      const u = new URL(base);
      Object.entries(options.params).forEach(([k, v]) =>
        u.searchParams.set(k, v),
      );
      finalUrl = url.startsWith("http") ? u.toString() : u.pathname + u.search;
    }

    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal,
    };

    if (method !== "GET" && method !== "HEAD" && options.data !== undefined) {
      if (typeof options.data === "string") {
        init.body = options.data;
      } else if (
        options.data instanceof FormData ||
        options.data instanceof URLSearchParams
      ) {
        init.body = options.data;
      } else {
        init.body = JSON.stringify(options.data);
        if (!headers["Content-Type"]) {
          headers["Content-Type"] = "application/json";
        }
      }
    }

    try {
      const res = await fetch(finalUrl, init);
      clearTimeout(timer);

      const headerObj: Record<string, string> = {};
      res.headers.forEach((val, key) => {
        headerObj[key.toLowerCase()] = val;
      });

      this.captureResponseCookies(headerObj);

      let data: any;
      if (responseType === "text") {
        data = await res.text();
      } else if (responseType === "blob") {
        data = await res.blob();
      } else if (responseType === "arraybuffer") {
        data = await res.arrayBuffer();
      } else {
        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch (_) {
          data = text;
        }
      }

      return {
        data: data as T,
        status: res.status,
        headers: headerObj,
        url: res.url || finalUrl,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async get<T = any>(
    url: string,
    options: Omit<RequestOptions, "method"> = {},
  ): Promise<T> {
    const res = await this.request<T>(url, { ...options, method: "GET" });
    return res.data;
  }

  public async getText(
    url: string,
    options: Omit<RequestOptions, "method" | "responseType"> = {},
  ): Promise<string> {
    const res = await this.request<string>(url, {
      ...options,
      method: "GET",
      responseType: "text",
    });
    return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
  }

  public async post<T = any>(
    url: string,
    data?: any,
    options: Omit<RequestOptions, "method" | "data"> = {},
  ): Promise<T> {
    const res = await this.request<T>(url, {
      ...options,
      method: "POST",
      data,
    });
    return res.data;
  }

  public async head(
    url: string,
    options: Omit<RequestOptions, "method"> = {},
  ): Promise<{ status: number; headers: Record<string, string> }> {
    const res = await this.request<string>(url, {
      ...options,
      method: "HEAD",
      responseType: "text",
    });
    return { status: res.status, headers: res.headers };
  }
}

export const httpClient = new HttpClient();
export default httpClient;
