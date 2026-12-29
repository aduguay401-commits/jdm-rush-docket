-- Only built-in time functions are required, including on month-end boundaries.
alter function public.premium_next_period(timestamptz, integer) set search_path = pg_catalog;
