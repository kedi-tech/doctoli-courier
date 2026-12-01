module.exports = function (api) {
  api.cache(true);
  return {
    // `jsxImportSource` is what lets a plain <View className="..."> work: the
    // NativeWind JSX runtime is what turns the class string into styles.
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
  };
};
