/**
 * PWA Service Worker Registration & Chrome Install Prompt Controller
 */
import { showToast } from './ui-feedback.js?v=17';

let deferredPrompt = null;

export function initPwa() {
  // 1. Register Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then((registration) => {
          console.log('[PWA] ServiceWorker registered with scope:', registration.scope);
          registration.update().catch(() => {});
        })
        .catch((error) => {
          console.warn('[PWA] ServiceWorker registration failed:', error);
        });
    });
  }

  const installBtn = document.getElementById('btn-pwa-install');
  if (!installBtn) return;

  // Check if already running in standalone mode (installed)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
                       window.navigator.standalone === true;

  if (isStandalone) {
    installBtn.style.display = 'none';
    return;
  }

  // 2. Capture Chrome's beforeinstallprompt event
  window.addEventListener('beforeinstallprompt', (e) => {
    // Prevent mini-infobar on mobile Chrome
    e.preventDefault();
    deferredPrompt = e;

    // Show the custom install button in UI
    installBtn.style.display = 'inline-flex';
    installBtn.classList.remove('pwa-btn-hidden');
    console.log('[PWA] Chrome beforeinstallprompt ready');
  });

  // 3. User clicks Install Button
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) {
      // If prompt event hasn't fired yet or not supported, show toast guide
      showToast('브라우저 주소창의 [설치 아이콘] 또는 [메뉴 > 홈 화면에 추가]로 설치할 수 있어요.', 'info', 4500);
      return;
    }

    // Show native Chrome install prompt dialog
    deferredPrompt.prompt();

    const choiceResult = await deferredPrompt.userChoice;
    console.log('[PWA] User choice:', choiceResult.outcome);

    if (choiceResult.outcome === 'accepted') {
      console.log('[PWA] User accepted the Chrome install prompt');
      installBtn.style.display = 'none';
    }
    deferredPrompt = null;
  });

  // 4. Listen for successful install
  window.addEventListener('appinstalled', () => {
    console.log('[PWA] Application successfully installed as PWA');
    installBtn.style.display = 'none';
    deferredPrompt = null;
  });
}
