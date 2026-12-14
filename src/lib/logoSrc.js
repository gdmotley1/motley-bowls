/**
 * The one place a logo's URL is spelled. The files are 256px WebP built from the
 * 500px PNG masters by scripts/build_logos.py, about a quarter of the bytes.
 * file is a team id, or "<id>-dark" for the cut drawn for a dark background.
 */
export const logoSrc = (file) => `${import.meta.env.BASE_URL}logos/${file}.webp`

/**
 * Start every logo on the card downloading as soon as the card arrives, so the Board and
 * the Playoff tab find them already here. Each file once per session; the service worker
 * keeps them after that. Games carry home_id and away_id.
 */
const warmed = new Set()
export function warmLogos(games) {
  if (typeof Image === 'undefined' || !Array.isArray(games)) return
  for (const g of games) {
    for (const id of [g.home_id, g.away_id]) {
      if (!id || warmed.has(id)) continue
      warmed.add(id)
      new Image().src = logoSrc(`${id}-dark`)
    }
  }
}
