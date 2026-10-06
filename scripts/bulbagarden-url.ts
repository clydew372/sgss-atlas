export function isArchivesHttpsUrl(url: URL): boolean {
  return url.protocol === "https:" && url.hostname === "archives.bulbagarden.net";
}
