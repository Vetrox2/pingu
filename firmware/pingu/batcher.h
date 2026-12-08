// Zbieranie próbek Historii ruchu w paczki (Etap 2). Bez zależności od Arduino.
//
// Zasady (docs/plan.md, sekcja 3):
// - próbka co 500 ms (wołający podaje czas UTC w ms),
// - wykrywanie zaczyna się po 3 kolejnych próbkach z Celem (>= 1 s); pierwsza paczka = te 3 próbki,
// - potem paczka co 5 próbek (2,5 s), puste próbki w trakcie zostają (ciągłość czasu),
// - 20 pustych próbek z rzędu (10 s) kończy wykrywanie,
// - paczki bez żadnego Celu nie są wysyłane,
// - kolejka do wysłania ma stałą pojemność (ok. 5 min); przy przepełnieniu wypada najstarsza.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "ld2450.h"

struct SampleTarget { int16_t x, y, v; };
struct Sample {
  uint16_t tOffsetMs = 0;
  uint8_t count = 0;
  SampleTarget t[3];
};
struct Batch {
  uint64_t startMs = 0;
  uint8_t n = 0;
  Sample s[5];
};

class Batcher {
 public:
  static const uint8_t kStartSamples = 3;
  static const uint8_t kBatchSamples = 5;
  static const uint8_t kEndSamples = 20;
  static const size_t kQueueCapacity = 120;

  void addSample(uint64_t epochMs, const Ld2450Frame& f);

  bool active() const { return active_; }
  size_t queued() const { return count_; }
  uint32_t dropped() const { return dropped_; }
  const Batch& front() const { return queue_[head_]; }
  void pop();

 private:
  void appendToCurrent(uint64_t epochMs, const Sample& s);
  void closeCurrent();
  void push(const Batch& b);

  bool active_ = false;
  uint8_t streak_ = 0;
  uint8_t emptyStreak_ = 0;
  Sample pre_[kStartSamples];
  uint64_t preMs_[kStartSamples] = {};
  Batch current_;

  Batch queue_[kQueueCapacity];
  size_t head_ = 0, count_ = 0;
  uint32_t dropped_ = 0;
};
