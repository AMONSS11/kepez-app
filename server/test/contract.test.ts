import { createHttpApi } from "../../lib/api/http.ts";
import { LAYOUTS, planSeats, SECTORS } from "../../lib/stadium.ts";
import { apiContract } from "../../tests/api-contract.ts";
import { PASSWORD, startApi } from "./helpers.ts";

apiContract("live server, called through the app's own client", async () => {
  const api = await startApi();
  for (const s of SECTORS) {
    await api.db.query("INSERT INTO sectors (id, tier, map_x, map_y, map_w, map_h) VALUES ($1, $2, $3, $4, $5, $6)", [
      s.id,
      s.t,
      s.x,
      s.y,
      s.w,
      s.h,
    ]);
    for (const seat of planSeats(LAYOUTS[s.id] ?? [])) {
      await api.db.query(
        "INSERT INTO seats (sector_id, row_label, seat_label, grid_row, grid_col) VALUES ($1, $2, $3, $4, $5)",
        [s.id, seat.rowLabel, seat.seatLabel, seat.gridRow, seat.gridCol],
      );
    }
  }
  return {
    password: PASSWORD,
    async as(role) {
      const token = role === "visitor" ? null : (await api.user(role)).token;
      return createHttpApi("", () => token, { fetch: (url, init) => api.app.request(url, init) });
    },
    async lapse(id) {
      await api.db.query("UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1", [id]);
    },
  };
});
