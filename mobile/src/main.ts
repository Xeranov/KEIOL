/**
 * KEIOL Mobile - Application Entry Point
 */

import { initTopBar } from './components/topBar';
import { initBottomNav, NavTabId } from './components/bottomNav';
import { initDetailSheet } from './components/detailSheet';
import { renderAnimeDonghuaView } from './views/animeDonghuaView';
import { renderFilmSeriesView } from './views/filmSeriesView';
import { renderKomikView } from './views/komikView';
import { renderProfileView } from './views/profileView';
import { comicReader } from './reader/comicReader';
import { mobilePlayer } from './player/mobilePlayer';

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Global UI Components
  initTopBar();
  initDetailSheet();
  comicReader.init();

  // Reference view containers
  const animeContainer = document.getElementById('view-anime');
  const filmContainer = document.getElementById('view-film');
  const komikContainer = document.getElementById('view-komik');
  const profileContainer = document.getElementById('view-profile');

  // Track whether views have been rendered to prevent redundant re-renders
  const renderedViews: Record<string, boolean> = {
    anime: false,
    film: false,
    komik: false,
    profile: false
  };

  // Render Default Tab View (Anime & Donghua)
  if (animeContainer) {
    renderAnimeDonghuaView(animeContainer);
    renderedViews.anime = true;
  }

  // Initialize Bottom Navigation with view switching callback
  initBottomNav((tabId: NavTabId) => {
    if (tabId === 'anime' && animeContainer && !renderedViews.anime) {
      renderAnimeDonghuaView(animeContainer);
      renderedViews.anime = true;
    } else if (tabId === 'film' && filmContainer && !renderedViews.film) {
      renderFilmSeriesView(filmContainer);
      renderedViews.film = true;
    } else if (tabId === 'komik' && komikContainer && !renderedViews.komik) {
      renderKomikView(komikContainer);
      renderedViews.komik = true;
    } else if (tabId === 'profile' && profileContainer) {
      // Re-render profile each time tab is opened to reflect latest storage & history
      renderProfileView(profileContainer);
      renderedViews.profile = true;
    }
  });

  // Global media play event listener
  window.addEventListener('keiol-play-media', ((e: CustomEvent) => {
    const detail = e.detail;
    if (detail && detail.media) {
      const media = detail.media;
      const episode = media.episodes?.find((ep: any) => ep.id === detail.episodeId || ep.slug === detail.episodeId) || media.episodes?.[0];
      const videoUrl = episode?.streamUrl || media.streamUrl || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
      mobilePlayer.open({
        videoUrl,
        title: media.title,
        subtitle: episode ? (episode.title || `Episode ${episode.number || 1}`) : (media.type === 'movie' ? 'Film Lengkap' : 'Episode 1'),
        animeSlug: media.slug || media.id,
        episodeUrl: episode?.url || episode?.id || media.url || media.id,
        poster: media.poster,
        source: media.source,
      });
    }
  }) as EventListener);
});
