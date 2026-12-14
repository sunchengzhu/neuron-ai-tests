const path = require('node:path')
const neuron = path.resolve(__dirname, '../../source/neuron')
const wallet = path.join(neuron, 'packages/neuron-wallet')

module.exports = {
  displayName: 'wallet-main',
  rootDir: __dirname,
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  testEnvironment: 'node',
  setupFiles: [path.join(wallet, 'tests/setup.ts')],
  modulePaths: [path.join(wallet, 'node_modules'), path.join(neuron, 'node_modules')],
  moduleNameMapper: {
    '^src/(.*)$': path.join(wallet, 'src/$1'),
    '^@wallet/(.*)$': path.join(wallet, '$1'),
    '^@ui/(.*)$': path.join(neuron, 'packages/neuron-ui/src/$1'),
  },
  transform: {
    '^.+\\.tsx?$': [
      require.resolve('ts-jest', { paths: [wallet] }),
      {
        tsconfig: path.join(__dirname, 'tsconfig.json'),
      },
    ],
  },
}
