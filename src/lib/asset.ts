/** Resolves a path inside /public against the Vite base so assets work on GitHub Pages sub-paths. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
