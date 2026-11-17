/**
 * KEIOL Mobile - Application Entry Point
 */

import { initTopBar, isSearchOpen, closeSearchOverlay } from './components/topBar';
import { initBottomNav, NavTabId, getActiveTab, setActiveTab } from './components/bottomNav';
import { initDetailSheet, isDetailSheetOpen, closeDetailSheet } from './components/detailSheet';
import { renderAnimeDonghuaView } from './views/animeDonghuaView';
import { renderFilmSeriesView } from './views/filmSeriesView';
import { renderKomikView, resetKomikEasterEgg } from './views/komikView';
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

  // Track active media play request to cleanly abort if user exits or navigates back
  let currentPlayRequestId = 0;
  window.addEventListener('keiol-player-user-exit', () => {
    currentPlayRequestId++;
  });

  // Register Android Hardware Back Button listener (Fitur Back 2x untuk keluar)
  let lastBackPressTime = 0;
  App.addListener('backButton', () => {
    // 1. Jika pencarian aktif, tutup pencarian terlebih dahulu
    if (isSearchOpen()) {
      closeSearchOverlay();
      return;
    }
    // 2. Jika quick settings player terbuka, tutup quick settings
    if (mobilePlayer.isOpen() && mobilePlayer.isQuickSettingsOpen()) {
      mobilePlayer.closeQuickSettings();
      return;
    }
    // 3. Jika video player sedang terbuka, tutup player
    if (mobilePlayer.isOpen()) {
      currentPlayRequestId++;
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

    // Berada di tab utama: Periksa ketukan ganda dalam 2 detik
    const now = Date.now();
    if (now - lastBackPressTime < 2000) {
      App.exitApp();
    } else {
      lastBackPressTime = now;
      showToast('Tekan sekali lagi untuk keluar dari aplikasi', 'info');
    }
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
    // Reset status Easter Egg seketika setiap kali pengguna beralih tab
    if (tabId !== 'komik') {
      resetKomikEasterEgg();
    }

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

  // Helper to determine if a URL is already a resolved, playable direct media stream
  const isPlayableStream = (url: string): boolean => {
    if (!url || typeof url !== 'string') return false;
    if (url.includes('test-streams.mux.dev')) return false;
    // If it's an article/page URL or API endpoint, it requires resolution
    if (url.startsWith('/watch/') || url.includes('/episode/') || url.includes('otakudesu.blog') || url.includes('anichin.ro') || url.includes('idlixku.com')) {
      return false;
    }
    // Must be a direct media stream URL (m3u8, mp4, etc.)
    return url.includes('.m3u8') || url.includes('.mp4') || url.includes('.webm') || url.includes('.mkv') ||
           url.includes('cdn.odcloud.net') || url.includes('pixeldrain.com/api/file') || url.includes('yourupload.com') ||
           url.includes('googleusercontent.com') || url.includes('googlevideo.com');
  };

  // Global media play event listener (Real live streaming data, zero mock)
  window.addEventListener('keiol-play-media', (async (e: CustomEvent) => {
    const detail = e.detail;
    if (!detail || !detail.media) return;

    const thisRequestId = ++currentPlayRequestId;
    const media = detail.media;
    let videoUrl = detail.streamUrl || '';
    let subtitleText = '';
    let episodeUrl = detail.episodeUrl || '';
    const episodeId = detail.episodeId || '';

    const episode = media.episodes?.find((ep: any, idx: number) =>
      ep.id === detail.episodeId ||
      ep.slug === detail.episodeId ||
      ep.url === detail.episodeId ||
      ep.url === detail.episodeUrl ||
      String(idx) === String(detail.episodeId)
    ) || media.episodes?.[0];

    if (episode) {
      videoUrl = episode.streamUrl || '';
      subtitleText = episode.title || `Episode ${episode.number || 1}`;
      episodeUrl = episode.url || episode.id || episodeUrl;
    } else {
      subtitleText = media.type === 'movie' ? 'Film Lengkap' : 'Episode Terbaru';
      episodeUrl = media.url || media.id || episodeUrl;
    }

    // Resolusi siaran live asli jika belum ada stream URL langsung
    let resolvedStreamType: 'direct' | 'hls' | 'iframe' | null = null;
    let streamSubtitles: any[] = [];
    if (!isPlayableStream(videoUrl)) {
      // Buka player loading screen dengan progress bar segera saat user meng-klik film
      mobilePlayer.showLoadingProgress(media.title, 'Menghubungkan ke siaran langsung...', 15);

      try {
        if (media.source === 'film' || media.type === 'movie' || media.type === 'series') {
          const isMovie = media.type === 'movie';
          const contentType = isMovie ? 'movie' : 'episode';
          let rawId = isMovie ? (media.id || media.slug) : (episodeId || episode?.id);
          let contentId = String(rawId || '').replace(/^\/(?:movies?|series|watch)\//, '');

          const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

          // Movie: jika contentId berupa slug (bukan format UUID), resolve UUID aslinya dari API detail
          if (isMovie && (!contentId || !uuidRegex.test(contentId))) {
            try {
              const cleanSlug = (media.slug || contentId || media.id || '').replace(/^\/(?:movies?|watch)\//, '');
              const movieDetail = await filmSeriesService.getMovieDetail(cleanSlug);
              if (movieDetail && movieDetail.id) {
                contentId = movieDetail.id;
              }
            } catch (mErr) {
              console.warn('Gagal resolve UUID film:', mErr);
            }
          }

          // Series: jika contentId kosong atau bukan episode UUID, ambil episode 1 season 1 secara otomatis
          if (!isMovie && (!contentId || !uuidRegex.test(contentId))) {
            try {
              const cleanSlug = (media.slug || media.id || '').replace(/^\/(?:series|watch)\//, '');
              const seasonData = await filmSeriesService.getSeasonEpisodes(cleanSlug, 1);
              if (thisRequestId !== currentPlayRequestId) return;
              const eps = seasonData?.season?.episodes || seasonData?.episodes || [];
              if (eps.length > 0) {
                contentId = eps[0].id;
                subtitleText = eps[0].title || `Episode ${eps[0].episodeNumber || 1}`;
              }
            } catch (epErr) {
              console.warn('Gagal mengambil episode pertama serial:', epErr);
            }
          }

          if (thisRequestId !== currentPlayRequestId) return;

          const streamRes = await filmSeriesService.getStreamDirect(contentType, contentId, (sec) => {
            if (thisRequestId !== currentPlayRequestId) return;
            const countdownProgress = Math.min(80, Math.round(35 + ((15 - sec) / 15) * 45));
            mobilePlayer.updateLoadingProgress(`Menyiapkan tiket siaran (${sec}s)...`, countdownProgress);
          });

          if (thisRequestId !== currentPlayRequestId) return;

          mobilePlayer.updateLoadingProgress('Mendapatkan link siaran HLS...', 85);

          if (streamRes && streamRes.streamUrl) {
            videoUrl = streamRes.streamUrl;
            resolvedStreamType = 'hls';
          }
          if (streamRes && Array.isArray(streamRes.subtitles)) {
            streamSubtitles = streamRes.subtitles;
          }
        } else {
          // Anime atau Donghua
          if (thisRequestId !== currentPlayRequestId) return;
          mobilePlayer.updateLoadingProgress('Mengambil rincian episode...', 35);
          let epTargetUrl = detail.episodeUrl || episode?.url;
          if (!epTargetUrl) {
            const fullDetail = await animeDonghuaService.getDetail(media.url || media.slug);
            if (thisRequestId !== currentPlayRequestId) return;
            if (fullDetail && fullDetail.episodes && fullDetail.episodes.length > 0) {
              const ep = fullDetail.episodes[0];
              epTargetUrl = ep.url;
              subtitleText = ep.title || `Episode ${ep.number || 1}`;
              episodeUrl = ep.url;
            }
          }

          if (thisRequestId !== currentPlayRequestId) return;

          if (epTargetUrl) {
            mobilePlayer.updateLoadingProgress('Mencari server video terbaik...', 60);
            const streamSource = await animeDonghuaService.getEpisodeStream(
              epTargetUrl,
              media.source === 'donghua' ? 'donghua' : 'anime'
            );
            if (thisRequestId !== currentPlayRequestId) return;
            mobilePlayer.updateLoadingProgress('Mendapatkan link siaran langsung...', 85);
            if (streamSource && streamSource.streamUrl) {
              videoUrl = streamSource.streamUrl;
              resolvedStreamType = streamSource.streamType;
            } else if (streamSource && streamSource.embedUrl) {
              // Extract direct stream from embed
              const direct = await animeDonghuaService.resolveDesuStream(streamSource.embedUrl);
              if (direct) {
                videoUrl = direct;
                resolvedStreamType = direct.includes('.m3u8') ? 'hls' : 'direct';
              } else {
                throw new Error('Link streaming langsung tidak dapat diekstrak.');
              }
            } else {
              throw new Error('Server video sedang offline atau dalam pemeliharaan.');
            }
          }
        }
      } catch (err: any) {
        if (thisRequestId !== currentPlayRequestId) return;
        console.warn('Gagal memuat siaran live:', err);
        mobilePlayer.hideLoading();
        showToast('Gagal memuat siaran langsung: ' + (err.message || 'Server sibuk'), 'error');
        return;
      }
    }

    if (thisRequestId !== currentPlayRequestId) return;

    if (!videoUrl) {
      mobilePlayer.hideLoading();
      showToast('Siaran langsung belum tersedia untuk judul ini', 'error');
      return;
    }

    mobilePlayer.updateLoadingProgress('Memulai pemutaran video...', 95);

    const isFilmSeries = media.source === 'film' || media.type === 'movie' || media.type === 'series';
    const filmContentType = isFilmSeries ? (media.type === 'movie' ? 'movie' : 'episode') : undefined;
    const filmContentId = isFilmSeries ? (media.type === 'movie' ? (media.id || media.slug) : (episode?.id || media.id || media.slug)) : undefined;

    if (thisRequestId !== currentPlayRequestId) return;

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
