/**
 * KEIOL Mobile - Bookmarks / Daftar Putar (My List) Storage
 * Stores rich media & comic bookmark entries so Daftar Putar works offline & across all sources.
 */

export interface BookmarkEntry {
  id: string;
  slug: string;
  title: string;
  poster: string;
  type: string;
  url: string;
  source: string;
  rating?: string;
  year?: string | number;
  quality?: string;
  addedAt: number;
}

const BOOKMARKS_KEY = 'keiol_my_list';

class BookmarksStorage {
  private loadRaw(): Array<string | BookmarkEntry> {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  private saveRaw(list: Array<string | BookmarkEntry>): void {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('keiol-bookmarks-updated'));
    } catch (_) {}
  }

  public getAll(): BookmarkEntry[] {
    const raw = this.loadRaw();
    return raw
      .map((entry): BookmarkEntry | null => {
        if (!entry) return null;
        if (typeof entry === 'string') {
          return {
            id: entry,
            slug: entry,
            title: entry,
            poster: '',
            type: 'media',
            url: '',
            source: 'unknown',
            addedAt: 0,
          };
        }
        return entry;
      })
      .filter((x): x is BookmarkEntry => Boolean(x && x.id))
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }

  public isBookmarked(idOrSlug: string): boolean {
    if (!idOrSlug) return false;
    const raw = this.loadRaw();
    return raw.some((entry) =>
      typeof entry === 'string'
        ? entry === idOrSlug
        : entry.id === idOrSlug || entry.slug === idOrSlug,
    );
  }

  public toggle(item: Partial<BookmarkEntry> & { id: string }): boolean {
    const targetId = item.id || item.slug || '';
    if (!targetId) return false;
    const raw = this.loadRaw();
    const idx = raw.findIndex((entry) =>
      typeof entry === 'string'
        ? entry === targetId || entry === item.slug
        : entry.id === targetId || entry.slug === targetId || (item.slug && entry.slug === item.slug),
    );

    if (idx !== -1) {
      raw.splice(idx, 1);
      this.saveRaw(raw);
      return false;
    }

    const newEntry: BookmarkEntry = {
      id: targetId,
      slug: item.slug || targetId,
      title: item.title || targetId,
      poster: item.poster || '',
      type: item.type || 'movie',
      url: item.url || '',
      source: item.source || 'lk21',
      rating: item.rating,
      year: item.year,
      quality: item.quality,
      addedAt: Date.now(),
    };
    raw.unshift(newEntry);
    this.saveRaw(raw);
    return true;
  }

  public remove(idOrSlug: string): void {
    const raw = this.loadRaw().filter((entry) =>
      typeof entry === 'string'
        ? entry !== idOrSlug
        : entry.id !== idOrSlug && entry.slug !== idOrSlug,
    );
    this.saveRaw(raw);
  }

  public clear(): void {
    try {
      localStorage.removeItem(BOOKMARKS_KEY);
      window.dispatchEvent(new CustomEvent('keiol-bookmarks-updated'));
    } catch (_) {}
  }
}

export const bookmarksStorage = new BookmarksStorage();
export default bookmarksStorage;
