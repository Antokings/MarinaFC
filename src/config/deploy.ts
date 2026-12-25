/**
 * DEPLOYMENT SETTINGS
 * -------------------
 * repoName   – your GitHub repository name. Vite serves the site from /<repoName>/ on GitHub Pages.
 *              Override at build time with the REPO_NAME environment variable (the GitHub Actions
 *              workflow does this automatically, so renaming the repo needs no code change).
 * githubUser – used only to build a fallback canonical URL for local builds.
 * customDomain – set true if you attach your own domain (then base path becomes "/").
 * siteUrl    – optional full public URL (e.g. "https://www.marinafc.example/"). Overrides the fallback.
 */
export const deploy = {
  repoName: 'marina-fc',
  githubUser: 'YOUR-GITHUB-USERNAME',
  customDomain: true,
  siteUrl: 'https://www.marinafootballclub.com/' as string | null,
}
