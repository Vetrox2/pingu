# Spike: broadcast Realtime przez REST

Sprawdza najważniejsze założenie Podglądu na żywo (ADR 0001, 0002): czy kluczem **publishable** da się nadawać przez REST na **publiczny** kanał Realtime i jakie jest opóźnienie.

1. Utwórz projekt Supabase (region UE) i skopiuj z Project Settings → API: URL projektu i klucz publishable (`sb_publishable_...`).
2. Sprawdź, że w Realtime → Settings opcja **Allow public access** jest włączona (domyślnie jest).
3. Otwórz `listen.html` w przeglądarce (dwuklik), wpisz URL, klucz i temat `live-test`, kliknij „Słuchaj”. Poczekaj na `status: SUBSCRIBED`.
4. W PowerShellu w tym folderze:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\send.ps1 -Url https://xxxx.supabase.co -Key sb_publishable_... -Count 20
   ```
5. Wynik zapisz w `docs/plan.md` (Etap 2):
   - **działa**: ramki pojawiają się w `listen.html` z opóźnieniem rzędu 100-300 ms → zostajemy przy planie,
   - **HTTP 401/403**: klucz publishable nie wystarcza do wysyłki → wracamy do decyzji (ADR 0002, plan B).
