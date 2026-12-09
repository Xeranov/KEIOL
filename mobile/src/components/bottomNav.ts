/**
 * KEIOL Mobile - Floating Bottom Navigation Bar Component
 */

import { updateTopBarTitle } from './topBar';

export type NavTabId = 'anime' | 'film' | 'komik' | 'profile';

interface TabMeta {
  id: NavTabId;
  title: string;
  viewId: string;
}

const TABS: Record<NavTabId, TabMeta> = {
  film: { id: 'film', title: 'Film & Serial', viewId: 'view-film' },
  anime: { id: 'anime', title: 'Anime & Donghua', viewId: 'view-anime' },
  komik: { id: 'komik', title: 'Komik', viewId: 'view-komik' },
  profile: { id: 'profile', title: 'Profile', viewId: 'view-profile' }
};

let currentTab: NavTabId = 'film';

export function initBottomNav(onTabChanged?: (tab: NavTabId) => void): void {
  const navContainer = document.getElementById('bottom-nav');
  if (!navContainer) return;

  let comicTabTapCount = 0;
  let comicTabTapTimer: any = null;

  const navButtons = navContainer.querySelectorAll('.nav-item');
  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab') as NavTabId;

      // Easter Egg: 10x ketukan berturut-turut pada tab Komik untuk membuka mode komik alternatif
      if (tabId === 'komik') {
        comicTabTapCount++;
        clearTimeout(comicTabTapTimer);
        comicTabTapTimer = setTimeout(() => {
          comicTabTapCount = 0;
        }, 3500);

        if (comicTabTapCount >= 10) {
          comicTabTapCount = 0;
          clearTimeout(comicTabTapTimer);
          window.dispatchEvent(new CustomEvent('keiol-comic-easter-egg'));
        }
      } else {
        comicTabTapCount = 0;
        clearTimeout(comicTabTapTimer);
      }

      if (tabId && TABS[tabId]) {
        switchTab(tabId, onTabChanged);
      }
    });
  });

  // Set default initial tab (Film & Serial first)
  switchTab('film', onTabChanged);
}

export function setActiveTab(tabId: NavTabId): void {
  switchTab(tabId);
}

export function getActiveTab(): NavTabId {
  return currentTab;
}

function switchTab(tabId: NavTabId, callback?: (tab: NavTabId) => void): void {
  currentTab = tabId;
  const tabMeta = TABS[tabId];

  // Update nav item active states
  const navContainer = document.getElementById('bottom-nav');
  if (navContainer) {
    navContainer.querySelectorAll('.nav-item').forEach(btn => {
      if (btn.getAttribute('data-tab') === tabId) {
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
      } else {
        btn.classList.remove('active');
        btn.setAttribute('aria-selected', 'false');
      }
    });
  }

  // Update top bar title
  updateTopBarTitle(tabMeta.title);

  // Switch view containers
  const viewContainers = document.querySelectorAll('.app-view');
  viewContainers.forEach(view => {
    if (view.id === tabMeta.viewId) {
      view.classList.remove('hidden');
      view.classList.add('active');
    } else {
      view.classList.add('hidden');
      view.classList.remove('active');
    }
  });

  // Reset scroll to top smoothly when switching tabs
  window.scrollTo({ top: 0, behavior: 'auto' });

  // Broadcast custom event for other subsystems
  window.dispatchEvent(new CustomEvent('keiol-tab-change', {
    detail: { tab: tabId, title: tabMeta.title }
  }));

  if (callback) {
    callback(tabId);
  }
}
