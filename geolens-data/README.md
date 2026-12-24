# GeoLens data you supply

Poultry farm lists, livestock market lists, livestock census counts and disease
outbreak figures are not included in Dharini or its Docker images. Put your own
files in this folder to show these map layers. The file names and columns are in
[DATA_SOURCES.md](../DATA_SOURCES.md).

1. Copy an example file, drop `.example` from its name (for example
   `cattle-market.csv`), and replace the rows with yours. Keep the header row.
   A file can also be gzipped, with `.gz` added to its name.
2. Recreate the backend, for example
   `docker compose --profile production up -d backend`.
3. Check the log:
   `docker compose logs backend | grep -i -E "poultry|cattle|livestock|outbreak"`
   should show `Seeded <n> poultry farms.`, `Seeded <n> cattle markets.`,
   `Seeded <n> livestock census rows.`,
   `Seeded <n> livestock census district areas.` or
   `Seeded <n> AI outbreak rows` (and the same for `FMD`).

Notes:

- Each file is loaded once, when its table is empty. To replace data, empty the
  table first (for example `DELETE FROM bio_poultry_farms;`) and restart.
- The two outbreak files fill one table, `bio_disease_outbreaks`, so put both in
  place before the first start. To add one later, empty the table as above.
- Without Compose, mount this folder at `/app/geolens-data` and set
  `GEOLENS_DATA_DIR=/app/geolens-data`. Outside Docker, set `GEOLENS_DATA_DIR`
  to this folder in `.env`.
- When `NODE_ENV` is `development` the backend does not seed on startup. Run
  `npx ts-node src/seeder/seed-geolens.ts` from `backend/`.
- Your files here are not committed to git. Only this README and the
  `*.example.csv` files are tracked.
