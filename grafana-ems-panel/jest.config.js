// force timezone to UTC to allow tests to work regardless of local timezone
// generally used by snapshots, but can affect specific tests
process.env.TZ = 'UTC';

module.exports = {
  // Jest configuration provided by Grafana scaffolding
  ...require('./.config/jest.config'),
  // también las pruebas del servicio de demostración (server/)
  testMatch: [...require('./.config/jest.config').testMatch, '<rootDir>/server/**/*.test.ts'],
};
