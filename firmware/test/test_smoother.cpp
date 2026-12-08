#include "check.h"
#include "smoother.h"

namespace {

Ld2450Frame frameWith(int16_t x, int16_t y) {
  Ld2450Frame f;
  f.targets[0].x_mm = x;
  f.targets[0].y_mm = y;
  f.targets[0].valid = true;
  f.count = 1;
  return f;
}

Ld2450Frame emptyFrame() { return Ld2450Frame(); }

}  // namespace

TEST(first_frame_passes_through) {
  TargetSmoother s;
  const Ld2450Frame& out = s.update(frameWith(100, 1000));
  CHECK(out.targets[0].valid);
  CHECK_EQ(out.targets[0].x_mm, 100);
  CHECK_EQ(out.targets[0].y_mm, 1000);
}

TEST(averages_last_three_frames) {
  TargetSmoother s;
  s.update(frameWith(100, 1000));
  s.update(frameWith(130, 1030));
  s.update(frameWith(160, 1060));
  const Ld2450Frame& out = s.update(frameWith(190, 1090));
  CHECK_EQ(out.targets[0].x_mm, 160);   // (130+160+190)/3
  CHECK_EQ(out.targets[0].y_mm, 1060);
}

TEST(empty_slot_resets_history) {
  TargetSmoother s;
  s.update(frameWith(100, 1000));
  s.update(frameWith(100, 1000));
  const Ld2450Frame& gone = s.update(emptyFrame());
  CHECK(!gone.targets[0].valid);
  CHECK_EQ(gone.count, 0);
  const Ld2450Frame& back = s.update(frameWith(400, 2000));
  CHECK_EQ(back.targets[0].x_mm, 400);
}

TEST(large_jump_resets_history) {
  // Sloty LD2450 potrafią zamienić Cele miejscami: skok > 50 cm między ramkami
  // (100 ms) nie jest ruchem człowieka, więc nie uśredniamy go ze starą pozycją.
  TargetSmoother s;
  s.update(frameWith(0, 1000));
  s.update(frameWith(0, 1000));
  const Ld2450Frame& out = s.update(frameWith(1500, 3000));
  CHECK_EQ(out.targets[0].x_mm, 1500);
  CHECK_EQ(out.targets[0].y_mm, 3000);
}

TEST(keeps_speed_from_latest_frame) {
  TargetSmoother s;
  Ld2450Frame a = frameWith(0, 1000); a.targets[0].speed_cm_s = 10;
  Ld2450Frame b = frameWith(0, 1010); b.targets[0].speed_cm_s = -20;
  s.update(a);
  CHECK_EQ(s.update(b).targets[0].speed_cm_s, -20);
}
