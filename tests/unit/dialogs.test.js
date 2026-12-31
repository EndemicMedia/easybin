const Dialogs = require('../../src/js/dialogs');

const el = id => document.getElementById(id);
const press = (key, shiftKey = false) =>
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));

beforeEach(() => {
    document.body.innerHTML = `<button id="opener">o</button>
        <div id="modal" class="hidden"><div role="dialog">
            <button id="x" data-dialog-close>x</button><button id="last">more</button>
        </div></div>`;
    el('opener').focus();
    Dialogs.open(el('modal'));
});
afterEach(() => Dialogs.close(el('modal')));

test('moves focus in, and Escape closes and gives it back', () => {
    expect(document.activeElement).toBe(el('x'));
    press('Escape');
    expect(el('modal').classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(el('opener'));
    expect(Dialogs.isOpen()).toBe(false);
});

test('keeps Tab inside the dialog', () => {
    press('Tab', true);
    expect(document.activeElement).toBe(el('last'));
    press('Tab');
    expect(document.activeElement).toBe(el('x'));
});

test('the close button and the backdrop close it', () => {
    el('x').click();
    expect(Dialogs.isOpen()).toBe(false);
    Dialogs.open(el('modal'));
    el('modal').click();
    expect(Dialogs.isOpen()).toBe(false);
});
