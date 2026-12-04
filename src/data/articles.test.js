import { vi } from 'vitest';
import { mergeLists } from './articles';

vi.mock('../components/Client', () => ({ default: { fetch: vi.fn() } }));

const s = (id, slug, at) => ({ _id: id, slug, publishedAt: at });

test('mergeLists: newest first, archive fills in, same article listed once', () => {
  const sanity = [s('a', 'unu', '2024-01-02T10:00:00Z'), s('b', 'doi', '2024-01-02T08:00:00Z')];
  const archive = [
    { ...s('a', 'unu', '2024-01-02T10:00:00Z'), source: 'archive' }, // same article
    { ...s('c', 'trei', '2024-01-02T09:00:00Z'), source: 'archive' }, // archive only
    { ...s('x', 'doi', '2024-01-02T07:00:00Z'), source: 'archive' }, // slug taken by Sanity
  ];
  const out = mergeLists(sanity, archive);
  expect(out.map((p) => p.slug)).toEqual(['unu', 'trei', 'doi']);
  expect(out.map((p) => p.source)).toEqual(['sanity', 'archive', 'sanity']);
});

test('mergeLists: archive missing (null) leaves the Sanity list', () => {
  expect(mergeLists([s('a', 'unu', '2024-01-02T10:00:00Z')], null).map((p) => p.slug)).toEqual(['unu']);
});
