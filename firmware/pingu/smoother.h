// Wygładzanie Celów z LD2450. Cele są śledzone po położeniu, a nie po numerze slotu radaru
// (LD2450 przy kilku osobach potrafi zamieniać je slotami co ramkę):
//  - dopasowanie: każdy odczyt trafia do najbliższego Śladu w promieniu kMaxJumpMm,
//  - potwierdzenie: Ślad musi trwać kConfirmFrames ramek (odcina krótkie Duchy),
//  - Duch nieruchomy (firanka, fotel, odbicia): Ślad pokazujemy dopiero, gdy jego uśredniona
//    pozycja odejdzie od miejsca pojawienia się o kMoveMm. Falowanie odczytu tego nie spełni,
//  - średnia wykładnicza pozycji + martwa strefa (stojąca osoba nie „pływa”),
//  - podtrzymanie: krótka utrata Celu (nieruchoma osoba) nie gasi go od razu.
#pragma once
#include "ld2450.h"

class TargetSmoother {
 public:
  static const uint8_t kConfirmFrames = 3;   // 0,3 s przy 10 ramkach/s
  static const uint8_t kHoldFrames = 5;      // 0,5 s
  static const int32_t kMaxJumpMm = 500;     // dalej w jednej ramce = inny Cel
  static const int32_t kDeadbandMm = 80;
  static const int32_t kAlphaPct = 40;       // waga nowej ramki w średniej
  static const int32_t kMoveMm = 400;        // tyle musi przejść uśredniona pozycja, żeby uznać Cel za człowieka

  // Zwraca wygładzoną ramkę (referencja ważna do następnego wywołania).
  const Ld2450Frame& update(const Ld2450Frame& in);

 private:
  struct Track {
    bool active = false;
    uint8_t seen = 0;        // ramki z odczytem (do kConfirmFrames)
    uint8_t missed = 0;      // ramki z rzędu bez odczytu
    bool confirmed = false;  // widoczny (potwierdzony i już się ruszył)
    bool moved = false;
    int16_t spawnX = 0, spawnY = 0;  // gdzie Cel się pojawił
    int32_t emaX = 0, emaY = 0;      // w mm * 16
    int16_t lastX = 0, lastY = 0;    // ostatni surowy odczyt
    Ld2450Target shown;              // to, co oddajemy
  };
  void start(Track& tr, const Ld2450Target& t);
  void step(Track& tr, const Ld2450Target& t);
  Track tracks_[3];
  Ld2450Frame out_;
};
