
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY, arrival INTEGER NOT NULL, day TEXT NOT NULL,
  ip TEXT, country TEXT NOT NULL, city TEXT, seq INTEGER NOT NULL,
  visible_ms INTEGER NOT NULL, en_ms INTEGER NOT NULL, zh_ms INTEGER NOT NULL,
  intent TEXT, entry_second INTEGER, played INTEGER NOT NULL, ranges_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS visits_arrival ON visits(arrival);
CREATE TABLE IF NOT EXISTS history (
  day TEXT NOT NULL, country TEXT NOT NULL, visits INTEGER NOT NULL,
  plays INTEGER NOT NULL, watch_ms INTEGER NOT NULL, PRIMARY KEY(day,country)
);
CREATE TRIGGER IF NOT EXISTS archive_visit AFTER DELETE ON visits BEGIN
  INSERT INTO history(day,country,visits,plays,watch_ms)
  VALUES(OLD.day,OLD.country,1,OLD.played,OLD.en_ms+OLD.zh_ms)
  ON CONFLICT(day,country) DO UPDATE SET
    visits=visits+1, plays=plays+excluded.plays, watch_ms=watch_ms+excluded.watch_ms;
END;
CREATE VIEW IF NOT EXISTS daily_totals AS
  SELECT day,country,SUM(n) AS visits,SUM(p) AS plays,SUM(ms) AS watch_ms FROM (
    SELECT day,country,COUNT(*) AS n,SUM(played) AS p,SUM(en_ms+zh_ms) AS ms
      FROM visits GROUP BY day,country
    UNION ALL SELECT day,country,visits,plays,watch_ms FROM history
  ) GROUP BY day,country;
CREATE VIEW IF NOT EXISTS owner_visits AS SELECT
  datetime(arrival/1000,'unixepoch','+8 hours') AS beijing_time,
  CASE WHEN arrival >= (unixepoch()-604800)*1000 THEN ip END AS source_ip,
  country, city, round(visible_ms/1000.0,1) AS visible_seconds,
  intent AS first_play_action,entry_second,played AS started_playing,
  round((en_ms+zh_ms)/1000.0,1) AS watch_seconds,
  round(en_ms/1000.0,1) AS english_seconds,round(zh_ms/1000.0,1) AS chinese_seconds,
  ranges_json AS watched_intervals_seconds FROM visits
  WHERE arrival >= (unixepoch()-604800)*1000 ORDER BY arrival DESC;
