# Podgląd na żywo osobno od Historii ruchu

Radar wysyła pozycje dwiema niezależnymi drogami: Podgląd na żywo idzie jako Supabase Realtime broadcast prosto do otwartej aplikacji (kilka Hz, nic nie trafia do bazy), a Historia ruchu idzie paczkami (POST do Edge Function), które są zapisywane w bazie. Jedna droga przez bazę dawałaby albo opóźnienie kilku sekund na podglądzie, albo wywołanie Edge Function na każdą ramkę, co przekracza limit darmowego planu (500 000 wywołań/mies.).
