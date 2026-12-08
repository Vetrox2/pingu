// Lekkie wygładzanie pozycji Celów: średnia z ostatnich 3 ramek dla każdego slotu.
#pragma once
#include "ld2450.h"

class TargetSmoother {
 public:
  // Zwraca wygładzoną ramkę (referencja ważna do następnego wywołania).
  const Ld2450Frame& update(const Ld2450Frame& in);

 private:
  static const uint8_t kWindow = 3;
  static const int32_t kMaxJumpMm = 500;
  struct Slot {
    int16_t xs[kWindow];
    int16_t ys[kWindow];
    uint8_t n = 0;     // ile próbek w historii (0..kWindow)
    uint8_t head = 0;  // indeks następnego zapisu
  };
  Slot slots_[3];
  Ld2450Frame out_;
};
