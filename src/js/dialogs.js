/**
 * Keyboard and focus behaviour shared by all dialogs. An overlay is shown with
 * open(); Escape, a click on the backdrop or a [data-dialog-close] button closes
 * it, and focus returns to where it was.
 */
(function () {
    const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea';
    const stack = [];
    const wired = new WeakSet();

    const isOpen = () => stack.length > 0;

    function close(overlay) {
        const index = stack.findIndex(entry => entry.overlay === overlay);
        if (index === -1) return;
        const [{ returnTo, onClose }] = stack.splice(index, 1);
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        onClose?.();
        if (returnTo?.isConnected) returnTo.focus();
    }

    function open(overlay, { onClose } = {}) {
        if (stack.some(entry => entry.overlay === overlay)) return;
        stack.push({ overlay, onClose, returnTo: document.activeElement });
        if (!wired.has(overlay)) {
            wired.add(overlay);
            overlay.addEventListener('click', event => {
                if (event.target === overlay || event.target.closest('[data-dialog-close]')) close(overlay);
            });
        }
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
        overlay.querySelector('[data-dialog-close]')?.focus();
    }

    document.addEventListener('keydown', event => {
        const top = stack[stack.length - 1];
        if (!top) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            close(top.overlay);
        } else if (event.key === 'Tab') {
            const items = [...top.overlay.querySelectorAll(FOCUSABLE)].filter(el => !el.closest('.hidden:not(.fixed)'));
            if (!items.length) return;
            const edge = event.shiftKey ? items[0] : items[items.length - 1];
            if (document.activeElement === edge || !top.overlay.contains(document.activeElement)) {
                event.preventDefault();
                items[event.shiftKey ? items.length - 1 : 0].focus();
            }
        }
    });

    const api = { open, close, isOpen };
    if (typeof window !== 'undefined') window.Dialogs = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
