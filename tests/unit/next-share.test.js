const share = require('../../next/shared/share');

const setNavigator = values => {
    for (const [key, value] of Object.entries(values)) Object.defineProperty(navigator, key, { configurable: true, value });
};
afterEach(() => setNavigator({ share: undefined, clipboard: undefined }));

test('a shared link never carries the mode', () => {
    expect(share.address('https://x.test/easybin/next/?mode=station#a')).toBe('https://x.test/easybin/next/');
    expect(share.address('https://x.test/easybin/next/index.html?setup=1')).toBe('https://x.test/easybin/next/');
});

test('search words are encoded', () => {
    expect(share.searchUrl('Glas & Dose?')).toBe('https://www.google.com/search?q=Glas%20%26%20Dose%3F');
});

test('uses the share sheet; closing it is no failure', async () => {
    const sheet = jest.fn().mockResolvedValueOnce().mockRejectedValueOnce(Object.assign(new Error(), { name: 'AbortError' }));
    const writeText = jest.fn();
    setNavigator({ share: sheet, clipboard: { writeText } });
    expect(await share.send('A')).toBe('shared');
    expect(sheet.mock.calls[0][0]).toMatchObject({ text: 'A', url: share.address() });
    expect(await share.send('A')).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
});

test('falls back to the clipboard, then says so', async () => {
    const writeText = jest.fn().mockResolvedValue();
    setNavigator({ share: jest.fn().mockRejectedValue(new Error('no')), clipboard: { writeText } });
    expect(await share.send('A')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(`A ${share.address()}`);
    setNavigator({ share: undefined, clipboard: undefined });
    expect(await share.send('A')).toBe('failed');
});
