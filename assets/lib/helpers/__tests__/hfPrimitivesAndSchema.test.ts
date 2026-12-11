import { describe, expect, it } from 'vitest';
import { applyFlatArchetypeOverrides, buildArchetypeSchema } from '../../catalog/schema-builder.ts';

describe('buildArchetypeSchema & applyFlatArchetypeOverrides', () => {
  it('generates Inspector PropField[] schema from catalog + nested props and round-trips flat edits', () => {
    const initialProps = {
      shotId: 'S02-B',
      duration: 210,
      theme: 'light-ui',
      header: { eyebrow: '核心机制', title: '能量密度对比' },
      source: '公开论文数据',
      accentColor: '#1e40af',
      items: [
        { label: '液态锂电', value: '260 Wh/kg' },
        { label: '固态原型', value: '450 Wh/kg' },
      ],
    };

    const schema = buildArchetypeSchema('BarCompareShot', initialProps);
    const keys = schema.map((f) => f.key);
    expect(keys).toContain('theme');
    expect(keys).toContain('header.eyebrow');
    expect(keys).toContain('header.title');
    expect(keys).toContain('source');
    expect(keys).toContain('accentColor');
    expect(keys).toContain('items.0.label');
    expect(keys).toContain('items.1.value');

    const updated = applyFlatArchetypeOverrides(initialProps, {
      'header.title': '能量密度实测',
      'items.0.label': '三元锂电',
      duration: 999, // must be ignored to protect validateShotPartition lock
    });

    expect(updated.header.title).toBe('能量密度实测');
    expect(updated.items[0].label).toBe('三元锂电');
    expect(updated.items[1].label).toBe('固态原型');
    expect(updated.duration).toBe(210);
    // Original object must remain untouched
    expect(initialProps.header.title).toBe('能量密度对比');
  });
});
