const PILOT_CITIES = Object.freeze({
  yopal: { label: 'Yopal', bounds: [5.30, -72.43, 5.37, -72.36] },
  saravena: { label: 'Saravena' },
  arauca: { label: 'Arauca' },
  'puerto-carreno': { label: 'Puerto Carreño' }
});

function coordinates(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' ||
      !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

function buildCoverage(city = 'yopal', configured = '') {
  if (!Object.hasOwn(PILOT_CITIES, city)) throw new Error('Ciudad piloto desconocida.');
  const { label, bounds } = PILOT_CITIES[city];
  const selected = configured ? configured.split(',').map(x => x.trim() ? Number(x) : NaN) : bounds;
  if (!selected || selected.length !== 4 ||
      !coordinates(selected[0], selected[1]) || !coordinates(selected[2], selected[3]) ||
      selected[0] >= selected[2] || selected[1] >= selected[3]) throw new Error('Configura límites válidos para la ciudad piloto.');
  const [south, west, north, east] = selected;
  return {
    city, label, bounds: selected,
    contains: (lat, lng) => Boolean(coordinates(lat, lng) && lat >= south && lat <= north && lng >= west && lng <= east)
  };
}

module.exports = { buildCoverage, coordinates };
