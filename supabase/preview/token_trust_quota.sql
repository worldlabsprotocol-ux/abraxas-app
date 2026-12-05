-- Apply only to the separately approved isolated Preview database.
BEGIN;
CREATE ROLE token_trust_quota_executor NOLOGIN;
CREATE SCHEMA token_trust_quota;
REVOKE ALL ON SCHEMA token_trust_quota FROM PUBLIC;
CREATE TABLE token_trust_quota.budget (
  singleton boolean PRIMARY KEY CHECK (singleton),
  reservations timestamptz[] NOT NULL CHECK (cardinality(reservations) <= 50)
);
REVOKE ALL ON token_trust_quota.budget FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO token_trust_quota.budget VALUES (true, '{}');

CREATE FUNCTION token_trust_quota.reserve()
RETURNS TABLE (allowed boolean, retry_after_sec integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  reservations timestamptz[];
  active_day timestamptz[];
  active_minute timestamptz[];
  observed_at timestamptz;
  retry_at timestamptz;
BEGIN
  SELECT b.reservations INTO STRICT reservations
  FROM token_trust_quota.budget b WHERE b.singleton FOR UPDATE;
  observed_at := clock_timestamp();
  SELECT coalesce(array_agg(t ORDER BY t), '{}') INTO active_day
  FROM unnest(reservations) AS t WHERE t > observed_at - interval '24 hours';
  SELECT coalesce(array_agg(t ORDER BY t), '{}') INTO active_minute
  FROM unnest(active_day) AS t WHERE t > observed_at - interval '1 minute';
  retry_at := greatest(
    CASE WHEN cardinality(active_day) >= 50 THEN active_day[1] + interval '24 hours' END,
    CASE WHEN cardinality(active_minute) >= 10 THEN active_minute[cardinality(active_minute) - 9] + interval '1 minute' END
  );
  IF retry_at IS NOT NULL THEN
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM retry_at - observed_at))::integer);
    RETURN;
  END IF;
  UPDATE token_trust_quota.budget SET reservations = array_append(active_day, observed_at) WHERE singleton;
  RETURN QUERY SELECT true, 0;
END;
$$;
REVOKE ALL ON FUNCTION token_trust_quota.reserve() FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA token_trust_quota TO token_trust_quota_executor;
GRANT EXECUTE ON FUNCTION token_trust_quota.reserve() TO token_trust_quota_executor;
COMMIT;
