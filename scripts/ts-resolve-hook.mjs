/**
 * Test-only module resolution hook.
 *
 * Next's bundler resolves extensionless imports ("./db"); raw Node ESM does not.
 * Rather than littering the app with explicit ".ts" extensions to satisfy the
 * test runner, we teach Node the same resolution rule for test runs only.
 */
export async function resolve(specifier, context, nextResolve) {
  // The bundler imports JSON without an import attribute; Node requires one.
  if (specifier.endsWith(".json")) {
    return { ...(await nextResolve(specifier, context)), importAttributes: { type: "json" } };
  }

  const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
  const hasExtension = /\.[a-zA-Z0-9]+$/.test(specifier);

  if (isRelative && !hasExtension) {
    for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
      try {
        return await nextResolve(specifier + ext, context);
      } catch {
        // try the next extension
      }
    }
    // Fall through to a directory index.
    for (const ext of [".ts", ".tsx", ".js"]) {
      try {
        return await nextResolve(`${specifier}/index${ext}`, context);
      } catch {
        // try the next extension
      }
    }
  }

  return nextResolve(specifier, context);
}
