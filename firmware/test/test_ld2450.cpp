#include "check.h"
#include "ld2450.h"

#include <vector>

namespace {

// Przykład z instrukcji LD2450: jeden Cel x = -782 mm, y = 1713 mm,
// prędkość -16 cm/s, rozdzielczość 320 mm; pozostałe sloty puste.
const std::vector<uint8_t> kManualFrame = {
  0xAA, 0xFF, 0x03, 0x00,
  0x0E, 0x03, 0xB1, 0x86, 0x10, 0x00, 0x40, 0x01,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x55, 0xCC,
};

int feedAll(Ld2450Parser& p, const std::vector<uint8_t>& bytes) {
  int frames = 0;
  for (uint8_t b : bytes) if (p.feed(b)) frames++;
  return frames;
}

}  // namespace

TEST(decodes_target_from_manual_example) {
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, kManualFrame), 1);
  const Ld2450Frame& f = p.frame();
  CHECK_EQ(f.count, 1);
  CHECK_EQ(f.targets[0].x_mm, -782);
  CHECK_EQ(f.targets[0].y_mm, 1713);
  CHECK_EQ(f.targets[0].speed_cm_s, -16);
  CHECK_EQ(f.targets[0].resolution_mm, 320);
}

TEST(positive_x_has_high_bit_set) {
  std::vector<uint8_t> bytes = kManualFrame;
  bytes[4] = 0x0E; bytes[5] = 0x83;  // 0x830E -> +782
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, bytes), 1);
  CHECK_EQ(p.frame().targets[0].x_mm, 782);
}

TEST(empty_slots_are_not_counted) {
  Ld2450Parser p;
  feedAll(p, kManualFrame);
  CHECK_EQ(p.frame().count, 1);
  CHECK(p.frame().targets[0].valid);
  CHECK(!p.frame().targets[1].valid);
  CHECK(!p.frame().targets[2].valid);
}

TEST(resyncs_after_garbage_and_partial_header) {
  std::vector<uint8_t> bytes = {0x12, 0xAA, 0xFF, 0x77, 0xAA};
  bytes.insert(bytes.end(), kManualFrame.begin(), kManualFrame.end());
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, bytes), 1);
  CHECK_EQ(p.frame().targets[0].y_mm, 1713);
}

TEST(rejects_frame_with_bad_tail) {
  std::vector<uint8_t> bytes = kManualFrame;
  bytes[29] = 0x00;
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, bytes), 0);
  CHECK_EQ(p.badFrames(), 1u);
}

TEST(parses_consecutive_frames) {
  std::vector<uint8_t> bytes = kManualFrame;
  bytes.insert(bytes.end(), kManualFrame.begin(), kManualFrame.end());
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, bytes), 2);
}

TEST(recovers_after_bad_tail) {
  std::vector<uint8_t> bytes = kManualFrame;
  bytes[29] = 0x00;
  bytes.insert(bytes.end(), kManualFrame.begin(), kManualFrame.end());
  Ld2450Parser p;
  CHECK_EQ(feedAll(p, bytes), 1);
  CHECK_EQ(p.frame().targets[0].x_mm, -782);
}
