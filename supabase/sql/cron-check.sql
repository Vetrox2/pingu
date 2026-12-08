-- Uruchom raz w SQL Editor PO wdrożeniu funkcji cron-check.
-- Podmień oba ciągi w vault.create_secret na swoje wartości.
-- Co 5 minut baza woła cron-check, która wysyła push „Radar padł”, gdy brak Sygnałów życia.

select vault.create_secret('https://TWOJ-PROJEKT.supabase.co', 'pingu_project_url');
select vault.create_secret('TEN-SAM-CRON_SECRET-CO-W-SEKRETACH-FUNKCJI', 'pingu_cron_secret');

select cron.schedule('pingu-radar-offline-check', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pingu_project_url')
           || '/functions/v1/cron-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pingu_cron_secret')
    ),
    body := '{}'::jsonb
  );
$$);
