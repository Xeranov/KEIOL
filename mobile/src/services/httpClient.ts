/**
 * Unified HTTP Client for KEIOL Mobile
 * Utilizes @capacitor/core (CapacitorHttp) on native mobile (Android/iOS)
 * to bypass CORS restrictions and allow custom headers (User-Agent, Referer, Cookies),
 * with robust fallback to standard browser fetch when running in web environments.
 */

import { Capacitor, CapacitorHttp, HttpOptions, HttpResponse } from '@capacitor/core';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD' | 'PATCH';
  headers?: Record<string, string>;
  params?: Record<string, string>;
  data?: any;
  timeout?: number;
  responseType?: 'text' | 'json' | 'arraybuffer' | 'blob';
}

export interface ClientResponse<T = any> {
  data: T;
  status: number;
  headers: Record<string, string>;
  url?: string;
}

class HttpClient {
  private defaultHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Mobile; rv:124.0) Gecko/124.0 Firefox/124.0',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
  };

  private cookieJar: Map<string, string> = new Map();
  private readonly COOKIE_STORAGE_KEY = 'keiol_client_cookies';

  constructor() {
    this.loadPersistedCookies();
  }

  private loadPersistedCookies(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(this.COOKIE_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object') {
            Object.entries(parsed).forEach(([k, v]) => {
              if (typeof v === 'string') this.cookieJar.set(k, v);
            });
          }
        }
      }
    } catch (_) {}
  }

  private persistCookies(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const obj: Record<string, string> = {};
        this.cookieJar.forEach((v, k) => {
          obj[k] = v;
        });
        window.localStorage.setItem(this.COOKIE_STORAGE_KEY, JSON.stringify(obj));
      }
    } catch (_) {}
  }

  public setCookie(name: string, value: string): void {
    this.cookieJar.set(name, value);
    this.persistCookies();
  }

  public setCookieString(cookieString: string): void {
    if (!cookieString) return;
    const parts = cookieString.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const k = trimmed.substring(0, eqIdx).trim();
        const v = trimmed.substring(eqIdx + 1).trim();
        if (k && !k.toLowerCase().startsWith('expires') && !k.toLowerCase().startsWith('path') && !k.toLowerCase().startsWith('domain') && !k.toLowerCase().startsWith('samesite')) {
          this.cookieJar.set(k, v);
        }
      }
    }
    this.persistCookies();
  }

  public getCookieString(): string {
    const pairs: string[] = [];
    this.cookieJar.forEach((v, k) => {
      pairs.push(`${k}=${v}`);
    });
    return pairs.join('; ');
  }

  public clearCookies(): void {
    this.cookieJar.clear();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(this.COOKIE_STORAGE_KEY);
      }
    } catch (_) {}
  }

  private captureResponseCookies(headers: Record<string, string>): void {
    if (!headers) return;
    // Check for Set-Cookie header variants
    const setCookie = headers['set-cookie'] || headers['Set-Cookie'] || headers['SET-COOKIE'];
    if (setCookie) {
      if (Array.isArray(setCookie)) {
        setCookie.forEach(c => this.setCookieString(c));
      } else if (typeof setCookie === 'string') {
        this.setCookieString(setCookie);
      }
    }
  }

  public isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Main request method
   */
  public async request<T = any>(url: string, options: RequestOptions = {}): Promise<ClientResponse<T>> {
    const method = options.method || 'GET';
    const timeoutMs = options.timeout || 15000;
    const responseType = options.responseType || (method === 'HEAD' ? 'text' : 'json');

    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...(options.headers || {})
    };

    // Inject cookies if available and not explicitly provided
    if (!headers['Cookie'] && this.cookieJar.size > 0) {
      const cookieStr = this.getCookieString();
      if (cookieStr) headers['Cookie'] = cookieStr;
    }

    // Try native CapacitorHttp first
    try {
      const capOptions: HttpOptions = {
        url,
        method,
        headers,
        params: options.params,
        data: options.data,
        readTimeout: timeoutMs,
        connectTimeout: timeoutMs,
        responseType: responseType === 'text' ? 'text' : (responseType === 'json' ? 'json' : 'text')
      };

      const res: HttpResponse = await CapacitorHttp.request(capOptions);
      this.captureResponseCookies(res.headers as Record<string, string>);

      let data = res.data;
      if (responseType === 'json' && typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch (_) {}
      }

      return {
        data: data as T,
        status: res.status,
        headers: (res.headers || {}) as Record<string, string>,
        url: res.url || url
      };
    } catch (capErr: any) {
      // In web browser environment or if CapacitorHttp throws, fallback to window.fetch
      return await this.fallbackFetch<T>(url, method, headers, options, responseType, timeoutMs);
    }
  }

  private async fallbackFetch<T>(
    url: string,
    method: string,
    headers: Record<string, string>,
    options: RequestOptions,
    responseType: string,
    timeoutMs: number
  ): Promise<ClientResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let finalUrl = url;
    if (options.params) {
      const u = new URL(url.startsWith('http') ? url : `http://localhost/${url}`);
      Object.entries(options.params).forEach(([k, v]) => u.searchParams.set(k, v));
      finalUrl = url.startsWith('http') ? u.toString() : u.pathname + u.search;
    }

    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal
    };

    if (method !== 'GET' && method !== 'HEAD' && options.data !== undefined) {
      if (typeof options.data === 'string') {
        init.body = options.data;
      } else if (options.data instanceof FormData || options.data instanceof URLSearchParams) {
        init.body = options.data;
      } else {
        init.body = JSON.stringify(options.data);
        if (!headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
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
      if (responseType === 'text') {
        data = await res.text();
      } else if (responseType === 'blob') {
        data = await res.blob();
      } else if (responseType === 'arraybuffer') {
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
        url: res.url || finalUrl
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async get<T = any>(url: string, options: Omit<RequestOptions, 'method'> = {}): Promise<T> {
    const res = await this.request<T>(url, { ...options, method: 'GET' });
    return res.data;
  }

  public async getText(url: string, options: Omit<RequestOptions, 'method' | 'responseType'> = {}): Promise<string> {
    const res = await this.request<string>(url, { ...options, method: 'GET', responseType: 'text' });
    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }

  public async post<T = any>(url: string, data?: any, options: Omit<RequestOptions, 'method' | 'data'> = {}): Promise<T> {
    const res = await this.request<T>(url, { ...options, method: 'POST', data });
    return res.data;
  }

  public async head(url: string, options: Omit<RequestOptions, 'method'> = {}): Promise<{ status: number; headers: Record<string, string> }> {
    const res = await this.request<string>(url, { ...options, method: 'HEAD', responseType: 'text' });
    return { status: res.status, headers: res.headers };
  }
}

export const httpClient = new HttpClient();
export default httpClient;
