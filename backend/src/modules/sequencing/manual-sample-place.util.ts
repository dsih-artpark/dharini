/**
 * A new sample's place, written the way NCBI writes geo_loc_name, e.g.
 * "India: Pune, Maharashtra, 18.5204 N 73.8567 E", so Population analysis
 * reads it with the same matcher as an NCBI record. The coordinates are a
 * comma part of their own: the matcher places the run by district and state
 * and keeps that part as text. Null when nothing was picked.
 */
export function manualPlaceText(place: {
  districtName?: string | null;
  stateName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): string | null {
  const { districtName, stateName, latitude, longitude } = place;
  const parts: string[] = [];
  if (districtName) parts.push(districtName);
  if (stateName) parts.push(stateName);
  if (latitude != null && longitude != null) {
    // NCBI's lat_lon style: unsigned degrees with N/S and E/W.
    const lat = `${Math.abs(latitude)} ${latitude < 0 ? 'S' : 'N'}`;
    const lng = `${Math.abs(longitude)} ${longitude < 0 ? 'W' : 'E'}`;
    parts.push(`${lat} ${lng}`);
  }
  return parts.length > 0 ? `India: ${parts.join(', ')}` : null;
}
