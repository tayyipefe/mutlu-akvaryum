'use strict';
// Oyun ekranının ihtiyaç duyduğu dış kütüphane dosyaları (internete bağlı kalmasın diye projeden verilir).
// Sadece bu listedeki dosyalar verilir; başka hiçbir yol node_modules'a erişemez.
const path = require('node:path');

const IZINLI = {
  '/vendor/three/three.module.js': ['node_modules', 'three', 'build', 'three.module.js'],
  '/vendor/three/RoomEnvironment.js': ['node_modules', 'three', 'examples', 'jsm', 'environments', 'RoomEnvironment.js'],
};

function vendorYolu(pathname, root) {
  const parca = Object.prototype.hasOwnProperty.call(IZINLI, pathname) ? IZINLI[pathname] : null;
  return parca ? path.join(root, ...parca) : null;
}

module.exports = { vendorYolu };
