/** License texts for crates that are published without one. */
export const crateTexts = {
  block2: ['objc2.txt'],
  dispatch: ['dispatch.txt'],
  dispatch2: ['objc2.txt'],
  dlopen2: ['dlopen2.txt'],
  objc2: ['objc2.txt'],
  'objc2-app-kit': ['objc2.txt'],
  'objc2-core-foundation': ['objc2.txt'],
  'objc2-encode': ['objc2.txt'],
  'objc2-exception-helper': ['objc2.txt'],
  'objc2-foundation': ['objc2.txt'],
  'objc2-web-kit': ['objc2.txt'],
  'webview2-com': ['webview2-rs.txt'],
  'webview2-com-sys': ['webview2-rs.txt'],
}

/** RocksDB and Snappy, whose source is inside the librocksdb-sys crate. */
export const rocksdbTexts = [
  'rocksdb/LICENSE.Apache',
  'rocksdb/LICENSE.leveldb',
  'snappy/COPYING',
]

/** Code compiled into the app that no package lists as a dependency. */
export const embedded = [
  {
    name: 'PerconaFT (in RocksDB)',
    url: 'https://github.com/percona/PerconaFT',
    text: 'perconaft.txt',
  },
  {
    name: 'xxHash (in RocksDB)',
    url: 'https://github.com/Cyan4973/xxHash',
    text: 'xxhash.txt',
  },
  {
    name: 'crc32c (in RocksDB)',
    url: 'https://github.com/htot/crc32c',
    text: 'crc32c.txt',
  },
  {
    name: 'Microsoft Edge WebView2 loader (Windows)',
    url: 'https://www.nuget.org/packages/Microsoft.Web.WebView2',
    text: 'webview2-loader.txt',
  },
  {
    name: 'Rust standard library',
    url: 'https://github.com/rust-lang/rust',
    text: 'rust.txt',
  },
  {
    name: 'compiler-builtins (in the Rust standard library)',
    url: 'https://github.com/rust-lang/compiler-builtins',
    text: 'compiler-builtins.txt',
  },
  {
    name: 'libm (in the Rust standard library)',
    url: 'https://github.com/rust-lang/compiler-builtins',
    text: 'libm.txt',
  },
  {
    name: 'addr2line (in the Rust standard library)',
    url: 'https://github.com/gimli-rs/addr2line',
    text: 'addr2line.txt',
  },
  {
    name: 'gimli (in the Rust standard library)',
    url: 'https://github.com/gimli-rs/gimli',
    text: 'gimli.txt',
  },
  {
    name: 'object (in the Rust standard library)',
    url: 'https://github.com/gimli-rs/object',
    text: 'object.txt',
  },
  {
    name: 'miniz_oxide (in the Rust standard library)',
    url: 'https://github.com/Frommi/miniz_oxide',
    text: 'miniz_oxide.txt',
  },
  {
    name: 'adler2 (in the Rust standard library)',
    url: 'https://github.com/oyvindln/adler2',
    text: 'adler2.txt',
  },
  {
    name: 'hashbrown (in the Rust standard library)',
    url: 'https://github.com/rust-lang/hashbrown',
    text: 'hashbrown.txt',
  },
  {
    name: 'rustc-demangle (in the Rust standard library)',
    url: 'https://github.com/rust-lang/rustc-demangle',
    text: 'rustc-demangle.txt',
  },
]
