# Kod dostępu zamiast kont Supabase Auth

Aplikacja ma jednego właściciela, więc zamiast kont i logowania używamy stałego Kodu dostępu sprawdzanego w Edge Function przy każdym żądaniu (sekret po stronie Supabase, nie w kodzie aplikacji). Konsekwencja: tabele mają włączone RLS bez żadnych polityk, a aplikacja czyta i zapisuje dane wyłącznie przez Edge Function (klucz `service_role` tylko po stronie serwera). Podgląd na żywo idzie publicznym kanałem Realtime, którego losową nazwę Edge Function generuje dla każdej Sesji podglądu i podaje tylko aplikacji (po sprawdzeniu Kodu dostępu) i Radarowi (po sprawdzeniu Kodu radaru); po wygaśnięciu sesji nazwa traci wartość. To ochrona przez nieznajomość nazwy, świadomie zaakceptowana dla tego zagrożenia (odczyt ruchu w jednym pokoju).

## Considered Options

- Supabase Auth (Google lub e-mail + hasło) z prywatnymi kanałami Realtime i RLS: odrzucone jako zbyt dużo konfiguracji dla jednej osoby.
- Edge Function przekazująca każdą ramkę na prywatny kanał: odrzucone, bo zużywa limit wywołań.
