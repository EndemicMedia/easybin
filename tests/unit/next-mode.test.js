const { choose } = require('../../next/shared/mode');

test.each([
    ['nothing set, small', {}, 'phone'],
    ['nothing set, wide', { wide: true }, 'desktop'],
    ['saved auto', { saved: 'auto', wide: true }, 'desktop'],
    ['saved phone on a wide window', { saved: 'phone', wide: true }, 'phone'],
    ['saved desktop on a phone', { saved: 'desktop' }, 'desktop'],
    ['saved station', { saved: 'station', wide: true }, 'station'],
    ['address beats saved', { query: '?mode=phone', saved: 'station' }, 'phone'],
    ['address desktop', { query: '?mode=desktop' }, 'desktop'],
    ['address station', { query: '?mode=station', saved: 'phone' }, 'station'],
    ['setup is the station', { query: '?setup=1' }, 'station'],
    ['setup beats mode', { query: '?mode=phone&setup=1' }, 'station'],
    ['setup=0 is nothing', { query: '?setup=0' }, 'phone'],
    ['unknown values are ignored', { query: '?mode=kiosk', saved: 'x', wide: true }, 'desktop']
])('%s', (_, input, expected) => expect(choose(input)).toBe(expected));
