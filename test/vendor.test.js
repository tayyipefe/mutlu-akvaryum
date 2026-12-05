'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { vendorYolu } = require('../src/vendor');

const ROOT = path.join(__dirname, '..');

test('three.js ana dosyası node_modules içinden verilir', () => {
  assert.equal(
    vendorYolu('/vendor/three/three.module.js', ROOT),
    path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js'),
  );
});

test('oda yansıması dosyası examples klasöründen verilir', () => {
  assert.equal(
    vendorYolu('/vendor/three/RoomEnvironment.js', ROOT),
    path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'environments', 'RoomEnvironment.js'),
  );
});

test('izin listesinde olmayan yollar verilmez', () => {
  assert.equal(vendorYolu('/vendor/three/../../config.json', ROOT), null);
  assert.equal(vendorYolu('/vendor/three/package.json', ROOT), null);
  assert.equal(vendorYolu('/vendor/three/', ROOT), null);
  assert.equal(vendorYolu('/index.html', ROOT), null);
});
