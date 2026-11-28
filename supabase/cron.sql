-- Run once after deploy. Stores the worker URL and secret in Vault and calls the worker every minute.
-- Replace the two placeholders in the SQL editor; do not commit real values.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('https://YOUR-APP.vercel.app', 'app_base_url');
select vault.create_secret('YOUR_WORKER_SECRET', 'worker_secret');
select cron.schedule('glowleaf-worker', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url') || '/api/worker',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'worker_secret'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
$$);
