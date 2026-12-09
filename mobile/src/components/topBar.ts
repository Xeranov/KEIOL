/**
 * KEIOL Mobile - Top Bar and Search Overlay Component
 * Terhubung langsung ke pencarian live anime, serial, film, dan komik
 */

import { animeDonghuaService } from "../services/animeDonghuaService";
import { filmSeriesService } from "../services/filmSeriesService";
import { lk21Service } from "../services/lk21Service";
import { komikService } from "../services/komikService";
import comixService from "../services/comixService";
import { MediaItem } from "../types";
import { openDetailSheet } from "./detailSheet";
import { setActiveTab } from "./bottomNav";

let currentSearchResults: MediaItem[] = [];

export function initTopBar(): void {
  const topBar = document.getElementById("top-bar");
  const searchToggleBtn = document.getElementById("btn-search-toggle");
  const searchOverlay = document.getElementById("search-overlay");
  const searchCloseBtn = document.getElementById("btn-close-search");
  const searchInput = document.getElementById(
    "global-search-input",
  ) as HTMLInputElement | null;
  const searchResults = document.getElementById("search-results");

  // Dynamic background styling on page scroll
  window.addEventListener(
    "scroll",
    () => {
      if (window.scrollY > 40) {
        topBar?.classList.add("scrolled");
      } else {
        topBar?.classList.remove("scrolled");
      }
    },
    { passive: true },
  );

  // Open Search
  searchToggleBtn?.addEventListener("click", () => {
    if (!searchOverlay) return;
    searchOverlay.classList.remove("hidden");
    searchInput?.focus();
    if (!searchInput?.value) {
      renderSearchSuggestions(searchResults);
    }
  });

  // Close Search
  searchCloseBtn?.addEventListener("click", () => {
    closeSearchOverlay();
  });

  // Debounced search input handler
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  searchInput?.addEventListener("input", () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    const query = (searchInput.value || "").trim();
    if (!query) {
      renderSearchSuggestions(searchResults);
      return;
    }

    if (searchResults) {
      searchResults.innerHTML = `
        <div style="padding: 24px 16px; text-align: center; color: #888;">
          <div class="skeleton" style="height: 48px; width: 100%; margin-bottom: 12px; border-radius: 8px;"></div>
          <div class="skeleton" style="height: 48px; width: 100%; margin-bottom: 12px; border-radius: 8px;"></div>
          <div class="skeleton" style="height: 48px; width: 100%; border-radius: 8px;"></div>
        </div>
      `;
    }

    debounceTimer = setTimeout(() => {
      executeLiveSearch(query, searchResults);
    }, 400);
  });
}

export function updateTopBarTitle(title: string): void {
  const titleEl = document.getElementById("tab-title");
  if (titleEl) {
    titleEl.textContent = title;
  }
}

export function isSearchOpen(): boolean {
  const searchOverlay = document.getElementById("search-overlay");
  return !!searchOverlay && !searchOverlay.classList.contains("hidden");
}

export function closeSearchOverlay(): void {
  const searchOverlay = document.getElementById("search-overlay");
  const searchInput = document.getElementById(
    "global-search-input",
  ) as HTMLInputElement | null;
  if (searchOverlay) {
    searchOverlay.classList.add("hidden");
  }
  if (searchInput) {
    searchInput.value = "";
    searchInput.blur();
  }
}

async function renderSearchSuggestions(
  container: HTMLElement | null,
): Promise<void> {
  if (!container) return;

  container.innerHTML = `
    <div style="padding: 14px 4px 10px 4px; font-size: 12px; font-weight: 700; color: #888; text-transform: uppercase;">
      Pencarian Populer & Rekomendasi
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px;">
      ${[
        "One Piece",
        "Solo Leveling",
        "Frieren",
        "Jujutsu Kaisen",
        "Renegade Immortal",
        "Spiderman",
        "Avatar",
      ]
        .map(
          (keyword) => `
        <button class="suggestion-tag" data-kw="${keyword}" style="
          background: #242424;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 16px;
          padding: 6px 14px;
          font-size: 12px;
          color: #E0E0E0;
          cursor: pointer;
        ">
          ${keyword}
        </button>
      `,
        )
        .join("")}
    </div>
  `;

  container.querySelectorAll(".suggestion-tag").forEach((tag) => {
    tag.addEventListener("click", () => {
      const kw = tag.getAttribute("data-kw");
      const input = document.getElementById(
        "global-search-input",
      ) as HTMLInputElement | null;
      if (kw && input) {
        input.value = kw;
        executeLiveSearch(kw, container);
      }
    });
  });
}

async function executeLiveSearch(
  query: string,
  container: HTMLElement | null,
): Promise<void> {
  if (!container) return;

  try {
    const [animeRes, lk21Res, filmRes, komikRes, comixRes] = await Promise.allSettled([
      animeDonghuaService.search(query),
      lk21Service.search(query),
      filmSeriesService.search(query),
      komikService.search(query, 1, "standard"),
      comixService.search(query, 1),
    ]);

    const results: MediaItem[] = [];
    const seenFilmSlugs = new Set<string>();

    if (animeRes.status === "fulfilled" && Array.isArray(animeRes.value)) {
      results.push(...animeRes.value);
    }

    if (lk21Res.status === "fulfilled" && Array.isArray(lk21Res.value?.results)) {
      lk21Res.value.results.forEach((item: any) => {
        const isSeries = item.contentType === "tv_series" || item.type === "series" || item.isSeries;
        seenFilmSlugs.add(item.slug);
        results.push({
          id: item.slug,
          title: item.title,
          url: isSeries ? `/series/${item.slug}` : `/movie/${item.slug}`,
          slug: item.slug,
          poster: item.poster || item.posterPath || "",
          type: isSeries ? "series" : "movie",
          typeName: isSeries ? "Serial TV" : "Film",
          rating: item.voteAverage ? String(item.voteAverage) : "8.0",
          year: item.year ? String(item.year) : "",
          quality: item.quality || "HD",
          synopsis: item.overview || "",
          genres: Array.isArray(item.genres) ? item.genres : [],
          source: "lk21",
        });
      });
    }

    if (filmRes.status === "fulfilled" && filmRes.value) {
      const filmItems =
        filmRes.value.results || (filmRes.value as any).data || [];
      if (Array.isArray(filmItems)) {
        filmItems.forEach((item: any) => {
          if (seenFilmSlugs.has(item.slug)) return;
          const isSeries = item.contentType === "tv_series" || item.type === "series";
          results.push({
            id: item._id || item.id || item.slug,
            title: item.title,
            url: isSeries ? `/series/${item.slug}` : `/movie/${item.slug}`,
            slug: item.slug,
            poster: item.poster || item.thumbnail || "",
            type: isSeries ? "series" : "movie",
            typeName: isSeries ? "Serial TV" : "Film",
            rating: item.rating ? String(item.rating) : "8.0",
            year: item.year ? String(item.year) : "",
            quality: item.quality || "HD",
            synopsis: item.overview || "",
            genres: Array.isArray(item.genres) ? item.genres : [],
            source: "film",
          });
        });
      }
    }

    const pushComic = (c: any, comicSrc: string) => {
      results.push({
        id: c.slug || c.id,
        title: c.title,
        url: c.url,
        slug: c.slug,
        poster: c.poster || "",
        type: "comic" as any,
        typeName: comicSrc === "comix" ? `${c.type || "Comic"} (EN)` : c.type || "Komik",
        rating: c.rating || "9.0",
        synopsis: c.synopsis || "",
        genres: c.genres || [],
        source: "comic" as any,
        comicSource: comicSrc,
      } as any);
    };

    if (komikRes.status === "fulfilled" && komikRes.value && Array.isArray(komikRes.value.items)) {
      komikRes.value.items.forEach((c: any) => pushComic(c, "standard"));
    }
    if (comixRes.status === "fulfilled" && comixRes.value && Array.isArray(comixRes.value.items)) {
      comixRes.value.items.forEach((c: any) => pushComic(c, "comix"));
    }

    currentSearchResults = results;

    if (results.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="fallback-icon">
            <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>
          <div class="fallback-title">Tidak ada hasil</div>
          <div class="fallback-desc">Kata kunci "${escapeHtml(query)}" tidak ditemukan. Coba gunakan judul lain.</div>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div style="padding: 10px 4px 8px 4px; font-size: 12px; font-weight: 700; color: #888; text-transform: uppercase;">
        Ditemukan ${results.length} Judul
      </div>
      ${results.map((item) => renderSearchResultItemHtml(item)).join("")}
    `;

    attachSearchResultListeners(container, results);
  } catch (err) {
    console.warn("Gagal melakukan pencarian live:", err);
    container.innerHTML = `
      <div class="error-state">
        <div class="fallback-title">Gagal Mencari</div>
        <div class="fallback-desc">Terjadi kendala jaringan saat mencari data. Silakan coba lagi.</div>
      </div>
    `;
  }
}

function renderSearchResultItemHtml(item: MediaItem): string {
  const thumb = item.poster || (item as any).posterUrl || "";
  const typeBadge =
    item.typeName ||
    (item.type === "anime"
      ? "Anime"
      : item.type === "donghua"
        ? "Donghua"
        : "Film");

  return `
    <div class="search-result-item" data-id="${escapeHtml(item.slug || item.id)}" role="button" tabindex="0" style="
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 4px;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      cursor: pointer;
    ">
      <img class="search-result-thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" style="
        width: 48px;
        height: 68px;
        object-fit: cover;
        border-radius: 6px;
        background: #242424;
      " />
      <div class="search-result-info" style="flex: 1; min-width: 0;">
        <div class="search-result-title" style="
          font-size: 14px;
          font-weight: 700;
          color: #FFFFFF;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          margin-bottom: 4px;
        ">${escapeHtml(item.title)}</div>
        <div class="search-result-meta" style="display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: #999;">
          <span style="background: rgba(229,9,20,0.18); color: #E50914; padding: 1px 6px; border-radius: 3px; font-weight: 700; font-size: 10px;">${escapeHtml(typeBadge)}</span>
          ${item.rating ? `<span style="color: #FFD700; font-weight: 700;">★ ${escapeHtml(item.rating)}</span>` : ""}
          ${item.episode || (item as any).latestEpisode ? `<span>${escapeHtml(item.episode || (item as any).latestEpisode)}</span>` : ""}
        </div>
      </div>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#7A7A7A" stroke-width="2">
        <polyline points="9 18 15 12 9 6"></polyline>
      </svg>
    </div>
  `;
}

function attachSearchResultListeners(
  container: HTMLElement,
  allItems: MediaItem[],
): void {
  const resultRows = container.querySelectorAll(".search-result-item");
  resultRows.forEach((row) => {
    row.addEventListener("click", () => {
      const id = row.getAttribute("data-id");
      const item = allItems.find((i) => (i.slug || i.id) === id);
      if (item) {
        closeSearchOverlay();
        if (item.source === "comic" || (item as any).type === "comic") {
          setActiveTab("komik");
          window.dispatchEvent(
            new CustomEvent("keiol-open-comic-detail", {
              detail: {
                slug: item.slug,
                url: item.url,
                title: item.title,
                poster: item.poster,
                type: item.typeName || "Komik",
                source: (item as any).comicSource || "standard",
              },
            }),
          );
        } else {
          openDetailSheet(item);
        }
      }
    });
  });
}

function escapeHtml(str: string): string {
  if (!str) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
