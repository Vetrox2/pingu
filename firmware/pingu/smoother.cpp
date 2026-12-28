#include "smoother.h"

namespace {
int32_t sq(int32_t v) { return v * v; }
}

const Ld2450Frame& TargetSmoother::update(const Ld2450Frame& in) {
  out_ = Ld2450Frame();
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = in.targets[i];
    Slot& s = slots_[i];

    if (!t.valid) {
      if (s.confirmed && s.missed < kHoldFrames) {
        s.missed++;
        out_.targets[i] = s.shown;
        out_.count++;
      } else {
        s = Slot();
      }
      continue;
    }

    bool fresh = s.seen == 0 || sq((int32_t)t.x_mm - s.lastX) + sq((int32_t)t.y_mm - s.lastY) > sq(kMaxJumpMm);
    s.lastX = t.x_mm;
    s.lastY = t.y_mm;
    s.missed = 0;
    if (s.seen < kConfirmFrames) s.seen++;

    if (fresh) {
      s.emaX = (int32_t)t.x_mm * 16;
      s.emaY = (int32_t)t.y_mm * 16;
      s.shown = t;
      s.spawnX = t.x_mm;
      s.spawnY = t.y_mm;
      s.moved = false;
      if (s.seen > 1) s.confirmed = false;  // zamiana slotów: nowy Cel musi sam pokazać, że się rusza
    } else {
      s.emaX += ((int32_t)t.x_mm * 16 - s.emaX) * kAlphaPct / 100;
      s.emaY += ((int32_t)t.y_mm * 16 - s.emaY) * kAlphaPct / 100;
      int16_t ex = (int16_t)(s.emaX / 16), ey = (int16_t)(s.emaY / 16);
      if (sq((int32_t)ex - s.shown.x_mm) + sq((int32_t)ey - s.shown.y_mm) > sq(kDeadbandMm)) {
        s.shown.x_mm = ex;
        s.shown.y_mm = ey;
      }
    }
    s.shown.valid = true;
    s.shown.speed_cm_s = t.speed_cm_s;
    s.shown.resolution_mm = t.resolution_mm;

    if (!s.moved && sq((int32_t)t.x_mm - s.spawnX) + sq((int32_t)t.y_mm - s.spawnY) > sq(kMoveMm)) s.moved = true;
    if (!s.confirmed && s.seen >= kConfirmFrames && s.moved) {
      // pierwszy raz widoczny: zaczynamy od bieżącej pozycji, bez doganiania średniej
      s.confirmed = true;
      s.emaX = (int32_t)t.x_mm * 16;
      s.emaY = (int32_t)t.y_mm * 16;
      s.shown.x_mm = t.x_mm;
      s.shown.y_mm = t.y_mm;
    }
    if (!s.confirmed) continue;
    out_.targets[i] = s.shown;
    out_.count++;
  }
  return out_;
}
