import { describe, expect, it } from 'vitest';
import { EMPTY_POST, postSlug, postStatusLabel, validatePostDraft } from '~/components/admin/blog/post-form';

describe('post form helpers', () => {
  it('makes a slug from a Vietnamese title', () => {
    expect(postSlug('Hướng dẫn chấm điểm thẻ Pokémon — Đợt 2!')).toBe('huong-dan-cham-diem-the-pokemon-dot-2');
  });

  it('labels statuses in Vietnamese', () => {
    expect(postStatusLabel('PUBLISHED')).toBe('Đã xuất bản');
    expect(postStatusLabel('ARCHIVED')).toBe('Đã ẩn');
  });

  it('validates required fields and slug format', () => {
    expect(Object.keys(validatePostDraft(EMPTY_POST)).sort()).toEqual(['slug', 'title']);
    expect(validatePostDraft({ ...EMPTY_POST, title: 'A', slug: 'Có Dấu' }).slug).toBeTruthy();
    expect(validatePostDraft({ ...EMPTY_POST, title: 'A', slug: 'a-b' })).toEqual({});
  });

  it('requires content to publish', () => {
    const e = validatePostDraft({ ...EMPTY_POST, title: 'A', slug: 'a', status: 'PUBLISHED', content: '<p> </p>' });
    expect(e.content).toBeTruthy();
  });
});
