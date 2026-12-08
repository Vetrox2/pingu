// Format danych wymienianych z Supabase (docs/plan.md, sekcja 3). Bez zależności od Arduino.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "batcher.h"
#include "ld2450.h"

struct LiveInfo {
  bool active = false;
  char topic[48] = {};
  uint64_t untilMs = 0;
  uint64_t serverTimeMs = 0;
};

// "2026-12-08T14:02:14.120Z"; out musi mieć >= 25 bajtów.
void formatIsoUtc(uint64_t epochMs, char* out, size_t cap);

// JSON paczki dla POST /device/batch. Zwraca długość albo 0, gdy brakło miejsca.
size_t encodeBatch(const Batch& b, const char* fw, int rssi, uint32_t uptimeS, char* out, size_t cap);

// JSON ramki na żywo dla Realtime broadcast. Zwraca długość albo 0.
size_t encodeLiveFrame(uint64_t epochMs, const Ld2450Frame& f, char* out, size_t cap);

// Odczyt odpowiedzi device/batch i device/heartbeat. false = to nie jest poprawna odpowiedź.
bool parseLiveReply(const char* body, LiveInfo& out);
