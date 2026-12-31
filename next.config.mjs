// GitHub Pages serves the site from a folder named after the repository.
// The workflow passes that name in; GITHUB_PAGES=true keeps the original behaviour.
const basePath = process.env.PAGES_BASE_PATH ?? (process.env.GITHUB_PAGES === "true" ? "/kepez-app" : "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  ...(basePath ? { basePath } : {}),
};

export default nextConfig;
