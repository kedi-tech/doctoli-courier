const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// The workspace packages are linked into node_modules by npm (Windows
// junctions). When Metro's file map does not see through a junction, every
// `@doctoli/*` import fails to resolve. Point those packages at their source
// directly: `extraNodeModules` is only consulted when the normal lookup fails.
const root = path.resolve(__dirname, '../..');
const WORKSPACE_PACKAGES = {
  '@doctoli/domain': path.join(root, 'packages/domain'),
  '@doctoli/api-client': path.join(root, 'packages/api-client'),
};
config.watchFolders = [...new Set([...(config.watchFolders ?? []), path.join(root, 'packages')])];
config.resolver.extraNodeModules = { ...config.resolver.extraNodeModules, ...WORKSPACE_PACKAGES };

// In the npm workspace, nativewind is hoisted to the repo root with its own
// nested copies of react / react-native. Force every import of these packages
// (from anywhere) to this app's single copy so the bundle has one React.
const SINGLETONS = [
  'react',
  'react-dom',
  'react-native',
  'react-native-reanimated',
  'react-native-worklets',
  'react-native-css-interop',
];
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const pkg = SINGLETONS.find((p) => moduleName === p || moduleName.startsWith(p + '/'));
  if (pkg) {
    return (upstream ?? context.resolveRequest)(
      { ...context, originModulePath: path.join(__dirname, 'package.json') },
      moduleName,
      platform
    );
  }
  return (upstream ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: './src/global.css' });
