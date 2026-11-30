import { splitBody } from './ArchiveBody';

test('splitBody: Facebook figures become embeds, the rest stays HTML', () => {
  const html =
    '<p>Unu</p><figure class="embed embed-facebook" data-url="https://www.facebook.com/watch/?v=1&amp;x=2">' +
    '<a href="https://www.facebook.com/watch/?v=1&amp;x=2">Vezi videoclipul pe Facebook</a></figure><p>Doi</p>';
  expect(splitBody(html)).toEqual([
    { html: '<p>Unu</p>' },
    { facebook: 'https://www.facebook.com/watch/?v=1&x=2' },
    { html: '<p>Doi</p>' },
  ]);
});

test('splitBody: YouTube and images untouched; empty body', () => {
  const html = '<figure class="embed embed-youtube"><iframe src="x"></iframe></figure><figure><img src="y"></figure>';
  expect(splitBody(html)).toEqual([{ html }]);
  expect(splitBody('')).toEqual([]);
});
