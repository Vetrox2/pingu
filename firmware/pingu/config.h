// Ustawienia sprzętowe i czasowe (nie są tajne). Sekrety są w secrets.h.
#pragma once

// Piny UART do radaru: RX ESP32 <- TX radaru, TX ESP32 -> RX radaru.
// Sprawdź na opisie swojej płytki ESP32-C6, czy te GPIO są wyprowadzone; jeśli nie, zmień.
#define RADAR_RX_PIN 4
#define RADAR_TX_PIN 5
#define RADAR_BAUD 256000

// Próbka do Historii ruchu co tyle ms (paczki składa batcher.h).
#define SAMPLE_INTERVAL_MS 500
// Ramki na żywo: co tyle ms, gdy są Cele, i co tyle, gdy pusto (żeby kropki zniknęły w aplikacji).
#define LIVE_INTERVAL_MS 220
#define LIVE_IDLE_INTERVAL_MS 1000
// Sygnał życia, gdy nie było innego kontaktu z serwerem.
#define HEARTBEAT_INTERVAL_MS (5UL * 60UL * 1000UL)
// Co ile ms drukować statystyki ramek w trybie 'f'.
#define STATS_INTERVAL_MS 2000
