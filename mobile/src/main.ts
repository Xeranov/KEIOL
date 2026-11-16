/**
 * KEIOL Mobile - Application Entry Point
 */

import { initTopBar } from './components/topBar';
import { initBottomNav, NavTabId, getActiveTab, setActiveTab } from './components/bottomNav';
import { initDetailSheet, isDetailSheetOpen, closeDetailSheet } from './components/detailSheet';
import { renderAnimeDonghuaView } from './views/animeDonghuaView';
import { renderFilmSeriesView } from './views/filmSeriesView';
import { renderKomikView } from './views/komikView';
import { renderProfileView } from './views/profileView';
import { comicReader } from './reader/comicReader';
import { mobilePlayer } from './player/mobilePlayer';
import { animeDonghuaService } from './services/animeDonghuaService';
import { filmSeriesService } from './services/filmSeriesService';
import { showToast } from './components/toast';
import { App } from '@capacitor/app';

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Global UI Components
  initTopBar();
  initDetailSheet();
  comicReader.init();

  // Register Android Hardware Back Button listener
  App.addListener('backButton', () => {
    if (mobilePlayer.isOpen()) {
      mobilePlayer.close();
      return;
    }
    if (comicReader.isOpen()) {
      comicReader.close();
      return;
    }
    if (isDetailSheetOpen()) {
      closeDetailSheet();
      return;
    }
    if (getActiveTab() !== 'anime') {
      setActiveTab('anime');
      return;
    }
    App.exitApp();
  });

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

  // Global media play event listener (Real live streaming data, zero mock)
  window.addEventListener('keiol-play-media', (async (e: CustomEvent) => {
    const detail = e.detail;
    if (!detail || !detail.media) return;

    const media = detail.media;
    let videoUrl = detail.streamUrl || '';
    let subtitleText = '';
    let episodeUrl = '';

    const episode = media.episodes?.find((ep: any) => ep.id === detail.episodeId || ep.slug === detail.episodeId) || media.episodes?.[0];
    if (episode) {
      videoUrl = episode.streamUrl || '';
      subtitleText = episode.title || `Episode ${episode.number || 1}`;
      episodeUrl = episode.url || episode.id || '';
    } else {
      subtitleText = media.type === 'movie' ? 'Film Lengkap' : 'Episode Terbaru';
      episodeUrl = media.url || media.id || '';
    }

    // Resolusi siaran live asli jika belum ada stream URL langsung
    let resolvedStreamType: 'direct' | 'hls' | 'iframe' | null = null;
    let streamSubtitles: any[] = [];
    if (!videoUrl || videoUrl.includes('test-streams.mux.dev')) {
      showToast('Menghubungkan ke siaran langsung...', 'info');

      // Tampilkan player loading screen segera agar pengguna tidak menunggu di layar kosong
      mobilePlayer.showLoading(media.title, 'Menghubungkan ke siaran langsung...');

      try {
        if (media.source === 'film' || media.type === 'movie' || media.type === 'series') {
          const isMovie = media.type === 'movie';
          const contentType = isMovie ? 'movie' : 'episode';
          let contentId = isMovie ? (media.id || media.slug) : episode?.id;

          // If series and no specific episode was chosen, resolve season 1 episode 1
          if (!isMovie && !contentId) {
            try {
              const seasonData = await filmSeriesService.getSeasonEpisodes(media.slug || media.id, 1);
              const eps = seasonData?.season?.episodes || seasonData?.episodes || [];
              if (eps.length > 0) {
                contentId = eps[0].id;
                subtitleText = eps[0].title || `Episode ${eps[0].episodeNumber || 1}`;
              }
            } catch (epErr) {
              console.warn('Gagal mengambil episode pertama serial:', epErr);
            }
            if (!contentId) contentId = media.id || media.slug;
          }

          const streamRes = await filmSeriesService.getStreamDirect(contentType, contentId, (sec) => {
            mobilePlayer.showLoading(media.title, `Mempersiapkan siaran (${sec}s)...`);
          });
          if (streamRes && streamRes.streamUrl) {
            videoUrl = streamRes.streamUrl;
            resolvedStreamType = 'hls';
          }
          if (streamRes && Array.isArray(streamRes.subtitles)) {
            streamSubtitles = streamRes.subtitles;
          }
        } else {
          // Anime atau Donghua
          let epTargetUrl = episode?.url;
          if (!epTargetUrl) {
            // Ambil detail live untuk mengambil episode pertama/terbaru
            const fullDetail = await animeDonghuaService.getDetail(media.url || media.slug);
            if (fullDetail && fullDetail.episodes && fullDetail.episodes.length > 0) {
              const ep = fullDetail.episodes[0];
              epTargetUrl = ep.url;
              subtitleText = ep.title || `Episode ${ep.number || 1}`;
              episodeUrl = ep.url;
            }
          }

          if (epTargetUrl) {
            const streamSource = await animeDonghuaService.getEpisodeStream(
              epTargetUrl,
              media.source === 'donghua' ? 'donghua' : 'anime'
            );
            if (streamSource && streamSource.streamUrl) {
              videoUrl = streamSource.streamUrl;
              resolvedStreamType = streamSource.streamType;
            } else if (streamSource && streamSource.embedUrl) {
              videoUrl = streamSource.embedUrl;
              resolvedStreamType = 'iframe';
            } else {
              videoUrl = epTargetUrl;
              resolvedStreamType = 'iframe';
            }
          }
        }
      } catch (err: any) {
        console.warn('Gagal memuat siaran live:', err);
        mobilePlayer.hideLoading();
        showToast('Gagal memuat siaran langsung: ' + (err.message || 'Server sibuk'), 'error');
        return;
      }
    }

    if (!videoUrl) {
      mobilePlayer.hideLoading();
      showToast('Siaran langsung belum tersedia untuk judul ini', 'error');
      return;
    }

    const isFilmSeries = media.source === 'film' || media.type === 'movie' || media.type === 'series';
    const filmContentType = isFilmSeries ? (media.type === 'movie' ? 'movie' : 'episode') : undefined;
    const filmContentId = isFilmSeries ? (media.type === 'movie' ? (media.id || media.slug) : (episode?.id || media.id || media.slug)) : undefined;

    mobilePlayer.open({
      videoUrl,
      title: media.title,
      subtitle: subtitleText,
      animeSlug: media.slug || media.id,
      episodeUrl: episodeUrl || media.url || media.id,
      poster: media.poster || media.backdrop,
      source: media.source,
      streamType: resolvedStreamType,
      subtitles: streamSubtitles,
      episodeNumber: episode?.number ? Number(episode.number) : 1,
      contentType: filmContentType,
      contentId: filmContentId
    });
  }) as EventListener);
});
