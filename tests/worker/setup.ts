// The pool takes `define` only from wrangler config, so provide the build-time constant at runtime.
;(globalThis as { __BUILD_VERSION__?: string }).__BUILD_VERSION__ = 'test'
