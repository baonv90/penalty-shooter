import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as THREE from 'three';

const bundle = await build({
  entryPoints: [new URL('../src/utils/models.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node', external: ['three'],
});
const source = bundle.outputFiles[0].text.replaceAll('"three"', JSON.stringify(import.meta.resolve('three')));
const { createOptimizedStadium } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('supporter shirts and flags use the corresponding team jersey color', () => {
  const home = 0xdc2626;
  const away = 0x2563eb;
  const stadium = createOptimizedStadium(home, away);
  const color = new THREE.Color(), hsl = {}, team = {};
  const matches = (hex) => {
    // Shading only darkens a shirt; its hue stays that of the team.
    color.getHSL(hsl);
    new THREE.Color(hex).getHSL(team);
    return Math.abs(hsl.h - team.h) < 0.02;
  };
  for (let flag = 0; flag < stadium.flagCount; flag++) {
    const holder = flag * 18;
    const expected = stadium.fanPositions[holder].isHome ? home : away;
    stadium.bodiesInstanced.getColorAt(holder, color);
    assert.ok(matches(expected), 'a flag holder wears the team shirt');
    stadium.flagsInstanced.getColorAt(flag, color);
    assert.equal(color.getHex(), expected);
  }
  let supporters = 0;
  stadium.fanPositions.forEach((fan, index) => {
    stadium.bodiesInstanced.getColorAt(index, color);
    if (matches(fan.isHome ? home : away)) supporters++;
  });
  assert.ok(supporters / stadium.fanPositions.length > 0.6, 'most of the crowd wears a team shirt');
});
