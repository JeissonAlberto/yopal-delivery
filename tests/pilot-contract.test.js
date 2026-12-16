const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildCoverage, coordinates } = require('../src/services/coverage');

test('Yopal de laboratorio delimita el centro y rechaza coordenadas lejanas', () => {
  const yopal = buildCoverage();
  assert.equal(yopal.contains(5.3377, -72.3958), true);
  assert.equal(yopal.contains(7.09, -70.76), false);
  assert.equal(yopal.contains(5.3377, -73), false);
});
test('otras ciudades requieren cobertura explícita y los límites inválidos fallan al arrancar', () => {
  for (const city of ['saravena', 'arauca', 'puerto-carreno']) {
    assert.throws(() => buildCoverage(city), /límites válidos/);
    assert.equal(buildCoverage(city, '6,-72,7,-71').contains(6.5, -71.5), true);
  }
  for (const bounds of ['1,,4,6', '2,2,1,3', '0,-181,2,-100', 'NaN,0,2,2']) {
    assert.throws(() => buildCoverage('yopal', bounds), /límites válidos/);
  }
  assert.throws(() => buildCoverage('otra'), /desconocida/);
  assert.throws(() => buildCoverage('constructor'), /desconocida/);
  assert.equal(coordinates('5.1', -72), null);
  assert.equal(coordinates(5.1, Infinity), null);
});
