/**
 * flying mom - UI Feedback Module
 * Provides theme-aware non-blocking toast notifications and in-app confirmation dialogs
 * to replace jarring native browser alert() / confirm() prompts on mobile PWA.
 */

let toastContainer = null;
let confirmModalEl = null;
let activeConfirmResolve = null;

function ensureToastContainer() {
  if (toastContainer && document.body.contains(toastContainer)) {
    return toastContainer;
  }
  toastContainer = document.getElementById('app-toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'app-toast-container';
    toastContainer.className = 'app-toast-container';
    toastContainer.setAttribute('aria-live', 'polite');
    toastContainer.setAttribute('aria-atomic', 'false');
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

const TOAST_ICONS = {
  success: '✅',
  error: '⚠️',
  warning: '⚡',
  info: 'ℹ️'
};

/**
 * Displays a non-blocking toast notification.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} type
 * @param {number} duration - milliseconds (default 3500)
 */
export function showToast(message, type = 'info', duration = 3500) {
  if (!message) return;
  const container = ensureToastContainer();

  // Limit max simultaneous toasts to keep mobile screens uncluttered
  while (container.children.length >= 3) {
    container.firstElementChild?.remove();
  }

  const toast = document.createElement('div');
  toast.className = `app-toast app-toast--${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const iconSpan = document.createElement('span');
  iconSpan.className = 'app-toast-icon';
  iconSpan.setAttribute('aria-hidden', 'true');
  iconSpan.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;

  const textSpan = document.createElement('span');
  textSpan.className = 'app-toast-text';
  textSpan.textContent = String(message);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'app-toast-close';
  closeBtn.setAttribute('aria-label', '알림 닫기');
  closeBtn.textContent = '×';

  toast.appendChild(iconSpan);
  toast.appendChild(textSpan);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    toast.classList.remove('is-visible');
    toast.classList.add('is-leaving');
    setTimeout(() => {
      toast.remove();
    }, 220);
  };

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dismiss();
  });
  toast.addEventListener('click', dismiss);

  requestAnimationFrame(() => {
    toast.classList.add('is-visible');
  });

  if (duration > 0) {
    setTimeout(dismiss, duration);
  }
}

function ensureConfirmModal() {
  if (confirmModalEl && document.body.contains(confirmModalEl)) {
    return confirmModalEl;
  }
  confirmModalEl = document.getElementById('app-confirm-modal');
  if (!confirmModalEl) {
    confirmModalEl = document.createElement('div');
    confirmModalEl.id = 'app-confirm-modal';
    confirmModalEl.className = 'app-confirm-overlay';
    confirmModalEl.setAttribute('role', 'alertdialog');
    confirmModalEl.setAttribute('aria-modal', 'true');
    confirmModalEl.setAttribute('aria-hidden', 'true');
    confirmModalEl.innerHTML = `
      <div class="app-confirm-dialog">
        <h3 class="app-confirm-title" id="app-confirm-title">확인</h3>
        <p class="app-confirm-message" id="app-confirm-message"></p>
        <div class="app-confirm-actions">
          <button type="button" class="btn btn-outline" id="app-confirm-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="app-confirm-ok">확인</button>
        </div>
      </div>
    `;
    document.body.appendChild(confirmModalEl);

    const resolveWith = (value) => {
      if (!confirmModalEl) return;
      confirmModalEl.classList.remove('is-active');
      confirmModalEl.setAttribute('aria-hidden', 'true');
      const fn = activeConfirmResolve;
      activeConfirmResolve = null;
      if (fn) fn(value);
    };

    confirmModalEl.querySelector('#app-confirm-cancel')?.addEventListener('click', () => resolveWith(false));
    confirmModalEl.querySelector('#app-confirm-ok')?.addEventListener('click', () => resolveWith(true));
    confirmModalEl.addEventListener('click', (e) => {
      if (e.target === confirmModalEl) {
        resolveWith(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && confirmModalEl && confirmModalEl.classList.contains('is-active')) {
        e.stopPropagation();
        resolveWith(false);
      }
    }, true);
  }
  return confirmModalEl;
}

/**
 * Displays an in-app confirmation modal dialog and resolves to true/false.
 * @param {string|{title?: string, message: string, confirmText?: string, cancelText?: string, danger?: boolean}} options
 * @returns {Promise<boolean>}
 */
export function showConfirm(options) {
  const opts = typeof options === 'string' ? { message: options } : (options || {});
  const {
    title = '확인',
    message = '',
    confirmText = '확인',
    cancelText = '취소',
    danger = false
  } = opts;

  const modal = ensureConfirmModal();

  // If a previous confirm was still pending, resolve it as false
  if (activeConfirmResolve) {
    const prev = activeConfirmResolve;
    activeConfirmResolve = null;
    prev(false);
  }

  const titleEl = modal.querySelector('#app-confirm-title');
  const msgEl = modal.querySelector('#app-confirm-message');
  const cancelBtn = modal.querySelector('#app-confirm-cancel');
  const okBtn = modal.querySelector('#app-confirm-ok');

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;
  if (cancelBtn) cancelBtn.textContent = cancelText;
  if (okBtn) {
    okBtn.textContent = confirmText;
    okBtn.className = danger ? 'btn btn-danger-solid' : 'btn btn-primary';
  }

  modal.classList.add('is-active');
  modal.setAttribute('aria-hidden', 'false');

  setTimeout(() => {
    okBtn?.focus();
  }, 30);

  return new Promise((resolve) => {
    activeConfirmResolve = resolve;
  });
}
