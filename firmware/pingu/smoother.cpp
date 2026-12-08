#include "smoother.h"

const Ld2450Frame& TargetSmoother::update(const Ld2450Frame& in) {
  out_ = Ld2450Frame();
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = in.targets[i];
    Slot& s = slots_[i];

    if (!t.valid) {
      s.n = 0;
      continue;
    }

    if (s.n > 0) {
      uint8_t last = (s.head + kWindow - 1) % kWindow;
      int32_t dx = (int32_t)t.x_mm - s.xs[last];
      int32_t dy = (int32_t)t.y_mm - s.ys[last];
      if (dx * dx + dy * dy > kMaxJumpMm * kMaxJumpMm) s.n = 0;
    }

    s.xs[s.head] = t.x_mm;
    s.ys[s.head] = t.y_mm;
    s.head = (s.head + 1) % kWindow;
    if (s.n < kWindow) s.n++;

    int32_t sx = 0, sy = 0;
    for (uint8_t k = 0; k < s.n; k++) {
      uint8_t idx = (s.head + kWindow - 1 - k) % kWindow;
      sx += s.xs[idx];
      sy += s.ys[idx];
    }

    Ld2450Target& o = out_.targets[i];
    o = t;
    o.x_mm = (int16_t)(sx / s.n);
    o.y_mm = (int16_t)(sy / s.n);
    out_.count++;
  }
  return out_;
}
